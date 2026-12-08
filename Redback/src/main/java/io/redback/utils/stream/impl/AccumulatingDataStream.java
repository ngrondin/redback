package io.redback.utils.stream.impl;

import java.util.ArrayList;
import java.util.List;

import io.firebus.logging.Logger;
import io.redback.exceptions.RedbackException;
import io.redback.utils.stream.DataStream;


public class AccumulatingDataStream<T> extends DataStream<T> {
	protected List<T> list = new ArrayList<T>();
	protected int max;
	protected boolean complete = false;
	protected RedbackException exception;
	
	public AccumulatingDataStream(int m) {
		max = m;
	}
	
	public void received(T item) {
		if(item != null) {
			if(list.size() <= max) {
				list.add(item);
			} else {
				synchronized(this) {
					exception = new RedbackException("AccumulatingDataStream Overflow");
					this.notify();
				}
			}
		}
		requestNext();
	}

	public void completed() {
		try {
			synchronized(this) {
				complete = true;
				this.notify();
			}
		} catch(Exception e) {
			Logger.severe("Error completing data stream accumulation", e);
		}
	}

	protected void failed(RedbackException excep) {
		try {
			synchronized(this) {
				exception = excep;
				complete = true;
				this.notify();
			}
		} catch(Exception e) {
			Logger.severe("Error failing data stream accumulation", e);
		}
	}
	
	public List<T> getList() throws RedbackException {
		try {
			synchronized(this) {
				while(!complete && exception == null) {
					this.wait(15000);									
				}
				if(exception != null) 
					throw exception;
			}
			return list;
		} catch(Exception e) {
			throw new RedbackException("Error accumulating stream data", e);
		}
	}

}

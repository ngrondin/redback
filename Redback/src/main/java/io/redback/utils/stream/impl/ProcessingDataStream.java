package io.redback.utils.stream.impl;

import io.firebus.logging.Logger;
import io.redback.exceptions.RedbackException;
import io.redback.utils.stream.DataStream;


public class ProcessingDataStream<T> extends DataStream<T> {
	public interface Processor<T> {
		public void process(T item) throws Exception;
	};
	
	protected boolean complete = false;
	protected Processor<T> processor;
	protected Exception processException;
	
	public ProcessingDataStream(Processor<T> p) {
		processor = p;
		processException = null;
	}
	
	public void received(T item) {
		try {
			if(item != null) {
				processor.process(item);
			}
			requestNext();
		} catch(Exception e) {
			processException = e;
			complete();
		}		
	}

	public void completed() {
		try {
			synchronized(this) {
				complete = true;
				this.notify();
			}
		} catch(Exception e) {
			Logger.severe("Error completing data stream processing", e);
		}
	}
	
	protected void failed(RedbackException excep) {
		try {
			processException = excep;
			synchronized(this) {
				complete = true;
				this.notify();
			}
		} catch(Exception e) {
			Logger.severe("Error failing data stream processing", e);
		}
	}

	
	public void waitUntilDone() throws RedbackException {
		try {
			synchronized(this) {
				while(!complete)
					this.wait(15000);
			}
			if(processException != null) {
				throw processException;
			}
		} catch(Exception e) {
			throw new RedbackException("Error processing stream data", e);
		}
	}

	

}

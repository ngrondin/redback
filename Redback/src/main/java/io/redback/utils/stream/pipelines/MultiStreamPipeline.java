package io.redback.utils.stream.pipelines;

import java.util.ArrayList;
import java.util.List;

import io.redback.exceptions.RedbackException;
import io.redback.utils.stream.DataStream;
import io.redback.utils.stream.DataStreamNextHandler;

public class MultiStreamPipeline<T> implements DataStreamNextHandler {
	protected DataStream<T> targetStream;
	protected List<DataStream<T>> sourceStreams = new ArrayList<DataStream<T>>();
	protected int source = 0;
	
	public MultiStreamPipeline(DataStream<T> ts, int c) {
		targetStream = ts;
		
		for(int i = 0; i < c; i++) {
			sourceStreams.add(new DataStream<T>() {
				protected void received(T data) {
					targetStream.send(data);
				}

				protected void completed() {
					sendNext();
				}
				
				protected void failed(RedbackException e) {
					targetStream.sendError(e);
				}
			});
		}
		targetStream.setNextHandler(this);
	}

	public void sendNext() {
		for(DataStream<T> stream : sourceStreams) {
			if(!stream.isComplete()) {
				stream.requestNext();
				return;
			}
		}
		targetStream.complete();
	}
	
	public DataStream<T> getSourceDataStream(int i) {
		return sourceStreams.get(i);
	}
	
	
}

package io.redback.utils.stream.source;

import java.util.List;

import io.redback.utils.stream.DataStream;
import io.redback.utils.stream.DataStreamNextHandler;

public class GeneratorStreamSource<T> extends Thread implements DataStreamNextHandler {
	public static abstract class Generator<T> {
		public abstract List<T> generate();
	}
	
	protected DataStream<T> dataStream;
	protected Generator<T> generator;
	protected List<T> list;
	protected boolean generated;
	protected int i = 0;
	
	public GeneratorStreamSource(DataStream<T> ds, Generator<T> g) {
		dataStream = ds;
		generator = g;
		generated = false;
		dataStream.setNextHandler(this);
	}
	
	public void run() {
		sendNext();
	}

	public void sendNext() {
		if(!generated) {
			list = generator.generate();
			generated = true;
		}
		if(list != null && i < list.size()) {
			T data = list.get(i++);
			dataStream.send(data);
		} else {
			dataStream.complete();
		}
	}
}

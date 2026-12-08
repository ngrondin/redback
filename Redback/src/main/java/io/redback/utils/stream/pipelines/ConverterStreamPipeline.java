package io.redback.utils.stream.pipelines;

import io.firebus.logging.Logger;
import io.redback.exceptions.RedbackException;
import io.redback.utils.stream.DataStream;
import io.redback.utils.stream.DataStreamNextHandler;
import io.redback.utils.stream.converters.Converter;

public class ConverterStreamPipeline<TARGET, SOURCE> implements DataStreamNextHandler {
	protected DataStream<TARGET> targetStream;
	protected DataStream<SOURCE> sourceStream;
	protected Converter<TARGET, SOURCE> converter;
	
	public ConverterStreamPipeline(DataStream<TARGET> ts, Converter<TARGET, SOURCE> bc) {
		targetStream = ts;
		converter = bc;
		
		sourceStream = new DataStream<SOURCE>() {
			protected void received(SOURCE data) {
				try {
					TARGET tdata = converter.convert(data);
					if(tdata != null)
						targetStream.send(tdata);
					else
						sourceStream.requestNext();
				} catch (Exception e) {
					Logger.severe("rb.basicstreampipeline.convert", e);
				}
			}

			protected void completed() {
				targetStream.complete();
			}
			
			protected void failed(RedbackException e) {
				targetStream.sendError(e);
			}
		};
		targetStream.setNextHandler(this);
	}

	public void sendNext() {
		sourceStream.requestNext();
	}
	
	public DataStream<SOURCE> getSourceDataStream() {
		return sourceStream;
	}
}

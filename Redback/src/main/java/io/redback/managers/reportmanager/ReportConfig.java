package io.redback.managers.reportmanager;


import io.firebus.data.DataMap;
import io.redback.exceptions.RedbackException;


public class ReportConfig {
	protected ReportManager reportManager;
	protected DataMap config;
	protected String name;
	protected String type;
	protected String description;
	protected String domain;
	protected String category;
	protected boolean async;

	
	public ReportConfig(ReportManager rm, DataMap c) throws RedbackException {
		config = c;
		reportManager = rm;
		name = config.getString("name");
		type = config.containsKey("type") ? config.getString("type") : "pdf";
		description = config.getString("description");
		domain = config.getString("domain");
		category = config.getString("category");
		async = config.getBoolean("async");
	}
	
	public String getName() {
		return name;
	}
	
	public String getType() {
		return type;
	}
	
	public String getDescription() {
		return description;
	}
	
	public String getDomain() {
		return domain;
	}
	
	public String getCategory() {
		return category;
	}
	
	public boolean getAsync() {
		return async;
	}
	
	public DataMap getData() {
		return config;
	}
	
}

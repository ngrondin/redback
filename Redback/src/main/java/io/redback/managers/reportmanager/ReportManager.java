package io.redback.managers.reportmanager;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import io.firebus.Firebus;
import io.firebus.Payload;
import io.firebus.data.DataList;
import io.firebus.data.DataMap;
import io.firebus.interfaces.Consumer;
import io.firebus.script.ScriptFactory;
import io.redback.client.ConfigClient;
import io.redback.client.DataClient;
import io.redback.client.FileClient;
import io.redback.client.NotificationClient;
import io.redback.client.ObjectClient;
import io.redback.exceptions.RedbackException;
import io.redback.managers.reportmanager.csv.CSVReport;
import io.redback.managers.reportmanager.excel.ExcelReport;
import io.redback.managers.reportmanager.pdf.PDFReport;
import io.redback.managers.reportmanager.txt.TXTReport;
import io.redback.security.Session;
import io.redback.utils.ConfigCache;
import io.redback.utils.RedbackFileMetaData;
import io.redback.utils.ReportFilter;
import io.redback.utils.js.LoggerJSFunction;
import io.redback.utils.js.RedbackUtilsJSWrapper;

public class ReportManager implements Consumer {
	protected Firebus firebus;
	protected ScriptFactory scriptFactory;
	protected String configServiceName;
	protected String objectServiceName;
	protected String dataServiceName;
	protected String fileServiceName;
	protected String notificationServiceName;
	protected ConfigClient configClient;
	protected ObjectClient objectClient;
	protected DataClient dataClient;
	protected FileClient fileClient;
	protected NotificationClient notificationClient;
	protected boolean includeLoaded;
	protected ConfigCache<ReportConfig> configs;
	protected Map<Integer, List<ReportConfig>> listsQueried;

	public ReportManager(Firebus fb, DataMap config) throws RedbackException {
		try {
			firebus = fb;
			scriptFactory = new ScriptFactory();
			includeLoaded = false;
			configServiceName = config.getString("configservice");
			objectServiceName = config.getString("objectservice");
			dataServiceName = config.getString("dataservice");
			fileServiceName = config.getString("fileservice");
			notificationServiceName = config.getString("notificationservice");
			configClient = new ConfigClient(firebus, configServiceName);
			objectClient = new ObjectClient(firebus, objectServiceName);
			dataClient = new DataClient(firebus, dataServiceName);
			fileClient = new FileClient(firebus, fileServiceName);
			notificationClient = new NotificationClient(firebus, notificationServiceName);
			ReportManager rm = this;
			configs = new ConfigCache<ReportConfig>(configClient, "rbrs", "report", 3600000, new ConfigCache.ConfigFactory<ReportConfig>() {
				public ReportConfig createConfig(DataMap map) throws Exception {
					return new ReportConfig(rm, map);
				}
			});
			listsQueried = new HashMap<Integer, List<ReportConfig>>();
			firebus.registerConsumer("_rb_domain_cache_clear", this, 10);
			scriptFactory.setInRootScope("rbutils", new RedbackUtilsJSWrapper());
			scriptFactory.setInRootScope("log", new LoggerJSFunction());
		} catch(Exception e) {
			throw new RedbackException("Error initialising Report Manager", e);
		}
	}

	public void consume(Payload payload) {
		try {
			DataMap key = payload.getDataMap();
			configs.clear(key.getString("name"), key.getString("domain"));
			listsQueried.clear();
		} catch(Exception e) {
		}
	}
	
	protected void loadIncludeScripts(Session session) throws RedbackException
	{
		DataMap result = configClient.listConfigs(session, "rbrs", "include");
		DataList resultList = result.getList("result");
		for(int i = 0; i < resultList.size(); i++)
		{
			try 
			{
				scriptFactory.executeInRootScope("include_" + resultList.getObject(i).getString("name"), resultList.getObject(i).getString("script"));
			}
			catch(Exception e) 
			{
				throw new RedbackException("Problem compiling include scripts", e);
			}
		}
		includeLoaded = true;
	}

	public Firebus getFirebus() {
		return firebus;
	}
	
	public ObjectClient getObjectClient() {
		return objectClient;
	}
	
	public FileClient getFileClient() {
		return fileClient;
	}
	
	public NotificationClient getNotificationClient() {
		return notificationClient;
	}
	
	public ScriptFactory getScriptFactory() {
		return scriptFactory;
	}

	public ProducedReport produce(Session session, String name, List<ReportFilter> filters) throws RedbackException {
		ReportConfig config = configs.get(session, name);
		if(!includeLoaded)
			loadIncludeScripts(session);		
		Report report = null;
		if(config.getType().equals("pdf"))
			report = new PDFReport(session, this, config);
		else if(config.getType().equals("csv"))
			report = new CSVReport(session, this, config);
		else if(config.getType().equals("excel"))
			report = new ExcelReport(session, this, config);
		else if(config.getType().equals("txt"))
			report = new TXTReport(session, this, config);
		if(report != null)
			return report.produce(filters);
		else 
			throw new RedbackException("Unknown report type");
	}
	
	public String produceAndStore(Session session, String name, List<ReportFilter> filters) throws RedbackException {
		ProducedReport report = produce(session, name, filters);
		if(report != null) {
			RedbackFileMetaData filemd = fileClient.putFile(session, name + ".pdf", "application/pdf", session.getUserProfile().getUsername(), report.bytes);
			return filemd.fileuid;
		} else {
			return null;
		}
	}
	
	public void produceAsync(Session session, String name, List<ReportFilter> filters, String email) throws RedbackException {
		ReportAsyncProducer producer = new ReportAsyncProducer(this, session, name, filters, email);
		producer.start();
	}
	
	public List<ReportInfo> list(Session session, String category) throws RedbackException {
		List<ReportConfig> configList = configs.list(session, new DataMap("category", category));
		List<ReportInfo> infos = new ArrayList<ReportInfo>();
		for(ReportConfig rc: configList) {
			infos.add(new ReportInfo(rc.getName(), rc.getDescription(), rc.getType(), rc.getAsync(), rc.getDomain()));
		}
		return infos;		
	}
	
	public void clearCaches() {
		configs.clear();
		configs.clear();
		listsQueried.clear();
	}
	
	public void clearDomainCache(Session session, String domain, String name) throws RedbackException {
		DataMap key = new DataMap();
		key.put("domain", domain);
		key.put("name", name);
		firebus.publish("_rb_domain_cache_clear", new Payload(key));
	}

}

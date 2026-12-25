package io.redback.managers.objectmanager;

import java.lang.reflect.Constructor;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.Set;

import io.firebus.Firebus;
import io.firebus.Payload;
import io.firebus.data.DataEntity;
import io.firebus.data.DataException;
import io.firebus.data.DataList;
import io.firebus.data.DataLiteral;
import io.firebus.data.DataMap;
import io.firebus.exceptions.FunctionErrorException;
import io.firebus.exceptions.FunctionTimeoutException;
import io.firebus.interfaces.Consumer;
import io.firebus.logging.Logger;
import io.firebus.script.Function;
import io.firebus.script.ScriptContext;
import io.firebus.script.ScriptFactory;
import io.firebus.script.exceptions.ScriptException;
import io.firebus.script.exceptions.ScriptValueException;
import io.redback.client.AccessManagementClient;
import io.redback.client.ConfigClient;
import io.redback.client.DataClient;
import io.redback.client.DataClient.DataTransaction;
import io.redback.client.DomainClient;
import io.redback.client.FileClient;
import io.redback.client.GatewayClient;
import io.redback.client.GeoClient;
import io.redback.client.IntegrationClient;
import io.redback.client.NotificationClient;
import io.redback.client.ProcessClient;
import io.redback.client.QueueClient;
import io.redback.client.ReportClient;
import io.redback.client.js.DomainClientJSWrapper;
import io.redback.client.js.FileClientJSWrapper;
import io.redback.client.js.GatewayClientJSWrapper;
import io.redback.client.js.GeoClientJSWrapper;
import io.redback.client.js.IntegrationClientJSWrapper;
import io.redback.client.js.NotificationClientJSWrapper;
import io.redback.client.js.ProcessClientJSWrapper;
import io.redback.client.js.QueueClientJSWrapper;
import io.redback.client.js.ReportClientJSWrapper;
import io.redback.exceptions.RedbackException;
import io.redback.exceptions.RedbackResourceNotFoundException;
import io.redback.exceptions.RedbackUnauthorisedException;
import io.redback.managers.jsmanager.ExpressionMap;
import io.redback.managers.objectmanager.js.DomainScriptLogger;
import io.redback.managers.objectmanager.js.ObjectManagerJSWrapper;
import io.redback.managers.objectmanager.js.PackStreamJSWrapper;
import io.redback.security.Session;
import io.redback.security.SysUserManager;
import io.redback.security.js.SessionJSWrapper;
import io.redback.security.js.SessionRightsJSFunction;
import io.redback.security.js.UserProfileJSWrapper;
import io.redback.utils.Cache;
import io.redback.utils.CollectionConfig;
import io.redback.utils.ConfigCache;
import io.redback.utils.FilterProcessor;
import io.redback.utils.FunctionInfo;
import io.redback.utils.StringUtils;
import io.redback.utils.TxStore;
import io.redback.utils.js.FirebusJSWrapper;
import io.redback.utils.js.LoggerJSFunction;
import io.redback.utils.js.RedbackUtilsJSWrapper;
import io.redback.utils.stream.DataStream;
import io.redback.utils.stream.converters.Converter;
import io.redback.utils.stream.pipelines.ConverterStreamPipeline;
import io.redback.utils.stream.pipelines.MultiStreamPipeline;
import io.redback.utils.stream.source.StaticStreamSource;

public class ObjectManager
{
	protected String name;
	protected Firebus firebus;
	protected ScriptFactory scriptFactory = new ScriptFactory();
	protected boolean loadAllOnInit;
	protected int preCompile;
	protected String configServiceName;
	protected String accessManagerServiceName;
	protected String dataServiceName;
	protected String idGeneratorServiceName;
	protected String processServiceName;
	protected String geoServiceName;
	protected String fileServiceName;
	protected String reportServiceName;
	protected String notificationServiceName;
	protected String domainServiceName;
	protected String integrationServiceName;
	protected String queueServiceName;
	protected String gatewayServiceName;
	protected String objectUpdateChannel;
	protected DataMap globalVariables;
	protected ConfigCache<ObjectConfig> objectConfigs;
	protected ConfigCache<ScriptConfig> globalScripts;
	protected ConfigCache<PackConfig> packConfigs;
	protected HashMap<String, ExpressionMap> readRightsFilters = new HashMap<String, ExpressionMap>();
	protected CollectionConfig settingsCollection;
	protected CollectionConfig traceCollection;
	protected CollectionConfig scriptLogCollection;
	protected AccessManagementClient accessManagementClient;
	protected Settings settings;
	protected DataClient dataClient;
	protected ConfigClient configClient;
	protected ProcessClient processClient;
	protected GeoClient geoClient;
	protected FileClient fileClient;
	protected ReportClient reportClient;
	protected NotificationClient notificationClient;
	protected QueueClient queueClient;
	protected DomainClient domainClient;
	protected IntegrationClient integrationClient;
	protected GatewayClient gatewayClient;
	protected boolean useMultiDBTransactions;
	protected Map<String, List<ScriptHook>> onUpdateHooks = new HashMap<String, List<ScriptHook>>();
	protected Map<String, List<ScriptHook>> onSaveHooks = new HashMap<String, List<ScriptHook>>();
	protected Map<String, List<ScriptHook>> afterSaveHooks = new HashMap<String, List<ScriptHook>>();
	protected Cache<DataMap> searchCache;
	protected SysUserManager sysUserManager;

	public ObjectManager(String n, DataMap config, Firebus fb) throws RedbackException
	{
		try {
			name = n;
			firebus = fb;
			loadAllOnInit = config.containsKey("loadalloninit") ? config.getBoolean("loadalloninit") : true;
			preCompile = config.containsKey("precompile") ? config.getNumber("precompile").intValue() : 0;
			configServiceName = config.getString("configservice");
			accessManagerServiceName = config.getString("accessmanagementservice");
			dataServiceName = config.getString("dataservice");
			idGeneratorServiceName = config.getString("idgeneratorservice");
			processServiceName = config.getString("processservice");
			geoServiceName = config.getString("geoservice");
			fileServiceName = config.getString("fileservice");
			reportServiceName = config.getString("reportservice");
			notificationServiceName = config.getString("notificationservice");
			domainServiceName = config.getString("domainservice");
			queueServiceName = config.getString("queueservice");
			integrationServiceName = config.getString("integrationservice");
			objectUpdateChannel = config.getString("objectupdatechannel");
			gatewayServiceName = config.getString("gatewayservice");
			globalVariables = config.getObject("globalvariables");
			useMultiDBTransactions = config.containsKey("multidbtransactions") ? config.getBoolean("multidbtransactions") : false;
			accessManagementClient = new AccessManagementClient(firebus, accessManagerServiceName);
			settings = new Settings();
			dataClient = new DataClient(firebus, dataServiceName);
			configClient = new ConfigClient(firebus, configServiceName);
			processClient = new ProcessClient(firebus, processServiceName);
			geoClient = new GeoClient(firebus, geoServiceName);
			fileClient = new FileClient(firebus, fileServiceName);
			reportClient = new ReportClient(firebus, reportServiceName);
			notificationClient = new NotificationClient(firebus, notificationServiceName);
			domainClient = new DomainClient(firebus, domainServiceName);
			queueClient = new QueueClient(firebus, queueServiceName);
			integrationClient = new IntegrationClient(firebus, integrationServiceName);
			gatewayClient = new GatewayClient(firebus, gatewayServiceName);
			traceCollection = config.containsKey("tracecollection") ? new CollectionConfig(dataClient, config.getObject("tracecollection"), null) : null;
			settingsCollection = config.containsKey("settingscollection") ? new CollectionConfig(dataClient, config.getObject("settingscollection"), null) : null;
			scriptLogCollection = config.containsKey("scriptlogcollection") ? new CollectionConfig(dataClient, config.getObject("scriptlogcollection"), null) : null;
			ObjectManager om = this;
			objectConfigs = new ConfigCache<ObjectConfig>(configClient, "rbo", "object", 3600000, new ConfigCache.ConfigFactory<ObjectConfig>() {
				public ObjectConfig createConfig(DataMap map) throws Exception {
					return new ObjectConfig(om, map);
				}});
			globalScripts = new ConfigCache<ScriptConfig>(configClient, "rbo", "script", 3600000, new ConfigCache.ConfigFactory<ScriptConfig>() {
				public ScriptConfig createConfig(DataMap map) throws Exception {
					return new ScriptConfig(scriptFactory, map);
				}});
			packConfigs = new ConfigCache<PackConfig>(configClient, "rbo", "pack", 3600000, new ConfigCache.ConfigFactory<PackConfig>() {
				public PackConfig createConfig(DataMap map) throws Exception {
					return new PackConfig(om, map);
				}});			
			searchCache = new Cache<DataMap>(5000);	
			sysUserManager = new SysUserManager(accessManagementClient, config);
			scriptFactory.setGlobals(globalVariables);
			scriptFactory.setInRootScope("log", new LoggerJSFunction());
			scriptFactory.setInRootScope("rbutils", new RedbackUtilsJSWrapper());
			scriptFactory.setInRootScope("gw", new GatewayClientJSWrapper(getGetewayClient()));
			if(config.containsKey("scriptobjects")) {
				DataList scriptObjects = config.getList("scriptobjects");
				for(int i = 0; i < scriptObjects.size(); i++) {
					DataMap scriptObject = scriptObjects.getObject(i);
					Class<?> cls = Class.forName(scriptObject.getString("class"));
					Constructor<?> cons = cls.getConstructor();
					Object jsObj = cons.newInstance();
					scriptFactory.setInRootScope(scriptObject.getString("name"), jsObj);
				}
			}
			firebus.registerConsumer("_rb_config_rbos_settings_refresh", new Consumer() {
				public void consume(Payload payload) {
					loadSettings();
				}
			}, 1);
			firebus.registerConsumer("_rb_config_rbos_hooks_refresh", new Consumer() {
				public void consume(Payload payload) {
					loadScriptHooks();
				}
			}, 1);			
		} catch(Exception e) {
			throw new RedbackException("Error initialising Object Manager", e);
		}
	}
	
	public Firebus getFirebus()
	{
		return firebus;
	}
	
	public ScriptFactory getScriptFactory()
	{
		return scriptFactory;
	}
	
	public DataClient getDataClient()
	{
		return dataClient;
	}
	
	public ProcessClient getProcessClient()
	{
		return processClient;
	}

	public GeoClient getGeoClient()
	{
		return geoClient;
	}
	
	public FileClient getFileClient()
	{
		return fileClient;
	}
	
	public ReportClient getReportClient()
	{
		return reportClient;
	}

	public NotificationClient getNotificationClient()
	{
		return notificationClient;
	}
	
	public DomainClient getDomainClient()
	{
		return domainClient;
	}
	
	public IntegrationClient getIntegrationClient()
	{
		return integrationClient;
	}
	
	public QueueClient getQueueClient()
	{
		return queueClient;
	}
	
	public GatewayClient getGetewayClient()
	{
		return gatewayClient;
	}
	
	public SysUserManager getSysUserManager() {
		return sysUserManager;
	}


	
	public ScriptContext createScriptContext(Session session) throws RedbackException
	{
		ScriptContext context = getScriptFactory().createScriptContext();
		try {
			context.put("session", new SessionJSWrapper(session));
			context.put("userprofile", new UserProfileJSWrapper(session.getUserProfile()));
			context.put("firebus", new FirebusJSWrapper(firebus, session));
			context.put("om", new ObjectManagerJSWrapper(this, session));
			context.put("pm", new ProcessClientJSWrapper(getProcessClient(), session));
			context.put("pc", new ProcessClientJSWrapper(getProcessClient(), session));
			context.put("geo", new GeoClientJSWrapper(geoClient, session));
			context.put("fc", new FileClientJSWrapper(getFileClient(), session));
			context.put("rc", new ReportClientJSWrapper(getReportClient(), session));
			context.put("nc", new NotificationClientJSWrapper(getNotificationClient(), session));
			context.put("qc", new QueueClientJSWrapper(getQueueClient(), session));
			context.put("canRead", new SessionRightsJSFunction(session, "read"));
			context.put("canWrite", new SessionRightsJSFunction(session, "write"));
			context.put("canExecute", new SessionRightsJSFunction(session, "execute"));
			context.put("settings", settings.getSettingsContextForSession(session));
		} catch(ScriptValueException e) {
			throw new RedbackException("Error creating script context", e);
		}
		return context;
	}
	
	public void refreshAllConfigs()
	{
		//includeLoaded = false;
		//settingsLoaded = false;
		objectConfigs.clear();
		globalScripts.clear();
		packConfigs.clear();
		readRightsFilters.clear();
		loadAllIncludeScripts();
		loadSettings();
		loadScriptHooks();
	}
	
	public void clearDomainObjectConfig(Session session, String object, String domain) throws RedbackException {
		objectConfigs.clear(object, domain);
	}
	
	public void clearDomainScriptConfig(Session session, String object, String domain) throws RedbackException {
		globalScripts.clear(object, domain);
	}

	protected synchronized void loadAllIncludeScripts()
	{
		try {
			DataMap result = configClient.listConfigs(new Session(), "rbo", "include");
			DataList resultList = result.getList("result");
			for(int i = 0; i < resultList.size(); i++)
			{
				DataMap cfg = resultList.getObject(i);
				try {
					scriptFactory.executeInRootScope("include_" + cfg.getString("name"), cfg.getString("script"));
				} catch(ScriptException e) {
					throw new RedbackException("Error loading include scripts", e);
				}
			}
		} catch(Exception e) {
			Logger.severe("rb.objects.loadinclude", e);
		}			
	}
	
	protected synchronized void loadSettings()
	{
		try {
			if(settingsCollection != null) {
				DataMap result = settingsCollection.getData(new DataMap());
				DataList resultList = result.getList("result");
				settings.load(resultList);
				Logger.info("rb.objects.loadsettings");				
			}
		} catch(Exception e) {
			Logger.severe("rb.objects.loadsettings", e);
		}	
	}
	
	protected synchronized void loadScriptHooks()
	{
		try {
			onUpdateHooks.clear();
			onSaveHooks.clear();
			afterSaveHooks.clear();
			List<ScriptHook> hooks = new ArrayList<ScriptHook>();
			int page = 0;
			final int pageSize = 500;
			while(true) {
				DataMap result = configClient.listDomainConfigs(new Session(), "rbo", "hook", new DataMap(), page, pageSize);
				DataList resultList = (result != null) ? result.getList("result") : null;
				if(resultList == null) 
					break;
				for(int i = 0; i < resultList.size(); i++) {
					DataMap hookConfig = resultList.getObject(i);
					ScriptHook hook = new ScriptHook(hookConfig);
					if(hook.isEnabled())
						hooks.add(hook);
				}
				if(resultList.size() < pageSize)
					break;
				page++;
			}
			//Map<String, List<ScriptHook>> index = new HashMap<String, List<ScriptHook>>();
			for(ScriptHook hook: hooks) {
				String key = hook.domain + ":" + hook.getObject() + "." + hook.getField();
				Map<String, List<ScriptHook>> index = hook.isOnUpdate() ? onUpdateHooks : hook.isOnSave() ? onSaveHooks : hook.isAfterSave() ? afterSaveHooks : null;
				if(index != null) {
					List<ScriptHook> hookList = index.get(key);
					if(hookList == null) {
						hookList = new ArrayList<ScriptHook>();
						index.put(key, hookList);
					}
					hookList.add(hook);					
				}
			}
			Logger.info("rb.objects.loadhooks " + hooks.size());
		} catch(Exception e) {
			Logger.severe("rb.objects.loadscripthooks", e);
		}
	}
	
	protected void addRelatedBulk(Session session, List<RedbackElement> elements) throws RedbackException
	{
		if(elements != null  && elements.size() > 0)
		{
			ObjectConfig objectConfig = elements.get(0).getObjectConfig();
			Iterator<String> it = objectConfig.getAttributeNames().iterator();
			while(it.hasNext())
			{
				AttributeConfig attributeConfig = objectConfig.getAttributeConfig(it.next());
				String attributeName = attributeConfig.getName();
				if(attributeConfig.hasRelatedObject())
				{
					RelatedObjectConfig relatedObjectConfig = attributeConfig.getRelatedObjectConfig();
					DataList orList = new DataList();
					for(int j = 0; j < elements.size(); j++)
					{
						RedbackElement element = elements.get(j);
						Value linkValue = element.get(attributeName);
						if(linkValue != null && !linkValue.isNull())
						{
							DataMap findFilter = element.getRelatedFindFilter(attributeName);
							if(!orList.contains(findFilter))
								orList.add(findFilter);
						}
					}
					if(orList.size() > 0)
					{
						DataMap relatedObjectFilter = new DataMap();
						relatedObjectFilter.put("$or", orList);
						List<RedbackObject> result = listObjects(session, relatedObjectConfig.getObjectName(), relatedObjectFilter, null, null, false, 0, 1000);
						
						String relatedObjectLinkAttributeName = relatedObjectConfig.getLinkAttributeName();
						for(int j = 0; j < elements.size(); j++)
						{
							RedbackElement element = elements.get(j);
							Value linkValue = element.get(attributeName);
							Value domainValue = element.get("domain");
							if(linkValue != null && !linkValue.isNull())
							{
								RedbackObject relatedObject = null;
								int selectionPoints = 0;
								for(RedbackObject resultObject: result) {
									Value resultObjectLinkValue = resultObject.get(relatedObjectLinkAttributeName);
									if(linkValue != null  &&  linkValue.equalsIgnoreCase(resultObjectLinkValue)) {
										int points = resultObject.getDomain().equals(domainValue) ? 3 : resultObject.getDomain().equals("root") ? 1 : 2;
										if(points > selectionPoints) {
											selectionPoints = points;
											relatedObject = resultObject;
										}										
									}
								}
								if(relatedObject == null) // Because of a broken link in the DB
								{
									ObjectConfig zombieObjectConfig = objectConfigs.get(session, relatedObjectConfig.getObjectName());
									String zombieDBKey = (relatedObjectLinkAttributeName.equals("uid") ? zombieObjectConfig.getUIDDBKey() : zombieObjectConfig.getAttributeConfig(relatedObjectLinkAttributeName).getDBKey());
									relatedObject = new RedbackObject(session, this, zombieObjectConfig, new DataMap(zombieDBKey, linkValue.getObject()));
								}
								element.setRelated(attributeName, relatedObject);							
							}
						}
					}
				}
			}
		}
	}
	
	protected ObjectConfig getConfigIfCanRead(Session session, String objectName) throws RedbackException 
	{
		return getConfigIfCanRead(session, objectName, true);
	}
	
	protected ObjectConfig getConfigIfCanRead(Session session, String objectName, boolean errorIfCantRead) throws RedbackException 
	{
		ObjectConfig objectConfig = objectConfigs.get(session, objectName);
		if(canRead(session, objectConfig)) {
			return objectConfig;
		} else if(errorIfCantRead) {
			throw new RedbackUnauthorisedException("User does not have the right to read object " + objectName);
		} else {
			return null;
		}
	}

	protected boolean canRead(Session session, ObjectConfig objectConfig)
	{
		return session.getUserProfile().canRead("rb.objects." + objectConfig.getName()) || session.getUserProfile().canRead("rb.accesscat." + objectConfig.getAccessCategory());
	}
	
	public ObjectConfig getObjectConfig(Session session, String objectName) throws RedbackException
	{
		return getConfigIfCanRead(session, objectName);
	}
	
	/** The objects the user can read, by name. A domain's own version of an object comes before the common one. */
	public List<ObjectConfig> listObjectConfigs(Session session) throws RedbackException
	{
		Map<String, ObjectConfig> byName = new TreeMap<String, ObjectConfig>();
		for(ObjectConfig objectConfig: objectConfigs.list(session, new DataMap()))
			byName.putIfAbsent(objectConfig.getName(), objectConfig);
		byName.values().removeIf(objectConfig -> !canRead(session, objectConfig));
		return new ArrayList<ObjectConfig>(byName.values());
	}

	public RedbackObject getObject(Session session, String objectName, String id) throws RedbackException
	{
		ObjectConfig objectConfig = getConfigIfCanRead(session, objectName);
		String key = objectName + ":" + id;
		RedbackObject object = session.hasTxStore() ? (RedbackObject)session.getTxStore().get("object", key) : null;
		if(object == null)
		{
			try
			{
				DataMap dbFilter = generateDBFilter(session, objectConfig, new DataMap("uid", id));
				DataMap dbResult = dataClient.getData(objectConfig.getCollection(), dbFilter, null);
				DataList dbResultList = dbResult.getList("result");
				if(dbResultList.size() > 0)
					object = convertDBDataToObjectIfStillApplies(session, objectConfig, null, dbResultList.getObject(0), true);
					//object = new RedbackObject(session, this, objectConfig, dbResultList.getObject(0));
			}
			catch(Exception e)
			{
				throw new RedbackException("Problem initiating object " + objectName, e);
			}		
		}
		if(object == null)
			throw new RedbackResourceNotFoundException("No " + objectName + " object exists with uid " + id);
		return object;
		
	}
	
	public RedbackObject getRelatedObject(Session session, String objectName, String id, String attribute) throws RedbackException 
	{
		RedbackObject baseObject = getObject(session, objectName, id);
		return baseObject.getRelated(attribute);
	}
	
	@SuppressWarnings("unchecked")
	public List<RedbackObject> listObjects(Session session, String objectName, DataMap filter, String searchText, DataMap sort, boolean addRelated, int page, int pageSize) throws RedbackException
	{
		ObjectConfig objectConfig = getConfigIfCanRead(session, objectName);
		try
		{
			DataMap objectFilter = generateObjectFilter(session, objectName, filter, searchText);
			DataList dbResultList = null;
			if(objectConfig.isPersistent()) 
			{
				DataMap dbFilter = generateDBFilter(session, objectConfig, objectFilter);
				DataMap dbSort = generateDBSort(session, objectConfig, sort);
				DataMap dbResult = dataClient.getData(objectConfig.getCollection(), dbFilter, dbSort, page, pageSize);
				dbResultList = dbResult.getList("result");
			} else {
				dbResultList = generateNonPersistentObjectData(session, objectConfig, filter, searchText, sort, page, pageSize);
			}
			List<RedbackObject> objectList = convertDBDataToObjects(session, objectConfig, objectFilter, dbResultList, page == 0, true);
			if(addRelated) addRelatedBulk(session, (List<RedbackElement>)(List<?>)objectList);
			return objectList;			
		}
		catch(Exception e)
		{
			throw new RedbackException("Error getting object list", e);
		}
	}

	public void streamObjects(Session session, String objectName, DataMap filter, String searchText, DataMap sort, int chunkSize, int advance, boolean addToSession, DataStream<RedbackObject> objectStream) throws RedbackException 
	{
		ObjectConfig objectConfig = getConfigIfCanRead(session, objectName);
		try
		{
			DataMap objectFilter = generateObjectFilter(session, objectName, filter, searchText);
			MultiStreamPipeline<RedbackObject> msp = new MultiStreamPipeline<RedbackObject>(objectStream, 2);
			new StaticStreamSource<RedbackObject>(msp.getSourceDataStream(0), getNewOrUpdatedObjects(session, objectConfig, filter));
			ConverterStreamPipeline<RedbackObject, DataMap> csp = new ConverterStreamPipeline<RedbackObject, DataMap>(msp.getSourceDataStream(1), new Converter<RedbackObject, DataMap>() {
				public RedbackObject convert(DataMap data) throws DataException, RedbackException {
					return convertDBDataToObjectIfStillApplies(session, objectConfig, filter, data, addToSession);
				}});
			if(objectConfig.isPersistent()) {
				DataMap dbFilter = generateDBFilter(session, objectConfig, objectFilter);
				DataMap dbSort = generateDBSort(session, objectConfig, sort);
				dataClient.streamData(objectConfig.getCollection(), dbFilter, dbSort, chunkSize, advance, csp.getSourceDataStream());
			} else { // Non persistent objects
				DataList dbResultList = generateNonPersistentObjectData(session, objectConfig, filter, searchText, sort, 0, 5000);
				new StaticStreamSource<DataMap>(csp.getSourceDataStream(), convertDataListToList(dbResultList));
			}					
		}
		catch(Exception e)
		{
			Logger.severe("rb.objects.stream", e);
			objectStream.sendError(new RedbackException("Error getting object list", e));
		}
	}
	
	public List<RedbackObject> listRelatedObjects(Session session, String objectName, String uid, String attributeName, DataMap filterData, String searchText, DataMap sort, boolean addRelated) throws RedbackException
	{
		return listRelatedObjects(session, objectName, uid, attributeName, filterData, searchText, sort, addRelated, 0, 50);
	}
	
	public List<RedbackObject> listRelatedObjects(Session session, String objectName, String uid, String attributeName, DataMap filterData, String searchText, DataMap sort, boolean addRelated, int page, int pageSize) throws RedbackException
	{
		RedbackObject object = getObject(session, objectName, uid);
		return object.getRelatedList(attributeName, filterData, searchText, sort, page, pageSize);
	}
	
	public RedbackObject updateObject(Session session, String objectName, String id, DataMap updateData) throws RedbackException
	{
		RedbackObject object = getObject(session, objectName, id);
		Iterator<String> it = updateData.keySet().iterator();
		while(it.hasNext())
		{
			String attributeName = it.next();
			object.put(attributeName, new Value(updateData.get(attributeName)));
		}
		return object;
	}
	
	public RedbackObject createObject(Session session, String objectName, String uid, String domain, DataMap initialData) throws RedbackException
	{
		ObjectConfig objectConfig = objectConfigs.get(session, objectName);
		RedbackObject object = new RedbackObject(session, this, objectConfig, uid, domain);
		if(initialData != null)
		{
			session.pushScriptLevel(objectName + "._createobject");
			for(String attributeName: initialData.keySet())
			{
				boolean isFilter = false;
				Object value = initialData.get(attributeName);
				if(attributeName.startsWith("$")) 
					isFilter = true;
				else if(value instanceof DataMap)
					for(String key: ((DataMap)value).keySet())
						if(key.startsWith("$"))
							isFilter = true;
				if(!isFilter)
					object.put(attributeName, new Value(value));
			}
			session.popScriptLevel();
			Logger.fine("rb.objects.create", new DataMap("object", object.getObjectConfig().getName(), "uid", object.getUID().getString()));
		}
		return object;				
	}
	
	public void deleteObject(Session session, String objectName, String uid) throws RedbackException
	{
		RedbackObject object = getObject(session, objectName, uid);
		if(object != null) {
			object.delete();
		}
	}	
	
	public long countObjects(Session session, String objectName, DataMap filter, String searchText) throws RedbackException
	{
		ObjectConfig objectConfig = getConfigIfCanRead(session, objectName);
		try
		{
			DataMap objectFilter = generateObjectFilter(session, objectName, filter, searchText);
			if(objectConfig.isPersistent()) 
			{
				DataMap dbFilter = generateDBFilter(session, objectConfig, objectFilter);
				long count = dataClient.countData(objectConfig.getCollection(), dbFilter);
				return count;
			} else {
				return -1;
				//throw new RedbackException("Cannot count non-persistent objects '" + objectName + "'");
			}
		}
		catch(Exception e)
		{
			throw new RedbackException("Error getting object list", e);
		}
	}
	
	public RedbackObject executeObjectFunction(Session session, String objectName, String id, String function, Object param) throws RedbackException
	{
		RedbackObject object = getObject(session, objectName, id);
		object.executeFunction(function, param);
		return object;
	}
	
	public Object executeFunction(Session session, String functionName, Object param) throws RedbackException
	{
		Object ret = null;
		ScriptConfig scriptCfg = globalScripts.get(session, functionName, false);
		if(scriptCfg != null) {
			if(session.getUserProfile().canExecute("rb.scripts." + functionName) || session.getUserProfile().canExecute("rb.accesscat." + scriptCfg.getAccessCategory())) {
				DomainScriptLogger domainScriptLogger = null;	
				Function function = scriptCfg.getFunction();
				session.pushScriptLevel(functionName);
				ScriptContext context = session.getScriptContext().createChild();
				if(scriptCfg.getDomain() != null) {
					session.pushDomainLock(scriptCfg.getDomain());
					domainScriptLogger = new DomainScriptLogger(dataClient, scriptLogCollection, session, scriptCfg.getDomain(), scriptCfg.getName(), "info");
				}
				try {
					context.put("param", io.redback.utils.js.Converter.convertIn(param));
					if(scriptCfg.getDomain() != null) {
						context.declare("log", domainScriptLogger);
						context.put("dc", new DomainClientJSWrapper(getDomainClient(), session, scriptCfg.getDomain()));
						context.put("ic", new IntegrationClientJSWrapper(getIntegrationClient(), session, scriptCfg.getDomain()));
					} else {
						context.put("ic", new IntegrationClientJSWrapper(getIntegrationClient(), session));
					}
					ret = function.call(context);
				} catch(Exception e) {
					if(domainScriptLogger != null)
						domainScriptLogger.log(StringUtils.rollUpExceptions(e));
					throw new RedbackException("Error in script " + functionName, e);
				} finally {
					if(domainScriptLogger != null) {
						session.popDomainLock();
						domainScriptLogger.commit();
					}
					session.popScriptLevel();
				}	
			} else {
				throw new RedbackUnauthorisedException("No rights to execute script " + functionName);
			}			
		}
		return ret;
	}	
		
	public void streamPack(Session session, String name, DataStream<RedbackObject> objectStream) throws RedbackException 
	{
		final PackConfig packConfig = packConfigs.get(session, name);
		PackStream packStream = new PackStream(session, this, objectStream);
		try {
			if(packConfig.hasQueries()) {
				for(QueryConfig query: packConfig.getQueries()) 
					packStream.addQuery(query.getObjectName(), query.getFilter(session));
			} else {
				Function script = packConfig.getScript();
				ScriptContext context = session.getScriptContext().createChild();
				context.put("stream", new PackStreamJSWrapper(packStream));
				script.call(context);
			}
			packStream.start();
		} catch(Exception e) {
			throw new RedbackException("Error starting pack stream" + name, e);
		} 		
	}
	
	public List<FunctionInfo> listFunctions(Session session, String category) throws RedbackException {
		List<FunctionInfo> retList = new ArrayList<FunctionInfo>();
		List<ScriptConfig> list = globalScripts.list(session, new DataMap("category", category));
		for(ScriptConfig sc: list) {
			if(session.getUserProfile().canExecute("rb.scripts." + sc.getName()) || session.getUserProfile().canExecute("rb.accesscat." + sc.getAccessCategory())) {
				retList.add(new FunctionInfo(sc.getName(), sc.getDescription(), sc.getShowExpression(), sc.getTimeout(), sc.getIcon(), sc.getConfirm()));
			}
		}
		return retList;
	}
	
	public void fork(Session session, String objectName, String id, String function, DataMap param) throws RedbackException
	{
		DataMap request = new DataMap();
		request.put("action", "execute");
		request.put("function", function);
		if(objectName != null && id != null) {
			request.put("object", objectName);
			request.put("uid", id);			
		}
		if(param != null) {
			request.put("param", param);
		}
		Payload reqP = new Payload(request);
		reqP.metadata.put("session", session.id);
		reqP.metadata.put("token", session.token);
		if(session.getTimezone() != null)
			reqP.metadata.put("timezone", session.getTimezone());
		try {
			firebus.requestServiceAndForget(name, reqP);
		} catch(Exception e) {
			throw new RedbackException("Error forking execution");
		}
	}
	
	public void elevateSession(Session session) throws RedbackException {
		session.elevate(sysUserManager.getToken(session), sysUserManager.getProfile(session));
	}
	
	public void demoteSession(Session session) throws RedbackException {
		session.demote();
	}
	
	
	@SuppressWarnings("unchecked")
	public List<RedbackAggregate> aggregateObjects(Session session, String objectName, DataMap filter, String searchText, DataList tuple, DataList metrics, DataMap sort, DataList base, boolean addRelated, int page, int pageSize) throws RedbackException
	{
		List<RedbackAggregate> list = new ArrayList<RedbackAggregate>();
		
		ObjectConfig objectConfig = getConfigIfCanRead(session, objectName);
		try
		{
			DataMap objectFilter = generateObjectFilter(session, objectName, filter, searchText);
			//if(base != null)
			//	objectFilter.merge(new DataMap("$or", base)); //To be honest, I don't remember why the base needed to be added as a filter.
			DataList dbResultList = null;
			
			if(objectConfig.isPersistent()) 
			{
				DataMap dbFilter = generateDBFilter(session, objectConfig, objectFilter);						
				DataList dbTuple = new DataList();
				for(int i = 0; i < tuple.size(); i++) {
					String attributeName = tuple.get(i) instanceof DataMap ? tuple.getObject(i).getString("attribute") : tuple.getString(i);
					String dbField = attributeName.equals("uid") ? objectConfig.getUIDDBKey() : objectConfig.getAttributeConfig(attributeName).getDBKey();
					if(tuple.get(i) instanceof DataMap) {
						DataMap tupleItem = (DataMap)tuple.getObject(i).getCopy();
						tupleItem.put("attribute", dbField);
						dbTuple.add(tupleItem);
					} else {
						dbTuple.add(dbField);
					}
				}
				DataList dbMetrics = new DataList();
				for(int i = 0; i < metrics.size(); i++)
				{
					DataMap metric = metrics.getObject(i);
					String metricName = metric.getString("name");
					if(metricName != null && objectConfig.getAttributeConfig(metricName) == null) {
						String function = metric.getString("function");
						if(function.equals("count") || function.equals("sum") || function.equals("max") || function.equals("min"))
						{
							DataMap dbMetric = new DataMap();
							dbMetric.put("function", function);
							if(!function.equals("count"))
							{
								String attribute = metric.getString("attribute");
								if(attribute != null) {
									String subfield = null;
									if(attribute.contains(".")) {
										subfield = attribute.substring(attribute.indexOf(".") + 1);
										attribute = attribute.substring(0, attribute.indexOf("."));
									}
									AttributeConfig attCfg = objectConfig.getAttributeConfig(attribute);
									String dbField = null;
									if(attCfg != null) {
										dbField = attCfg.getDBKey() + (subfield != null ? ("." + subfield) : "");
										dbMetric.put("field", dbField);
									}
								}
							}
							dbMetric.put("name", metricName);
							dbMetrics.add(metric);
						} 
						else
						{
							throw new RedbackException("The metric function hasn't been provided");
						}
					} 
					else 
					{
						throw new RedbackException("A metric cannot have the same name as one of the object's attribute");
					}
				}
				DataMap dbSort = generateDBSort(session, objectConfig, sort);
				DataMap dbResult = dataClient.aggregateData(objectConfig.getCollection(), dbFilter, dbTuple, dbMetrics, dbSort, page, pageSize);
				dbResultList = dbResult.getList("result");
			} 
			else 
			{
				Function gs = objectConfig.getGenerationScript();
				if(gs != null) {
					ScriptContext context = session.getScriptContext().createChild();
					context.put("filter", filter);
					context.put("tuple", tuple);
					context.put("metrics", metrics);
					context.put("action", "aggregate");
					Object o = gs.call(context);
					if(o instanceof DataList)
						dbResultList = (DataList)o;
					else
						dbResultList = new DataList();
				}
			}		
			
			if(base != null) {
				DataList baseDb = new DataList();
				for(int i = 0; i < base.size(); i++) {
					DataMap baseItem = base.getObject(i);
					DataMap baseDbItem = new DataMap();
					for(String baseAttr: baseItem.keySet()) {
						String baseDbAttr = objectConfig.getAttributeConfig(baseAttr).getDBKey();
						baseDbItem.put(baseDbAttr, baseItem.getString(baseAttr));
					}
					DataMap dbDataMatch = null;
					for(int j = 0; j < dbResultList.size(); j++) {
						DataMap dbData = dbResultList.getObject(j);
						boolean match = true;
						for(String baseDbAttr: baseDbItem.keySet()) {
							if(!baseDbItem.getString(baseDbAttr).equals(dbData.getString(baseDbAttr)))
								match = false;
						}
						if(match) {
							dbDataMatch = dbData;
							break;
						}
					}
					
					for(int j = 0; j < metrics.size(); j++)
					{
						DataMap metric = metrics.getObject(j);
						String metricName = metric.getString("name");
						baseDbItem.put(metricName, dbDataMatch != null ? dbDataMatch.getNumber(metricName) : 0);
					}
					baseDb.add(baseDbItem);
				}
				dbResultList = baseDb;
			}
								
			for(int i = 0; i < dbResultList.size(); i++)
			{
				DataMap dbData = dbResultList.getObject(i);
				RedbackAggregate aggregate = new RedbackAggregate(session, this, objectConfig, dbData);
				list.add(aggregate);
			}
			
			if(addRelated)
				addRelatedBulk(session, (List<RedbackElement>)(List<?>)list);
			return list;	
		}
		catch(Exception e)
		{
			throw new RedbackException("Error aggregating objects", e);
		}
	}
	
	public Value getNewID(Session session, String name) throws FunctionErrorException, FunctionTimeoutException
	{
		Payload request = new Payload(name);
		request.metadata.put("mime", "text/plain");
		request.metadata.put("session", session.getId());
		Payload response = firebus.requestService(idGeneratorServiceName, request); 
		String value = response.getString();
		return new Value(value);
	}
	
	public void executeUpdateHooks(Session session, String objectname, String field, String domain, String uid) {
		String key = domain + ":" + objectname+ "." + field;
		if(onUpdateHooks.containsKey(key)) {
			List<ScriptHook> hooks = onUpdateHooks.get(key);
			if(hooks != null) {
				for(ScriptHook hook: hooks) {
					try {
						DataMap param = new DataMap("objectname", objectname, "uid", uid);
						executeFunction(session, hook.scriptName, param);
					} catch(Exception e) {
						Logger.userError("rb.objects.executesavehook", "Error executing script hooks on save of attribute '" + hook.field + "'", e);
					}						
				}
			}
		}
	}
	
	public void initiateCurrentTransaction(Session session, boolean store)  throws RedbackException
	{
		session.setScriptContext(createScriptContext(session));
		if(store)
			session.setTxStore(new TxStore<Object>());
	}
	
	public void commitCurrentTransaction(Session session, boolean isFinal) throws RedbackException
	{
		if(session.hasTxStore()) {
			boolean reloadSettings = false;
			List<Object> callQueue = session.getTxStore().getAll("callqueue");
			while(callQueue.size() > 0) {
				Object c = callQueue.removeFirst();
				try {
					DeferredCall call = (DeferredCall)c;
					session.pushScriptLevel(call.scriptName);
					call.function.call();
					session.popScriptLevel();
				} catch(ScriptException e) {
					throw new RedbackException("Error calling deferred scripts", e);
				}
			}
			session.getTxStore().clear("callqueue");
			
			int i = 0;
			Set<RedbackObject> objectList = new LinkedHashSet<RedbackObject>();
			Set<RedbackObject> updatedList = new LinkedHashSet<RedbackObject>();
			Set<RedbackObject> deletedList = new LinkedHashSet<RedbackObject>();
			List<DataTransaction> dbtxs = new ArrayList<DataTransaction>();
			List<Object> txList = session.getTxStore().getAll("object");
			while(i < txList.size()) { //This is so the list can grow as onSaves are being done (creation of new objects onSave)
				RedbackObject rbObject = (RedbackObject)txList.get(i++);
				objectList.add(rbObject);
				if(rbObject.isDeleted) {
					deletedList.add(rbObject);
					dbtxs.add(rbObject.getDBDeleteTransaction());
				} else if(rbObject.isUpdated()) {
					updatedList.add(rbObject);
					rbObject.onSave();
					dbtxs.add(rbObject.getDBUpdateTransaction());
					if(settingsCollection != null && rbObject.getObjectConfig().getCollection().equals(settingsCollection.getName()))
						reloadSettings = true;
				}
				dbtxs.addAll(rbObject.getDBTraceTransactions());
			}
			session.getTxStore().clear("object");
			
			executeSaveHooks(session, updatedList, false);
			
			if(dbtxs.size() > 0) {
				if(this.useMultiDBTransactions) {
					dataClient.multi(dbtxs);
				} else {
					for(DataTransaction tx: dbtxs) {
						dataClient.runTransaction(tx);
					}
				}
			}

			for(RedbackObject rbObject: deletedList) 
				rbObject.afterDelete();
			
			for(RedbackObject rbObject: updatedList) 
				rbObject.afterSave();

			executeSaveHooks(session, updatedList, true);
			
			signal(objectList);
			session.setStat("objects", objectList.size());
			session.setStat("updates", updatedList.size());
			if(reloadSettings) this.sendSettingsClear();
			if(!isFinal) { //Refilling the TxStore as commit may be used mid-transaction
				for(RedbackObject object: objectList) { 
					if(!object.isDeleted) {
						if(object.isUpdated()) object.commitUpdates();
						String key = object.getObjectConfig().getName() + ":" + object.getUID().getString();
						session.getTxStore().add("object", key, object);
					}
				}
			}
		}
	}
	
	protected void executeSaveHooks(Session session, Set<RedbackObject> updatedList, boolean afterSave)
	{
		Map<ScriptHook, DataList> bulkCalls = new LinkedHashMap<ScriptHook, DataList>();
		Map<String, List<ScriptHook>> map = afterSave ? afterSaveHooks : onSaveHooks;
		for(RedbackObject obj: updatedList) {
			String objectName = obj.getObjectConfig().getName();
			String domain = obj.getDomain().getString();
			List<String> updatedAttributes = new ArrayList<String>(obj.getUpdatedAttributes());
			for(String attribute: updatedAttributes) {
				String key = domain + ":" + objectName + "." + attribute;
				List<ScriptHook> hooks = map.get(key);
				if(hooks != null) {
					for(ScriptHook hook: hooks) {
						if(hook.isBulk()) {
							String uid = obj.getUID().getString();
							DataList uids = bulkCalls.get(hook);
							if(uids == null) {
								uids = new DataList();
								bulkCalls.put(hook, uids);
							}
							if(!uids.contains(uid))
								uids.add(uid);
						} else {
							try {
								DataMap param = new DataMap("objectname", objectName, "uid", obj.getUID().getString());
								executeFunction(session, hook.scriptName, param);
							} catch(Exception e) {
								Logger.userError("rb.objects.executesavehook", "Error executing script hooks on save of attribute '" + hook.field + "'", e);
							}
						}
					}
				}
			}
		}
		for(Map.Entry<ScriptHook, DataList> entry: bulkCalls.entrySet()) {
			ScriptHook hook = entry.getKey();
			DataMap param = new DataMap("objectname", hook.getObject(), "uids", entry.getValue());
			try {
				executeFunction(session, hook.scriptName, param);
			} catch(Exception e) {
				Logger.userError("rb.objects.executesavehook", "Error executing script hooks on save of attribute '" + hook.field + "'", e);
			}
		}
	}

	protected List<RedbackObject> getNewOrUpdatedObjects(Session session, ObjectConfig objectConfig, DataMap objectFilter) throws RedbackException 
	{
		RedbackObjectList objectList = new RedbackObjectList();
		if(session.getTxStore() != null) {
			List<Object> txList = session.getTxStore().getAll("object");
			for(Object o: txList) {
				RedbackObject rbo = (RedbackObject)o;
				if(rbo.getObjectConfig().getName().equals(objectConfig.getName()) && rbo.filterApplies(objectFilter) && !rbo.filterOriginallyApplied(objectFilter))
					objectList.add(rbo);
			}			
		}
		return objectList;
	}

	protected List<DataMap> convertDataListToList(DataList dataList) 
	{
		List<DataMap> list = new ArrayList<DataMap>();
		if(dataList != null) 
			for(int i = 0; i < dataList.size(); i++)
				list.add(dataList.getObject(i));
		return list;
	}

	
	protected List<RedbackObject> convertDBDataToObjects(Session session, ObjectConfig objectConfig, DataMap objectFilter, DataList dbResultList, boolean includeNewObjects, boolean addToTxStore) throws RedbackException 
	{
		return convertDBDataToObjects(session, objectConfig, objectFilter, convertDataListToList(dbResultList), includeNewObjects, addToTxStore);
	}

	protected List<RedbackObject> convertDBDataToObjects(Session session, ObjectConfig objectConfig, DataMap objectFilter, List<DataMap> dbResultList, boolean includeNewObjects, boolean addToTxStore) throws RedbackException 
	{
		RedbackObjectList objectList = new RedbackObjectList();
		if(includeNewObjects)  
			objectList.addAll(getNewOrUpdatedObjects(session, objectConfig, objectFilter));

		if(dbResultList != null) { 
			for(DataMap dbData : dbResultList) {
				RedbackObject rbo = convertDBDataToObjectIfStillApplies(session, objectConfig, objectFilter, dbData, addToTxStore);
				if(rbo != null)
					objectList.add(rbo);
			}
		}
		return objectList;
	}
	
	protected RedbackObject convertDBDataToObjectIfStillApplies(Session session, ObjectConfig objectConfig, DataMap objectFilter, DataMap dbData, boolean addToTxStore) throws RedbackException 
	{
		String key = objectConfig.getName() + ":" + dbData.getString(objectConfig.getUIDDBKey());
		RedbackObject rbo = session.hasTxStore() ? (RedbackObject)session.getTxStore().get("object", key) : null; 
		if(rbo != null) {
			if(rbo.isDeleted || (objectFilter != null && !rbo.filterApplies(objectFilter)))
				rbo = null;
		} else {
			rbo = new RedbackObject(session, this, objectConfig, dbData);
			if(addToTxStore && session.hasTxStore())
				session.getTxStore().add("object", key, rbo);
		}
		return rbo;
	}
	
	protected DataList generateNonPersistentObjectData(Session session, ObjectConfig objectConfig, DataMap filter, String searchText, DataMap sort, int page, int pageSize) throws RedbackException, ScriptException
	{
		DataList dbResultList = null;
		Function gs = objectConfig.getGenerationScript();
		if(gs != null) {
			ScriptContext context = session.getScriptContext().createChild();
			context.put("dc", new DomainClientJSWrapper(getDomainClient(), session, session.getUserProfile().getDefaultDomain()));
			context.put("filter", filter);
			context.put("sort", sort);
			context.put("search", searchText);
			context.put("action", "list");
			context.put("page", page);
			context.put("pageSize", pageSize);
			Object o = gs.call(context);
			if(o instanceof DataList)
				dbResultList = (DataList)o;
		}
		return dbResultList;
	}
	
	protected DataMap generateObjectFilter(Session session, String objectName, DataMap filter, String searchText) throws RedbackException 
	{
		DataMap objectFilter = new DataMap();
		DataList objectFilterAndList = new DataList();
		if(filter != null)
			objectFilterAndList.add(filter);
		if(searchText != null  &&  searchText.length() > 0)
			objectFilterAndList.add(generateSearchFilter(session, objectName, searchText.trim(), filter));
		DataMap rightsReadFilter = generateRightsReadFilter(session, objectName);
		if(rightsReadFilter != null)
			objectFilterAndList.add(rightsReadFilter);
		if(objectFilterAndList.size() == 0) 
			objectFilter = new DataMap();
		else if(objectFilterAndList.size() == 1)
			objectFilter = objectFilterAndList.getObject(0);
		else if(objectFilterAndList.size() > 1)
			objectFilter = new DataMap("$and", objectFilterAndList);
		return objectFilter;
	}
	
	protected DataMap generateRightsReadFilter(Session session, String objectName) throws RedbackException 
	{
		DataMap filter = session.getUserProfile().getReadFilter("rb.objects." + objectName);
		if(filter != null) {
			String s = filter.toString(true); //Not ideal to get the cache key;
			ExpressionMap em = readRightsFilters.get(s);
			if(em == null) {
				String funcName = objectName + "_readrightsfilter_" + StringUtils.base16(filter.hashCode());
				em = new ExpressionMap(scriptFactory, funcName, filter);
				readRightsFilters.put(s, em);
			}
			return em.eval(session.getScriptContext());
		} else {
			return null;
		}
	}
	
	protected DataMap generateDBFilter(Session session, ObjectConfig objectConfig, DataMap objectFilter) throws DataException, RedbackException
	{
		DataMap dbFilter = generateDBFilterRecurring(session, objectConfig, objectFilter);
		if(objectConfig.getDomainDBKey() != null) {
			DataMap domainFilter = session.getDomainFilterClause();
			if(domainFilter != null)
				dbFilter.put(objectConfig.getDomainDBKey(), domainFilter);
		}
		return dbFilter;
	}
	
	protected DataMap generateDBFilterRecurring(Session session, ObjectConfig objectConfig, DataMap objectFilter) throws DataException, RedbackException
	{
		DataMap dbFilter = new DataMap();
		if(objectFilter != null) {
			// Preprocess filter to change dot notations into merged sub filters
			DataMap cleanFilter = new DataMap();
			for(String key: objectFilter.keySet()) 
			{
				DataEntity val = objectFilter.get(key);
				if(key.contains(".")) 
				{
					String keyRoot = key.substring(0, key.indexOf("."));
					String remainder = key.substring(key.indexOf(".") + 1);
					if(!cleanFilter.containsKey(keyRoot)) cleanFilter.put(keyRoot, new DataMap());
					if(cleanFilter.get(keyRoot) instanceof DataMap)
						cleanFilter.getObject(keyRoot).put(remainder, val);
				} 
				else 
				{
					cleanFilter.put(key, val);
				}
			}
			// Convert the filter while resolving sub filters
			for(String key: cleanFilter.keySet()) 
			{
				if(key.equals("$or") || key.equals("$and"))
				{
					DataList list = cleanFilter.getList(key);
					DataList dbList = new DataList();
					for(int i = 0; i < list.size(); i++)
					{
						dbList.add(generateDBFilterRecurring(session, objectConfig, list.getObject(i)));
					}
					dbFilter.put(key, dbList);
				}
				else
				{
					AttributeConfig attributeConfig = objectConfig.getAttributeConfig(key);
					String attributeDBKey = key.equals("uid") ? objectConfig.getUIDDBKey() : key.equals("domain") ? objectConfig.getDomainDBKey() : attributeConfig != null ? attributeConfig.getDBKey() : null; 
					if(attributeDBKey != null)
					{
						DataEntity objectFilterValue = cleanFilter.get(key);
						DataEntity dbFilterValue = null;
						if(objectFilterValue instanceof DataMap)
						{
							DataMap objectFilterValueMap = (DataMap)objectFilterValue;
							if(FilterProcessor.isComparativeOperator(objectFilterValueMap)) {
								dbFilterValue = objectFilterValueMap;
							} else if(attributeConfig.hasRelatedObject()) {		
								RelatedObjectConfig roc = attributeConfig.getRelatedObjectConfig();
								ObjectConfig relatedObjectConfig = getConfigIfCanRead(session, roc.getObjectName());
								DataMap subFilter = generateDBFilterRecurring(session, relatedObjectConfig, objectFilterValueMap);
								DataList inList = new DataList();
								int page = 0;
								List<RedbackObject> list;
								do { // all related objects, a page at a time: one page of 1000 left out the rest without an error
									list = listObjects(session, relatedObjectConfig.getName(), subFilter, null, null, false, page++, 1000);
									for(int k = 0; k < list.size(); k++) {
										RedbackObject resultObject = list.get(k);
										Value resultObjectLinkValue = resultObject.get(roc.getLinkAttributeName());
										inList.add(resultObjectLinkValue.getObject());
									}
								} while(list.size() == 1000);
								dbFilterValue = new DataMap("$in", inList);
							} else {
								dbFilterValue = objectFilterValueMap;
							}
						}
						else if(objectFilterValue instanceof DataLiteral)
						{
							String objectFilterValueString = ((DataLiteral)objectFilterValue).getString();
							if(objectFilterValueString != null  &&  objectFilterValueString.startsWith("*")  &&  objectFilterValueString.endsWith("*")  &&  objectFilterValueString.length() >= 2)
								dbFilterValue =  new DataMap("$regex",  objectFilterValueString.substring(1, objectFilterValueString.length() - 1));
							else
								dbFilterValue = ((DataLiteral)objectFilterValue).getCopy();
						}
						dbFilter.put(attributeDBKey, dbFilterValue);
					}
				}
			}
		}
		return dbFilter;
	}
	
	protected DataMap generateDBSort(Session session, ObjectConfig objectConfig, DataMap objectSort) throws DataException, RedbackException
	{
		DataMap dbSort = null;
		if(objectSort != null) {
			dbSort = new DataMap();
			for(int i = 0; objectSort.containsKey(String.valueOf(i)); i++) {
				DataMap sortItem = new DataMap();
				String attribute = objectSort.getObject(String.valueOf(i)).getString("attribute");
				if(attribute != null) {
					String dbKey = null;
					if(attribute.equals("uid"))
						dbKey = objectConfig.getUIDDBKey();
					else if(attribute.equals("domain"))
						dbKey = objectConfig.getDomainDBKey();
					else {
						AttributeConfig attributeConfig = objectConfig.getAttributeConfig(attribute);
						if(attributeConfig != null)
							dbKey = objectConfig.getAttributeConfig(attribute).getDBKey();
					}
					if(dbKey != null) {
						sortItem.put("attribute", dbKey);
						sortItem.put("dir", objectSort.getObject("" + i).getString("dir"));
						dbSort.put("" + i, sortItem);
					} 
				}
			}
		}
		return dbSort;
	}
	
	/**
	 * Builds the search part of a list filter: a regex on every searchable attribute, and for a
	 * searchable related attribute, the uids of the related objects whose own searchable attributes match.
	 * When a hard filter is given, the related search only looks at the related objects that the
	 * filtered objects point to (see getLinkValuesInFilter), so a small list does not scan a big related
	 * collection. The result is the same, as the hard filter is applied to the list anyway.
	 */
	protected DataMap generateSearchFilter(Session session, String objectName, String searchText, DataMap hardFilter) throws RedbackException
	{
		String key = session.getUserProfile().getUsername() + ":" + objectName + ":" + searchText + (hardFilter != null ? ":" + hardFilter.toString(true) : "");
		DataMap filter = searchCache.get(key);
		if(filter == null) {
			String regexExpr = "(?i)" + StringUtils.escapeRegex(searchText) + "";
			filter = new DataMap();
			DataList orList = new DataList();
			ObjectConfig config = objectConfigs.get(session, objectName);
			DataMap hardDbFilter = null;
			boolean hardDbFilterDone = false;
			Iterator<String> it = config.getAttributeNames().iterator();
			while(it.hasNext())
			{
				AttributeConfig attributeConfig = config.getAttributeConfig(it.next());
				if(attributeConfig.getDBKey() != null && attributeConfig.canBeSearched())
				{
					RelatedObjectConfig roc = attributeConfig.getRelatedObjectConfig();
					if(roc == null)
					{
						DataMap orTerm = new DataMap();
						orTerm.put(attributeConfig.getName(), new DataMap("$regex", regexExpr));
						orList.add(orTerm);
					}
					else
					{
						String relatedObjectName = roc.getObjectName();
						ObjectConfig relatedConfig = getConfigIfCanRead(session, relatedObjectName, false);
						if(relatedConfig != null)
						{
							DataList relatedOrList = new DataList();
							Iterator<String> it2 = relatedConfig.getAttributeNames().iterator();
							while(it2.hasNext())
							{
								AttributeConfig relatedAttributeConfig = relatedConfig.getAttributeConfig(it2.next());
								if(relatedAttributeConfig.getDBKey() != null  &&  !relatedAttributeConfig.hasRelatedObject() && relatedAttributeConfig.canBeSearched())
								{
									DataMap orTerm = new DataMap();
									orTerm.put(relatedAttributeConfig.getName(), new DataMap("$regex", regexExpr));
									relatedOrList.add(orTerm);
								}
							}
							if(relatedOrList.size() > 0)
							{
								DataMap relatedFilter = new DataMap("$or", relatedOrList);
								if(!hardDbFilterDone) {
									hardDbFilter = generateNarrowingDBFilter(session, config, hardFilter);
									hardDbFilterDone = true;
								}
								DataList linkValues = getLinkValuesInFilter(config, attributeConfig, hardDbFilter);
								if(linkValues != null) {
									DataList relatedAndList = new DataList();
									relatedAndList.add(new DataMap(roc.getLinkAttributeName(), new DataMap("$in", linkValues)));
									relatedAndList.add(relatedFilter);
									relatedFilter = new DataMap("$and", relatedAndList);
								}
								List<RedbackObject> result = linkValues != null && linkValues.size() == 0 ? new ArrayList<RedbackObject>() : listObjects(session, relatedObjectName, relatedFilter, null, null, false, 0, 1000);
								if(result.size() > 0)
								{
									DataMap orTerm = new DataMap();
									DataList inList = new DataList();
									for(int k = 0; k < result.size(); k++)
									{
										RedbackObject resultObject = result.get(k);
										Value resultObjectLinkValue = resultObject.get(roc.getLinkAttributeName());
										inList.add(resultObjectLinkValue.getObject());
									}
									orTerm.put(attributeConfig.getName(), new DataMap("$in", inList));
									orList.add(orTerm);
								}
							}
						}
					}
				}
			}
			if(orList.size() == 1)
				filter = orList.getObject(0);
			if(orList.size() > 1)
				filter.put("$or", orList);
			searchCache.put(key, filter);
		}
		return filter;
	}

	/**
	 * The hard filter as a db filter, resolved once per search for all related attributes (resolving
	 * it can itself list related objects). Null when there is no hard filter or the object is not stored.
	 */
	protected DataMap generateNarrowingDBFilter(Session session, ObjectConfig objectConfig, DataMap hardFilter) throws RedbackException
	{
		if(hardFilter == null || hardFilter.keySet().size() == 0 || !objectConfig.isPersistent())
			return null;
		try
		{
			return generateDBFilter(session, objectConfig, hardFilter);
		}
		catch(DataException e)
		{
			throw new RedbackException("Error generating the filter for the search", e);
		}
	}

	/**
	 * The distinct values of a related attribute among the objects the hard db filter keeps, read with one
	 * group by on the object's own collection. Returns null (no narrowing) when there is no hard filter,
	 * the attribute holds lists, or there are more values than one related search page (1000).
	 */
	protected DataList getLinkValuesInFilter(ObjectConfig objectConfig, AttributeConfig attributeConfig, DataMap dbFilter) throws RedbackException
	{
		String dbKey = attributeConfig.getDBKey();
		if(dbFilter == null || dbKey.contains("."))
			return null;
		int max = 1000;
		DataList dbTuple = new DataList();
		dbTuple.add(dbKey);
		DataMap dbResult = dataClient.aggregateData(objectConfig.getCollection(), dbFilter, dbTuple, new DataList(), null, 0, max + 1);
		DataList rows = dbResult.getList("result");
		if(rows.size() > max)
			return null;
		DataList values = new DataList();
		for(int i = 0; i < rows.size(); i++)
		{
			DataEntity value = rows.getObject(i).get(dbKey);
			if(value instanceof DataLiteral && ((DataLiteral)value).getObject() != null)
				values.add(((DataLiteral)value).getObject());
			else if(value != null)
				return null;
		}
		return values;
	}

	
	protected void signal(Set<RedbackObject> list)
	{
		if(objectUpdateChannel != null && list.size() > 0) 
		{
			try 
			{
				DataList outList = new DataList();
				for(RedbackObject object: list)
					outList.add(object.getDataMap(true, false));
				Payload payload = new Payload(new DataMap("list", outList));
				firebus.publish(objectUpdateChannel, payload);					
			}
			catch(Exception e) 
			{
				Logger.severe("rb.objects.signal.error", e);
			}
		}		
	}
	
	protected void sendSettingsClear() 
	{
		firebus.publish("_rb_config_rbos_settings_refresh", new Payload());
	}
	
	protected void sendHookRefresh() 
	{
		firebus.publish("_rb_config_rbos_hooks_refresh", new Payload());
	}

}


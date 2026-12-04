package io.redback.services.impl;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import io.firebus.Firebus;
import io.firebus.data.DataEntity;
import io.firebus.data.DataList;
import io.firebus.data.DataLiteral;
import io.firebus.data.DataMap;
import io.firebus.logging.Logger;
import io.firebus.script.Function;
import io.firebus.script.ScriptFactory;
import io.firebus.script.exceptions.ScriptException;
import io.redback.client.ConfigClient;
import io.redback.client.DataClient;
import io.redback.exceptions.RedbackException;
import io.redback.exceptions.RedbackInvalidRequestException;
import io.redback.exceptions.RedbackUnauthorisedException;
import io.redback.security.Session;
import io.redback.security.js.SessionJSWrapper;
import io.redback.services.UIServer;
import io.redback.utils.CollectionConfig;
import io.redback.utils.ConfigCache;
import io.redback.utils.HTML;
import io.redback.utils.HTMLMetaParser;
import io.redback.utils.KeyEscaper;
import io.redback.utils.ResolvedRights;
import io.redback.utils.StringUtils;
import io.redback.utils.js.HTMLJSWrapper;
import io.redback.utils.js.RedbackUtilsJSWrapper;

public class RedbackUIServer extends UIServer 
{
	protected String devpath;
	protected ScriptFactory scriptFactory;
	protected HashMap<String, Function> jspScripts;
	protected ConfigCache<DataMap> viewConfigs;
	protected ConfigCache<DataMap> menuConfigs;
	protected ConfigCache<DataMap> scriptConfigs;
	protected ConfigClient configClient;
	protected DataClient dataClient;
	protected String userUpdateChannel; 
	protected CollectionConfig viewCollection;
	protected CollectionConfig traceCollection;
	protected DataMap serviceMap;
	
	public RedbackUIServer(String n, DataMap c, Firebus f) 
	{
		super(n, c, f);
		devpath = config.getString("devpath");
		scriptFactory = new ScriptFactory(); 
		jspScripts = new HashMap<String, Function>();
		configClient = new ConfigClient(firebus, config.getString("configservice"));
		if(config.containsKey("dataservice")) {
			dataClient = new DataClient(firebus, config.getString("dataservice"));
		}
		viewCollection = new CollectionConfig(config.getObject("collection"), "rbui_view");
		viewConfigs = new ConfigCache<DataMap>(configClient, "rbui", "view", 3600000, new ConfigCache.ConfigFactory<DataMap> () {
			public DataMap createConfig(DataMap map) throws Exception {
				return KeyEscaper.escape(map);
			}
		});
		menuConfigs = new ConfigCache<DataMap>(configClient, "rbui", "menu", 3600000, new ConfigCache.ConfigFactory<DataMap> () {
			public DataMap createConfig(DataMap map) throws Exception {
				return KeyEscaper.escape(map);
			}
		});
		scriptConfigs = new ConfigCache<DataMap>(configClient, "rbui", "script", 3600000, new ConfigCache.ConfigFactory<DataMap> () {
			public DataMap createConfig(DataMap map) throws Exception {
				return map;
			}
		});
		userUpdateChannel = config.getString("userupdatechannel");
		traceCollection = config.containsKey("tracecollection") ? new CollectionConfig(dataClient, config.getObject("tracecollection"), "rbt_trace") : null;
		serviceMap = config.getObject("servicemap");
	}
	
	public void configure() {
		super.configure();
		viewConfigs.clear();
		menuConfigs.clear();
		scriptConfigs.clear();
	}

	protected HTML getAppClient(Session session, String name, String version) throws RedbackException
	{
		HTML html = null;
		Map<String, Object> context = new HashMap<String, Object>();
		context.put("global", config.getObject("globalvariables"));
		context.put("version", version);
		context.put("servicemap", serviceMap);
		context.put("utils", new RedbackUtilsJSWrapper());
		context.put("session", new SessionJSWrapper(session));
		context.put("useclientforapi", config.getBoolean("useclientforapi"));
		try {
			DataMap appConfig = getAppConfig(session, name);
			String page = appConfig.getString("page");
			context.put("config", appConfig);
			html = executeJSP("pages/" + page, version, context);			
		} catch(Exception e) {
			Logger.warning("rb.ui.getapp", e.getMessage());
			html = executeJSP("pages/error", version, context).inject("errormessage", formatErrorMessage(e.getMessage(), e.getCause()));
		}
		return html;
	}
	
	protected DataMap getAppConfig(Session session, String name) throws RedbackException
	{
		if(session != null)
		{
			DataMap appConfig = null;
			if(name != null) {
				appConfig = configClient.getConfig(session, "rbui", "app", name); 
			} else {
				DataMap result = configClient.listConfigs(session, "rbui", "app", new DataMap("isdefault", true));
				if(result.getList("result").size() > 0) {
					appConfig = result.getList("result").getObject(0);
				}
			}
			if(appConfig != null) 
			{
				String appName = appConfig.getString("name");
				if(session.getUserProfile().canRead("rb.apps." + appName))
				{
					DataMap ret = (DataMap)appConfig.getCopy();
					DataList menuConfig = appConfig.getList("menu");
					DataList menus = new DataList();
					if(menuConfig != null) {
						for(int i = 0; i < menuConfig.size(); i++) {
							DataMap menu = buildMenuFor(session, menuConfig.getString(i));
							if(menu != null)
								menus.add(menu);
						}						
					}
					ret.put("menu", menus);
					return ret;
				}
				else 
				{
					throw new RedbackUnauthorisedException("Unauthorised to access application '" + appName + "'");
				}
			}
			else if(name != null)
			{
				throw new RedbackInvalidRequestException("Application '" + name + "' does not exist");
			}
			else 
			{
				throw new RedbackInvalidRequestException("Default application was not found");
			}
		}
		else
		{
			throw new RedbackInvalidRequestException("Session is required to retrieve app config");
		}
	}
	
	protected DataMap buildMenuFor(Session session, String name) throws RedbackException
	{
		DataMap menuConfig = menuConfigs.get(session, name);
		if(menuConfig != null)
			return buildMenuFor(session, menuConfig);
		return null;
	}
	
	protected DataMap buildMenuFor(Session session, DataMap menuConfig) throws RedbackException
	{
		if(menuConfig.getString("type").equals("menugroup")) {
			List<DataMap> subMenuConfigs = menuConfigs.list(session, new DataMap("group", menuConfig.getString("name"))); 
			subMenuConfigs.sort(new Comparator<DataMap>() {public int compare(DataMap a, DataMap b) {return a.getNumber("order").intValue() - b.getNumber("order").intValue();}});
			DataList subList = new DataList();
			for(DataMap subMenuConfig: subMenuConfigs) {
				DataMap subMenu = buildMenuFor(session, subMenuConfig);
				if(subMenu != null)
					subList.add(subMenu);
			}
			if(subList.size() > 0) {
				DataMap menu = new DataMap("type", menuConfig.getString("type"), "icon", menuConfig.getString("icon"), "label", menuConfig.getString("label"));
				menu.put("content", subList);
				return menu;
			}
		} else if(menuConfig.getString("type").equals("menulink")) {
			DataMap viewConfig = getViewConfig(session, menuConfig.getString("view"));
			if(viewConfig != null && getViewRights(session, viewConfig).read) {
				return new DataMap("type", menuConfig.getString("type"), "view", menuConfig.getString("view"), "icon", menuConfig.getString("icon"), "label", menuConfig.getString("label"));
			}
		}
		return null;
	}

	protected DataMap getView(Session session, String viewName)
	{
		DataMap view = new DataMap();
		try {
			DataMap viewConfig = getViewConfig(session, viewName);
			if(viewConfig != null) {
				DataMap params = new DataMap();
				ResolvedRights rights = getViewRights(session, viewConfig);
				if(rights.read) {
					StringBuilder onLoadBuilder = new StringBuilder();
					DataList scripts = new DataList();
					if(viewConfig.containsKey("onload"))
						onLoadBuilder.append(viewConfig.getString("onload") + "\r\r");
					addScript(scripts, viewConfig);
					view.put("label", viewConfig.getString("label"));
					view.put("content", getViewContent(session, viewConfig, params, rights, onLoadBuilder, scripts));	
					view.put("onload", onLoadBuilder.toString());
					view.put("scripts", scripts);
					traceGetView(session, viewConfig);
				} else {
					view.put("error", "No access to view " + viewName);
				}	
			}
		} catch(Exception e) {
			view.put("error", "No access to view " + viewName);
			Logger.severe("rb.ui.getview", new DataMap("name", viewName), e);
		}
		return view;
	}
	

	protected DataList getViewContent(Session session, String viewName, DataMap params, ResolvedRights parentRights, StringBuilder onLoadBuilder, DataList scripts) throws RedbackException 
	{
		DataMap viewConfig = getViewConfig(session, viewName);
		if(viewConfig != null) {
			viewConfig = (DataMap)viewConfig.getCopy(); //This is to apply the paramters without changing the base config
			if(viewConfig.containsKey("onload"))
				onLoadBuilder.append(viewConfig.getString("onload") + "\r\r");
			addScript(scripts, viewConfig);
			applyParams(viewConfig, params);
			ResolvedRights rights = getViewRights(session, viewConfig).and(parentRights);
			return getViewContent(session, viewConfig, params, rights, onLoadBuilder, scripts);
		} else { 
			return new DataList();
		}
	}
	
	protected void addScript(DataList scripts, DataMap viewConfig) {
		String script = viewConfig.getString("script");
		if(script != null && !scripts.contains(script))
			scripts.add(script);
	}

	/**
	 * Serves a script config (category "script") as a javascript file, loaded by the client with a script tag.
	 * - The script body runs inside a function, so what it declares stays private
	 * - The object the body returns is what the view's expressions and events reach as "script"
	 * - The client calls the function once per loaded view, so each view keeps its own variables
	 */
	protected String getScript(Session session, String name) throws RedbackException {
		DataMap scriptConfig = scriptConfigs.get(session, name);
		return "window.redback.defineScript(\"" + scriptConfig.getString("name") + "\", function() {\n" + scriptConfig.getString("script") + "\n});";
	}

	protected DataMap getViewConfig(Session session, String name) throws RedbackException {
		DataMap viewConfig = viewConfigs.get(session, name, false);
		return viewConfig;
	}
	
	protected void applyParams(DataMap raw, DataMap params) {
		for(String key: raw.keySet()) {
			DataEntity val = raw.get(key);
			if(val instanceof DataLiteral && ((DataLiteral)val).getType() == DataLiteral.TYPE_STRING) {
				String strVal = ((DataLiteral)val).getString();
				String newVal = StringUtils.replaceParameters(strVal, params);
				if(newVal != strVal) 
					raw.put(key, newVal);
			} else if(val instanceof DataMap) {
				applyParams((DataMap)val, params);
			} else if(val instanceof DataList) {
				DataList list = (DataList)val;
				for(int i = 0; i < list.size(); i++) {
					DataEntity listVal = list.get(i);
					if(listVal instanceof DataMap) 
						applyParams((DataMap)listVal, params);
				}
			}
		}
	}
	
	protected ResolvedRights getViewRights(Session session, DataMap viewConfig) throws RedbackException
	{
		String viewName = viewConfig.getString("name");
		ResolvedRights rights = ResolvedRights.calculate(session, "rb.views." + viewName);
		rights = rights.or(getAccessCatsRights(session, viewConfig));
		return rights;
	}

	protected DataList getViewContent(Session session, DataMap viewConfig, DataMap params, ResolvedRights rights, StringBuilder onLoadBuilder, DataList scripts) throws RedbackException 
	{
		DataList viewContent = new DataList();
		DataList contentList = viewConfig.getList("content");
		if(contentList != null) {
			for(int i = 0; i < contentList.size(); i++) {
				DataMap viewPart = generateViewPartFromComponentConfig(session, contentList.getObject(i), params, rights, onLoadBuilder, scripts); 
				if(viewPart != null)
					viewContent.add(viewPart);
			}			
		}
		return viewContent;
	}

	protected DataMap generateViewPartFromComponentConfig(Session session, DataMap componentConfig, DataMap params, ResolvedRights parentRights, StringBuilder onLoadBuilder, DataList scripts) throws RedbackException
	{
		String type = componentConfig.getString("type");
		ResolvedRights rights = parentRights.copy();
		rights = rights.and(getAccessCatsRights(session, componentConfig));
		boolean requirementsMet = type != null && !type.equals("view") && rights.read;
		if(componentConfig.containsKey("requirewrite") && componentConfig.getBoolean("requirewrite") == true) 
			requirementsMet = requirementsMet && rights.write;
		if(componentConfig.containsKey("requireexecute") && componentConfig.getBoolean("requireexecute") == true) 
			requirementsMet = requirementsMet && rights.execute;
		
		if(requirementsMet)
		{
			DataMap viewPart = new DataMap();
			Iterator<String> it = componentConfig.keySet().iterator();
			while(it.hasNext()) {
				String key = it.next();
				if(!key.equals("content")) {
					viewPart.put(key, componentConfig.get(key));
				}
			}
			if(componentConfig.get("show") == null)
				viewPart.put("show", "true");
			
			if(componentConfig.containsKey("content"))
			{
				DataList componentContentList = componentConfig.getList("content");
				DataList viewPartContentList = new DataList();
				for(int i = 0; i < componentContentList.size(); i++) {
					DataMap childComponentConfig = componentContentList.getObject(i);
					String childType = childComponentConfig.getString("type");
					if(childType.equals("view")) {
						DataMap newParams = (DataMap)params.getCopy();
						if(childComponentConfig.containsKey("params")) newParams.merge(childComponentConfig.getObject("params"));
						DataList childViewContent = getViewContent(session, childComponentConfig.getString("name"), newParams, rights, onLoadBuilder, scripts);
						for(int j = 0; j < childViewContent.size(); j++)
							viewPartContentList.add(childViewContent.getObject(j));
						
					} else {
						DataMap childViewPart = generateViewPartFromComponentConfig(session, childComponentConfig, params, rights, onLoadBuilder, scripts);
						if(childViewPart != null)
							viewPartContentList.add(childViewPart);
					}
				}
				viewPart.put("content", viewPartContentList);
			}
			return viewPart;
		}
		return null;		
	}
	
	protected HTML executeJSP(String name, String version, Map<String, Object> context) throws RedbackException
	{
		Function script = getCompiledJSP(name, version);
		if(script != null) {
			try {
				HTML html = new HTML();
				context.put("sb", new HTMLJSWrapper(html));
				script.call(context);
				return html;
			} catch(ScriptException e) {
				throw new RedbackException("Error executing jsp", e);
			}			
		} else {
			throw new RedbackException("JSP " + name + " does not exist");
		}
	}
	
	protected Function getCompiledJSP(String name, String version) throws RedbackException
	{
		if(version == null)
			version = "default";
		Function script = jspScripts.get(version + "/" + name);
		if(script == null)
		{
			try
			{
				InputStream is = null;
				if(devpath != null)
				{
					File file = new File(devpath + "/" + version + "/jsp/" + name + ".jsp");
					if(file.exists())
						is = new FileInputStream(file);
				}
				else
				{
					is = this.getClass().getResourceAsStream("/io/redback/services/uiserver/" + version + "/jsp/" + name + ".jsp");
				}
				
				if(is != null)
				{
					byte[] bytes = new byte[is.available()];
					is.read(bytes);
					is.close();
					String jsp = new String(bytes);
					
					jsp = jsp.replace("\r", "\\r").replace("\n", "\\n").replace("'", "\\'");
					int pos1 = -1;
					int pos2 = -1;
					while((pos1 = jsp.indexOf("<%=")) != -1  &&  (pos2 = jsp.indexOf("%>", pos1 + 2)) != -1)
						jsp = jsp.substring(0, pos1) + "');\r\nsb.append(" + jsp.substring(pos1 + 3, pos2).trim().replace("\\'", "'") + ");\r\nsb.append('" + jsp.substring(pos2 + 2);
		
					while((pos1 = jsp.indexOf("<%")) != -1  &&  (pos2 = jsp.indexOf("%>", pos1 + 2)) != -1)
						jsp = jsp.substring(0, pos1) + "');\r\n" + jsp.substring(pos1 + 2, pos2).trim().replace("\\'",  "'").replace("\\r\\n", "\r\n") + "\r\nsb.append('" + jsp.substring(pos2 + 2);
					jsp = "sb.append('" + jsp + "');";
					
					List<String> varNames = new ArrayList<String>();
					varNames.add("global");
					varNames.add("utils");
					varNames.add("version");
					varNames.add("session");
					varNames.add("useclientforapi");
					varNames.add("canWrite");
					varNames.add("canExecute");
					varNames.add("config");
					varNames.add("servicemap");
					varNames.add("id");
					varNames.add("parents");
					varNames.add("sb");
					script = scriptFactory.createFunction("jsp_" + version + "_" + name.replace("/", "_"), varNames.toArray(new String[] {}), jsp);
					jspScripts.put(version + "/" + name,  script);
				}
			}
			catch(Exception e)
			{
				throw new RedbackException("Error when trying to retreive " + name + ".jsp", e);
			}					
		}
		return script;
	}	
	
	protected byte[] getImage(Session session, String name) throws RedbackException {
		try {
			//byte[] bytes = null;
			//Reader reader = null;
			InputStream is = null;
			if(devpath != null)
			{
				File file = new File(devpath + File.separator + "rbui" + File.separator + "img" + File.separator + name);
				if(file.exists())
					is = new FileInputStream(file);
			} 
			else 
			{
	    		is = getClass().getResourceAsStream("/io/redback/config/rbui/img/" + name);
			}
	
			if(is != null)
			{
				ByteArrayOutputStream baos = new ByteArrayOutputStream();
				while(is.available() > 0) 
					baos.write(is.read());
				return baos.toByteArray();
			}
			else
			{
				return null;
			}	

		} catch(Exception e) {
			throw new RedbackException("Error getting image", e);
		}
	}

	protected byte[] getResource(Session session, String name, String version) throws RedbackException
	{
		try {
			byte[] bytes = null;
			if(version == null)
				version = "default";
			String type = "";
			if(name.endsWith(".js"))
				type = "js";
			else if(name.endsWith(".css"))
				type = "css";
			else if(name.endsWith(".svg"))
				type = "svg";
			else if(name.endsWith(".ico"))
				type = "ico";
			else if(name.endsWith(".png"))
				type = "png";
			else if(name.endsWith(".apk"))
				type = "apk";
			else if(name.endsWith(".ipa"))
				type = "ipa";
			else if(name.endsWith(".plist"))
				type = "plist";
			
			if(type.equals("svg"))
			{
				DataMap result = configClient.getConfig(session, "rbui", "resource", name); 
				bytes = StringUtils.unescape(result.getString("content")).getBytes();
			}
			else
			{
				InputStream is = null;
				if(devpath != null)
				{
					File file = new File(devpath + "/" + version + "/client/" + type + "/" + name);
					if(file.exists())
						is = new FileInputStream(file);
				}
				else
				{
					is = this.getClass().getResourceAsStream("/io/redback/services/uiserver/" + version + "/client/" + type + "/" + name);
				}
				
				if(is != null)
				{
					ByteArrayOutputStream result = new ByteArrayOutputStream();
					byte[] buffer = new byte[1024];
					int length;
					while ((length = is.read(buffer)) != -1)
					    result.write(buffer, 0, length);
					is.close();
					bytes = result.toByteArray();
				}
				else
				{
					throw new RedbackException("The resource was not found : " + name);
				}
			}
			return bytes;
		} catch(Exception e) {
			throw new RedbackException("Error getting resources", e);
		}
	}
	
	public static DataMap convertFilter(DataMap in)
	{
		DataMap out = new DataMap();
		Iterator<String> it = in.keySet().iterator();
		while(it.hasNext())
		{
			String inKey = it.next();
			String outKey = inKey;
			if(inKey.startsWith("_"))
				outKey = "$" + inKey.substring(1);
			if(in.get(inKey) instanceof DataMap)
				out.put(outKey, convertFilter(in.getObject(inKey)));
			else
				out.put(outKey, in.get(inKey));				
		}
		return out;
	}

	protected DataMap getUrlPreview(Session session, String url) throws RedbackException {
		Pattern pattern = Pattern.compile("^(https:\\/\\/youtu.be\\/|v\\/|u\\/\\w\\/|embed\\/|watch\\?v=|&v=)([^#&?]*).*");
	    Matcher matcher = pattern.matcher(url);
	    boolean matchFound = matcher.find();
	    if(matchFound) {
	    	String part = matcher.group(2);
	    	return new DataMap("url", url, "iframeurl", ("//www.youtube.com/embed/" + part));
	    } else {
	    	DataMap meta = HTMLMetaParser.parseUrl(url);
			meta.put("url", url);
			return meta;
	    }

	}

	protected ResolvedRights getAccessCatsRights(Session session, DataMap item) {
		if(item.containsKey("accesscat")) {
			List<String> accessCats = new ArrayList<String>();
			DataEntity ac = item.get("accesscat");
			if(ac instanceof DataList) {
				DataList list = (DataList)ac;
				for(int i = 0; i < list.size(); i++)
					accessCats.add(list.getString(i));
			} else if(ac instanceof DataLiteral) {
				accessCats.add(((DataLiteral)ac).getString());
			}
			ResolvedRights rights = new ResolvedRights(false, false, false);
			for(String accessCat: accessCats) {
				ResolvedRights acRights = ResolvedRights.calculate(session, "rb.accesscat." + accessCat);
				rights = rights.or(acRights);				
			}
			return rights;
		}
		return null;
	}
	
	protected void traceGetView(Session session, DataMap viewConfig) throws RedbackException {
		if(traceCollection != null && dataClient != null) {
			String viewDomain = viewConfig.getString("domain");
			if(viewDomain == null) viewDomain = session.userProfile.getDefaultDomain();
			dataClient.publishData(traceCollection.getName(), 
				traceCollection.convertObjectToSpecific(new DataMap("_id", UUID.randomUUID().toString())), 
				traceCollection.convertObjectToSpecific(new DataMap("date", new Date(), "username", session.getUserProfile().getUsername(), "domain", viewDomain, "action", "getview", "view", viewConfig.getString("name"))));
		}
	}
}
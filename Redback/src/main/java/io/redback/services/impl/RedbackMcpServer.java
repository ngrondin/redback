package io.redback.services.impl;

import io.firebus.Firebus;
import io.firebus.data.DataList;
import io.firebus.data.DataMap;
import io.redback.client.ObjectClient;
import io.redback.client.RedbackObjectRemote;
import io.redback.exceptions.RedbackException;
import io.redback.exceptions.RedbackInvalidRequestException;
import io.redback.security.Session;
import io.redback.services.McpServer;

/** Offers the objects of the object service as tools. Every call goes there with the caller's session, so its rights apply. */
public class RedbackMcpServer extends McpServer {
	protected ObjectClient objectClient;
	protected DataList tools;

	public RedbackMcpServer(String n, DataMap c, Firebus f) {
		super(n, c, f);
		objectClient = new ObjectClient(f, c.getString("objectservice"));
		DataMap object = property("string", "Object name, as given by list_objects");
		tools = new DataList();
		tools.add(tool("list_objects", "Lists the names of the objects the user can read", new DataMap()));
		tools.add(tool("describe_object", "Lists the attributes of an object: which can be used in a filter, which are searched, and which point to another object", new DataMap("object", object), "object"));
		tools.add(tool("query_objects", "Lists the records of an object, a page at a time", new DataMap(
				"object", object,
				"filter", property("object", "Attribute names and values to match, for example {\"status\": \"active\"}. Mongo operators such as $in, $gt and $or are accepted"),
				"search", property("string", "Text to look for in the searched attributes"),
				"sort", property("object", "Sort keys in order, for example {\"0\": {\"attribute\": \"code\", \"dir\": 1}}. dir -1 is descending"),
				"page", property("integer", "Page number, the first is 0"),
				"pagesize", property("integer", "Records per page, 50 by default")), "object"));
		tools.add(tool("get_object", "Gets one record of an object by its uid", new DataMap("object", object, "uid", property("string", "Uid of the record")), "object", "uid"));
	}

	protected DataList listTools() {
		return tools;
	}

	protected DataMap callTool(Session session, String name, DataMap arguments) throws RedbackException {
		if(name.equals("list_objects"))
			return objectClient.listObjectConfigs(session);
		String object = getRequired(arguments, "object");
		if(name.equals("describe_object"))
			return objectClient.describeObject(session, object);
		if(name.equals("get_object"))
			return objectClient.getObject(session, object, getRequired(arguments, "uid"), false, false).data;
		int page = arguments.containsKey("page") ? arguments.getNumber("page").intValue() : 0;
		int pageSize = arguments.containsKey("pagesize") ? arguments.getNumber("pagesize").intValue() : 50;
		DataList list = new DataList();
		for(RedbackObjectRemote record: objectClient.listObjects(session, object, arguments.getObject("filter"), arguments.getString("search"), arguments.getObject("sort"), false, false, page, pageSize))
			list.add(record.data);
		return new DataMap("list", list);
	}

	protected String getRequired(DataMap arguments, String name) throws RedbackException {
		String value = arguments.getString(name);
		if(value == null)
			throw new RedbackInvalidRequestException("The '" + name + "' argument is required");
		return value;
	}

	protected DataMap tool(String name, String description, DataMap properties, String... required) {
		DataList requiredList = new DataList();
		for(String r: required)
			requiredList.add(r);
		DataMap schema = new DataMap("type", "object", "properties", properties, "required", requiredList);
		return new DataMap("name", name, "description", description, "inputSchema", schema, "annotations", new DataMap("readOnlyHint", true));
	}

	protected DataMap property(String type, String description) {
		return new DataMap("type", type, "description", description);
	}
}

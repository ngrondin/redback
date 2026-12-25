package io.redback.services;

import java.util.Arrays;
import java.util.List;

import io.firebus.Firebus;
import io.firebus.Payload;
import io.firebus.data.DataException;
import io.firebus.data.DataList;
import io.firebus.data.DataMap;
import io.firebus.information.ServiceInformation;
import io.redback.exceptions.RedbackException;
import io.redback.exceptions.RedbackInvalidRequestException;
import io.redback.security.Session;
import io.redback.services.common.AuthenticatedServiceProvider;
import io.redback.utils.StringUtils;

/**
 * Model Context Protocol endpoint (JSON-RPC over HTTP post). This class only speaks the protocol, the tools come from the implementation.
 *
 * Methods:
 * - initialize: agrees the protocol version and says what the server offers
 * - ping
 * - tools/list
 * - tools/call: params name and arguments. A failing tool answers with isError and the message, as the protocol asks.
 *
 * No state is kept between requests, each one is authenticated on its own.
 */
public abstract class McpServer extends AuthenticatedServiceProvider {
	protected static final List<String> PROTOCOL_VERSIONS = Arrays.asList("2025-11-25", "2025-06-18");
	protected static final int INVALID_REQUEST = -32600;
	protected static final int METHOD_NOT_FOUND = -32601;
	protected static final int INVALID_PARAMS = -32602;

	public McpServer(String n, DataMap c, Firebus f) {
		super(n, c, f);
	}

	public ServiceInformation getServiceInformation() {
		return null;
	}

	public Payload redbackAuthenticatedService(Session session, Payload payload) throws RedbackException {
		try {
			DataMap request = payload.getDataMap();
			String method = request.getString("method");
			if(method == null)
				return respond(405, null); // An HTTP get asks for a server event stream, which is not offered
			if(!request.containsKey("id"))
				return respond(202, null); // Notifications get no answer
			DataMap response = new DataMap("jsonrpc", "2.0", "id", request.get("id"));
			String version = getProtocolVersionHeader(payload);
			if(version != null && !method.equals("initialize") && !PROTOCOL_VERSIONS.contains(version)) {
				response.put("error", error(INVALID_REQUEST, "Unsupported protocol version " + version + ", supported: " + String.join(", ", PROTOCOL_VERSIONS)));
				return respond(400, response);
			}
			DataMap params = request.getObject("params") != null ? request.getObject("params") : new DataMap();
			if(method.equals("initialize")) {
				response.put("result", initialize(params));
			} else if(method.equals("ping")) {
				response.put("result", new DataMap());
			} else if(method.equals("tools/list")) {
				response.put("result", new DataMap("tools", listTools()));
			} else if(method.equals("tools/call")) {
				if(hasTool(params.getString("name")))
					response.put("result", callTool(session, params));
				else
					response.put("error", error(INVALID_PARAMS, "Unknown tool: " + params.getString("name")));
			} else {
				response.put("error", error(METHOD_NOT_FOUND, "Method not found: " + method));
			}
			return respond(200, response);
		} catch(DataException e) {
			throw new RedbackInvalidRequestException("Error in mcp server", e);
		}
	}

	public Payload redbackUnauthenticatedService(Session session, Payload payload) throws RedbackException {
		throw new RedbackException("All requests need to be authenticated");
	}

	protected DataMap initialize(DataMap params) {
		String requested = params.getString("protocolVersion");
		DataMap result = new DataMap();
		result.put("protocolVersion", PROTOCOL_VERSIONS.contains(requested) ? requested : PROTOCOL_VERSIONS.get(0));
		result.put("capabilities", new DataMap("tools", new DataMap()));
		result.put("serverInfo", new DataMap("name", serviceName, "version", "1.0"));
		return result;
	}

	protected DataMap callTool(Session session, DataMap params) {
		String text = null;
		boolean isError = false;
		try {
			DataMap arguments = params.getObject("arguments") != null ? params.getObject("arguments") : new DataMap();
			text = callTool(session, params.getString("name"), arguments).toString();
		} catch(RedbackException e) {
			text = StringUtils.rollUpExceptions(e);
			isError = true;
		}
		DataList content = new DataList();
		content.add(new DataMap("type", "text", "text", text));
		return new DataMap("content", content, "isError", isError);
	}

	protected boolean hasTool(String name) {
		DataList tools = listTools();
		for(int i = 0; i < tools.size(); i++)
			if(tools.getObject(i).getString("name").equals(name))
				return true;
		return false;
	}

	/** The gateway passes the header on with the letter case the client used. */
	protected String getProtocolVersionHeader(Payload payload) {
		for(String key: payload.metadata.keySet())
			if(key.equalsIgnoreCase("mcp-protocol-version"))
				return payload.metadata.get(key);
		return null;
	}

	protected DataMap error(int code, String message) {
		return new DataMap("code", code, "message", message);
	}

	protected Payload respond(int httpCode, DataMap body) {
		Payload response = body != null ? new Payload(body) : new Payload("");
		response.metadata.put("mime", "application/json");
		response.metadata.put("httpcode", String.valueOf(httpCode));
		return response;
	}

	protected abstract DataList listTools();

	protected abstract DataMap callTool(Session session, String name, DataMap arguments) throws RedbackException;
}

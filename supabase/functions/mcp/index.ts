// Momo OS MCP connector: a stateless MCP server over Streamable HTTP, added to
// Claude as a custom connector.
//
// URL: https://<project>.supabase.co/functions/v1/mcp/<MCP_SECRET>
// Claude custom connectors can't send custom headers, so the secret rides in
// the path. `Authorization: Bearer <MCP_SECRET>` also works, for curl and tests.
//
// Only what Momo OS needs is implemented: initialize, ping, tools/list and
// tools/call, answered as plain JSON (no SSE stream, no sessions).

import { bearer, secretMatches } from "../_shared/auth.ts";
import { toolsByName, tools } from "./tools.ts";

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const DEFAULT_VERSION = "2025-06-18";

const INSTRUCTIONS =
  "Momo OS is the user's memory and commitments. Start every session with get_context. " +
  "Call search_memory whenever a topic may have history. Match existing records before creating new ones. " +
  "End a check-in with save_brief and get_receipt.";

type JsonRpcId = string | number | null;
interface JsonRpcMessage {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

async function callTool(params: Record<string, unknown> | undefined) {
  const name = params?.name as string | undefined;
  const tool = name ? toolsByName.get(name) : undefined;
  if (!tool) return null;
  try {
    const result = await tool.handler((params?.arguments as Record<string, unknown>) ?? {});
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      structuredContent: result,
    };
  } catch (err) {
    // Tool errors go back to Claude as results so it can correct itself.
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${name}]`, message);
    return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
  }
}

async function handle(msg: JsonRpcMessage): Promise<unknown | null> {
  const id = msg.id ?? null;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(id, -32600, "Invalid request");
  }
  // Notifications (no id) get no response.
  const isNotification = msg.id === undefined;

  switch (msg.method) {
    case "initialize": {
      const requested = msg.params?.protocolVersion as string | undefined;
      return rpcResult(id, {
        protocolVersion: requested && SUPPORTED_VERSIONS.includes(requested) ? requested : DEFAULT_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "momo-os", title: "Momo OS", version: "0.1.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, {
        tools: tools.map(({ name, description, inputSchema, annotations }) => ({
          name,
          description,
          inputSchema,
          ...(annotations ? { annotations } : {}),
        })),
      });
    case "tools/call": {
      const result = await callTool(msg.params);
      return result ? rpcResult(id, result) : rpcError(id, -32602, `Unknown tool: ${msg.params?.name}`);
    }
    default:
      if (isNotification) return null;
      return rpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}

Deno.serve(async (req) => {
  // Path is /mcp or /mcp/<secret>.
  const segments = new URL(req.url).pathname.split("/").filter(Boolean);
  const pathSecret = segments[segments.indexOf("mcp") + 1];
  const expected = Deno.env.get("MCP_SECRET");
  if (!secretMatches(pathSecret ?? bearer(req), expected)) {
    return json({ error: "Not found" }, 404);
  }

  if (req.method !== "POST") {
    // No server-initiated stream: this server only answers requests.
    return new Response(null, { status: 405, headers: { allow: "POST" } });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(rpcError(null, -32700, "Parse error"), 400);
  }

  if (Array.isArray(body)) {
    const responses = (await Promise.all(body.map((m) => handle(m as JsonRpcMessage)))).filter((r) => r !== null);
    return responses.length ? json(responses) : new Response(null, { status: 202 });
  }

  const response = await handle(body as JsonRpcMessage);
  return response === null ? new Response(null, { status: 202 }) : json(response);
});

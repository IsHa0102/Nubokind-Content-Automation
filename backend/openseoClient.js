// ============================================================
// OPENSEO CLIENT
// Minimal MCP (streamable HTTP, JSON-RPC 2.0) client for app.openseo.so.
// Auth: personal API key (oseo_…) from OPENSEO_API_KEY.
// ============================================================

const MCP_URL = "https://app.openseo.so/mcp";

let sessionId = null;
let nextId = 1;

async function rpc(method, params, { notification = false } = {}) {
  const apiKey = process.env.OPENSEO_API_KEY;
  if (!apiKey) throw new Error("OPENSEO_API_KEY not configured");

  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    Authorization: `Bearer ${apiKey}`
  };
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;

  const body = { jsonrpc: "2.0", method, params };
  if (!notification) body.id = nextId++;

  const res = await fetch(MCP_URL, { method: "POST", headers, body: JSON.stringify(body) });
  const sid = res.headers.get("mcp-session-id");
  if (sid) sessionId = sid;

  if (notification) return null;
  const text = await res.text();
  if (!res.ok) throw new Error(`OpenSEO ${method} failed (${res.status}): ${text.slice(0, 300)}`);

  // Response is either plain JSON or an SSE stream of "data: {...}" lines
  const payload = (res.headers.get("content-type") || "").includes("text/event-stream")
    ? text.split("\n").filter(l => l.startsWith("data:")).map(l => JSON.parse(l.slice(5))).find(m => m.id === body.id)
    : JSON.parse(text);

  if (!payload) throw new Error(`OpenSEO ${method}: empty response`);
  if (payload.error) throw new Error(`OpenSEO ${method}: ${payload.error.message}`);
  return payload.result;
}

async function ensureSession() {
  if (sessionId) return;
  await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "nubokind-content-automation", version: "1.0.0" }
  });
  await rpc("notifications/initialized", {}, { notification: true });
}

// Calls an OpenSEO tool and returns its structured result (or parsed text content).
export async function callTool(name, args = {}) {
  await ensureSession();
  let result;
  try {
    result = await rpc("tools/call", { name, arguments: args });
  } catch (err) {
    // Session may have expired — retry once with a fresh session
    sessionId = null;
    await ensureSession();
    result = await rpc("tools/call", { name, arguments: args });
  }
  if (result.isError) {
    throw new Error(`OpenSEO ${name}: ${result.content?.map(c => c.text).join(" ") || "tool error"}`);
  }
  if (result.structuredContent) return result.structuredContent;
  const text = result.content?.filter(c => c.type === "text").map(c => c.text).join("\n") || "";
  try { return JSON.parse(text); } catch { return text; }
}

export async function listTools() {
  await ensureSession();
  return (await rpc("tools/list", {})).tools;
}

// MCP runtime on the current SDK: protocol negotiation with servers that speak
// 2026-07-28 and with 2025-only servers, Streamable HTTP (and no SSE), the
// config shape, and mid-call input requests. Everything is local: stdio child
// processes and HTTP servers on 127.0.0.1.

import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Server, createMcpHandler } from "@modelcontextprotocol/server";
import {
  MCP_INPUT_REQUIRED_MESSAGE,
  createMcpRuntime,
  createMcpToolDefinitions,
  normalizeMcpConfig,
  type McpConfig,
  type McpServerConfig
} from "../src/index.js";

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const stdio = (name: string): McpServerConfig => ({ command: process.execPath, args: [fixture(name)] });
const config = (servers: Record<string, McpServerConfig>): McpConfig => ({ enabled: true, servers });

async function withRuntime<T>(servers: Record<string, McpServerConfig>, run: (runtime: ReturnType<typeof createMcpRuntime>) => Promise<T>): Promise<T> {
  const runtime = createMcpRuntime({ enabled: true, config: config(servers) });
  try {
    return await run(runtime);
  } finally {
    await runtime.dispose();
  }
}

// ---------------------------------------------------------------------------
// HTTP test servers
// ---------------------------------------------------------------------------

type Seen = { method: string; headers: IncomingMessage["headers"]; body: string };

async function listen(handler: (req: IncomingMessage, res: ServerResponse, body: string) => void | Promise<void>) {
  const seen: Seen[] = [];
  const server: HttpServer = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      seen.push({ method: req.method ?? "", headers: req.headers, body });
      Promise.resolve(handler(req, res, body)).catch((error) => {
        res.statusCode = 500;
        res.end(String(error));
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    seen,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      })
  };
}

/** A server on the current SDK that serves only the 2026-07-28 revision. */
async function modernHttpServer() {
  const handler = createMcpHandler(
    () => {
      const server = new Server({ name: "modern-http", version: "1.0.0" }, { capabilities: { tools: {} } });
      server.setRequestHandler("tools/list", async () => ({
        tools: [{ name: "echo", inputSchema: { type: "object", properties: { text: { type: "string" } } } }]
      }));
      server.setRequestHandler("tools/call", async (request) => ({
        content: [{ type: "text", text: `echo ${String(request.params.arguments?.text ?? "")}` }]
      }));
      return server;
    },
    { legacy: "reject" }
  );
  return listen(async (req, res, body) => {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === "string") headers.set(key, value);
    }
    const request = new Request(`http://127.0.0.1${req.url}`, {
      method: req.method,
      headers,
      ...(req.method === "POST" ? { body } : {})
    });
    const response = await handler.fetch(request);
    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
}

/** A hand-written Streamable HTTP server that only speaks 2025 (like third-party servers built before 2026-07-28). */
async function http2025Server() {
  return listen((req, res, body) => {
    if (req.method === "DELETE") {
      res.statusCode = 200;
      return void res.end();
    }
    if (req.method !== "POST") {
      res.statusCode = 405;
      return void res.end();
    }
    const message = JSON.parse(body);
    if (message.id === undefined) {
      res.statusCode = 202;
      return void res.end();
    }
    const json = (status: number, payload: unknown, extraHeaders: Record<string, string> = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...extraHeaders });
      res.end(JSON.stringify(payload));
    };
    if (message.method === "initialize") {
      return json(
        200,
        { jsonrpc: "2.0", id: message.id, result: { protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: { name: "old-http", version: "1" } } },
        { "mcp-session-id": "session-1" }
      );
    }
    if (req.headers["mcp-session-id"] !== "session-1") {
      return json(400, { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Bad Request: Server not initialized" } });
    }
    if (message.method === "tools/list") {
      return json(200, { jsonrpc: "2.0", id: message.id, result: { tools: [{ name: "legacy_echo", inputSchema: { type: "object" } }] } });
    }
    if (message.method === "tools/call") {
      return json(200, { jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: "old http" }] } });
    }
    return json(200, { jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } });
  });
}

/** An HTTP+SSE-only server: GET opens an event stream, POST to the endpoint is not allowed. */
async function sseOnlyServer() {
  return listen((req, res) => {
    if (req.method === "GET") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write("event: endpoint\ndata: /messages\n\n");
      return;
    }
    res.statusCode = 405;
    res.end();
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test("stdio, current server: negotiates 2026-07-28, lists and calls tools", async () => {
  await withRuntime({ notes: stdio("annotatedMcpServer.mjs") }, async (runtime) => {
    const catalog = await runtime.getCatalog();
    assert.deepEqual(catalog.diagnostics.filter((d) => d.level === "error"), []);
    assert.deepEqual(catalog.servers.notes, { serverName: "notes", transport: "stdio", protocolVersion: "2026-07-28", toolCount: 5 });
    assert.equal(catalog.tools[0]!.inputSchema.type, "object");
    const result = await runtime.callTool("notes", "plain", {});
    assert.deepEqual(result.content, [{ type: "text", text: "ran plain" }]);
  });
});

test("stdio, 2025-only server: falls back to the 2025 handshake and reads every page", async () => {
  await withRuntime({ old: stdio("mcp2025StdioServer.mjs") }, async (runtime) => {
    const catalog = await runtime.getCatalog();
    assert.deepEqual(catalog.diagnostics.filter((d) => d.level === "error"), []);
    assert.equal(catalog.servers.old!.protocolVersion, "2025-11-25");
    assert.deepEqual(catalog.tools.map((t) => t.toolName), ["first", "second"]);
    const result = await runtime.callTool("old", "second", {});
    assert.deepEqual(result.content, [{ type: "text", text: "old second" }]);
  });
});

test("a server that asks for more input mid-call gives the model a clear error result", async () => {
  await withRuntime({ notes: stdio("annotatedMcpServer.mjs") }, async (runtime) => {
    const result = await runtime.callTool("notes", "ask", {});
    assert.equal(result.isError, true);
    assert.deepEqual(result.content, [{ type: "text", text: MCP_INPUT_REQUIRED_MESSAGE }]);

    const definitions = await createMcpToolDefinitions(runtime);
    const ask = definitions.find((d) => d.tool.name === "mcp__notes__ask")!;
    const toolResult = await ask.tool.execute("c1", {});
    assert.equal(toolResult.details.status, "error");
  });
});

test("Streamable HTTP, current server: negotiates 2026-07-28 and sends the configured headers", async () => {
  const http = await modernHttpServer();
  try {
    await withRuntime({ remote: { url: http.url, headers: { authorization: "Bearer test-token" } } }, async (runtime) => {
      const catalog = await runtime.getCatalog();
      assert.deepEqual(catalog.diagnostics.filter((d) => d.level === "error"), []);
      assert.deepEqual(catalog.servers.remote, { serverName: "remote", transport: "streamable-http", protocolVersion: "2026-07-28", toolCount: 1 });
      const result = await runtime.callTool("remote", "echo", { text: "hi" });
      assert.deepEqual(result.content, [{ type: "text", text: "echo hi" }]);
    });
    assert.ok(http.seen.length > 0);
    assert.ok(http.seen.every((r) => r.headers.authorization === "Bearer test-token"), "headers on every request");
    assert.ok(http.seen.some((r) => r.body.includes("server/discover")), "the client probed server/discover");
  } finally {
    await http.close();
  }
});

test("Streamable HTTP, 2025-only server: falls back to initialize and keeps working", async () => {
  const http = await http2025Server();
  try {
    await withRuntime({ old: { url: http.url } }, async (runtime) => {
      const catalog = await runtime.getCatalog();
      assert.deepEqual(catalog.diagnostics.filter((d) => d.level === "error"), []);
      assert.equal(catalog.servers.old!.protocolVersion, "2025-11-25");
      const result = await runtime.callTool("old", "legacy_echo", {});
      assert.deepEqual(result.content, [{ type: "text", text: "old http" }]);
    });
    assert.ok(http.seen.some((r) => r.body.includes("\"initialize\"")));
  } finally {
    await http.close();
  }
});

test("an HTTP+SSE-only server is not supported: a connect error, other servers still load", async () => {
  const sse = await sseOnlyServer();
  try {
    await withRuntime({ legacySse: { url: sse.url }, notes: stdio("annotatedMcpServer.mjs") }, async (runtime) => {
      const catalog = await runtime.getCatalog();
      const errors = catalog.diagnostics.filter((d) => d.level === "error");
      assert.equal(errors.length, 1);
      assert.equal(errors[0]!.serverName, "legacySse");
      assert.match(errors[0]!.message, /^Failed to connect MCP streamable-http server/);
      assert.equal(catalog.servers.legacySse, undefined);
      assert.equal(catalog.servers.notes!.toolCount, 5);
    });
  } finally {
    await sse.close();
  }
});

test("config: the server shape picks the transport; removed keys are errors that name the replacement", () => {
  const { config: normalized, diagnostics } = normalizeMcpConfig({
    enabled: true,
    servers: {
      local: { command: "node", args: ["server.js"], cwd: "/srv" },
      remote: { url: "https://example.com/mcp", headers: { authorization: "Bearer x" } },
      oldTransport: { url: "https://example.com/mcp", transport: "sse" },
      oldStdio: { command: "node", transport: "stdio" },
      oldCwd: { command: "node", workingDirectory: "/srv" }
    }
  });
  assert.deepEqual(normalized.servers, {
    local: { command: "node", args: ["server.js"], cwd: "/srv" },
    remote: { url: "https://example.com/mcp", headers: { authorization: "Bearer x" } }
  });
  assert.deepEqual(
    diagnostics.map((d) => [d.level, d.serverName]),
    [
      ["error", "oldTransport"],
      ["error", "oldStdio"],
      ["error", "oldCwd"]
    ]
  );
  assert.match(diagnostics[0]!.message, /`transport` is no longer a config field.*Streamable HTTP.*HTTP\+SSE is not supported/);
  assert.match(diagnostics[2]!.message, /use `cwd`/);
});

test("dispose closes servers; the runtime cannot be used afterwards", async () => {
  const runtime = createMcpRuntime({ enabled: true, config: config({ notes: stdio("annotatedMcpServer.mjs") }) });
  await runtime.getCatalog();
  await runtime.dispose();
  await runtime.dispose();
  await assert.rejects(runtime.getCatalog(), /disposed/);
});

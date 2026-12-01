// Minimal stdio MCP server (current SDK) whose tools declare annotations
// (used by toolApproval / mcpRuntime tests). Served with `serveStdio`, it
// speaks the 2026-07-28 revision and still answers 2025-era clients.
// The tool "ask" needs input from the user mid-call (a confirmation).
import { Server, inputRequired } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";

const schema = { type: "object", properties: {} };

function createServer() {
  const server = new Server({ name: "annotated", version: "1.0.0" }, { capabilities: { tools: {} } });

  server.setRequestHandler("tools/list", async () => ({
    tools: [
      { name: "lookup", inputSchema: schema, annotations: { readOnlyHint: true, openWorldHint: false } },
      { name: "wipe", inputSchema: schema, annotations: { destructiveHint: true, idempotentHint: true } },
      { name: "plain", inputSchema: schema },
      { name: "odd", inputSchema: schema, annotations: { title: "Odd" } },
      { name: "ask", inputSchema: schema }
    ]
  }));
  server.setRequestHandler("tools/call", async (request) => {
    if (request.params.name === "ask") {
      return inputRequired({
        inputRequests: {
          confirm: inputRequired.elicit({
            message: "Are you sure?",
            requestedSchema: { type: "object", properties: { confirm: { type: "boolean" } }, required: ["confirm"] }
          })
        }
      });
    }
    return { content: [{ type: "text", text: `ran ${request.params.name}` }] };
  });
  return server;
}

// One instance per connection; the opening exchange picks the protocol era.
serveStdio(createServer);

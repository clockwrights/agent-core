// A hand-written stdio MCP server that only speaks the 2025 revision, the way
// third-party servers built before 2026-07-28 do: it answers `initialize`,
// `tools/list` (two pages) and `tools/call`, and replies "method not found"
// to anything else, including `server/discover`.
import { createInterface } from "node:readline";

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const schema = { type: "object", properties: {} };
const pages = {
  "": { tools: [{ name: "first", description: "Page one.", inputSchema: schema }], nextCursor: "page-2" },
  "page-2": { tools: [{ name: "second", description: "Page two.", inputSchema: schema }] }
};

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.id === undefined) return; // notifications
  const reply = (result) => send({ jsonrpc: "2.0", id: message.id, result });
  switch (message.method) {
    case "initialize":
      return reply({
        protocolVersion: "2025-11-25",
        capabilities: { tools: {} },
        serverInfo: { name: "old-server", version: "1.0.0" }
      });
    case "tools/list":
      return reply(pages[message.params?.cursor ?? ""] ?? { tools: [] });
    case "tools/call":
      return reply({ content: [{ type: "text", text: `old ${message.params.name}` }] });
    case "ping":
      return reply({});
    default:
      return send({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: `Method not found: ${message.method}` } });
  }
});

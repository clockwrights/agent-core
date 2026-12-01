import {
  Client,
  ProtocolError,
  ProtocolErrorCode,
  SdkError,
  SdkErrorCode,
  StreamableHTTPClientTransport,
  type Transport
} from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { McpConfig, McpDiagnostic, McpHttpServerConfig, McpServerConfig, McpStdioServerConfig, McpTransport } from "./mcpConfig.js";
import type { ToolAnnotations } from "../toolRegistry.js";

export interface McpRuntimeOptions {
  enabled: boolean;
  config: McpConfig;
  clientName?: string;
  clientVersion?: string;
}

/** JSON Schema of a tool's input, as the server declares it (always an object schema). */
export interface McpToolInputSchema {
  type: "object";
  properties?: Record<string, unknown>;
  required?: string[];
  [key: string]: unknown;
}

/** One content block of a tool result (text, image, audio, resource, …), as the server sent it. */
export type McpContentBlock = { type: string; [key: string]: unknown };

/** Result of an MCP tool call. */
export interface McpCallToolResult {
  content: McpContentBlock[];
  /** Machine-readable output, when the tool declares an output schema. */
  structuredContent?: unknown;
  /** True when the tool ran and reported a failure. */
  isError?: boolean;
  [key: string]: unknown;
}

export interface McpServerCatalogEntry {
  serverName: string;
  transport: McpTransport;
  /** Protocol revision negotiated with the server, e.g. "2026-07-28" or "2025-11-25". */
  protocolVersion?: string;
  toolCount: number;
}

export interface McpToolCatalogEntry {
  serverName: string;
  toolName: string;
  title?: string;
  description?: string;
  inputSchema: McpToolInputSchema;
  /** The tool's explicit boolean annotation hints, when it declares any. */
  annotations?: ToolAnnotations;
}

export interface McpToolCatalog {
  generatedAt: string;
  servers: Record<string, McpServerCatalogEntry>;
  tools: McpToolCatalogEntry[];
  diagnostics: McpDiagnostic[];
}

export interface McpRuntime {
  getCatalog(): Promise<McpToolCatalog>;
  callTool(serverName: string, toolName: string, input: unknown): Promise<McpCallToolResult>;
  dispose(): Promise<void>;
}

type ConnectedMcpServer = {
  client: Client;
  transport: Transport;
  transportType: McpTransport;
};

const defaultConnectionTimeoutMs = 30_000;
const defaultListToolsTimeoutMs = 30_000;
const defaultCallToolTimeoutMs = 60_000;

/**
 * Tool result given to the model when a server needs input from the user in
 * the middle of a call (a confirmation, a missing value, a sign-in), which
 * this client cannot provide yet.
 */
export const MCP_INPUT_REQUIRED_MESSAGE =
  "The MCP server needs more input for this tool call (for example a confirmation), which this client cannot provide yet.";

export function createMcpRuntime(options: McpRuntimeOptions): McpRuntime {
  const diagnostics: McpDiagnostic[] = [];
  const sessions = new Map<string, ConnectedMcpServer>();
  let catalog: McpToolCatalog | undefined;
  let catalogInFlight: Promise<McpToolCatalog> | undefined;
  let disposed = false;

  const failIfDisposed = () => {
    if (disposed) throw new Error("MCP runtime has been disposed.");
  };

  const getCatalog = async (): Promise<McpToolCatalog> => {
    failIfDisposed();
    if (catalog) return catalog;
    if (catalogInFlight) return catalogInFlight;

    catalogInFlight = buildCatalog({
      options,
      sessions,
      diagnostics,
      failIfDisposed
    });

    try {
      catalog = await catalogInFlight;
      return catalog;
    } finally {
      catalogInFlight = undefined;
    }
  };

  return {
    getCatalog,
    async callTool(serverName, toolName, input) {
      failIfDisposed();
      await getCatalog();
      const session = sessions.get(serverName);
      if (!session) throw new Error(`MCP server is not connected: ${serverName}`);
      try {
        const result = await timeoutPromise(
          session.client.callTool(
            { name: toolName, arguments: isRecord(input) ? input : {} },
            { timeout: defaultCallToolTimeoutMs }
          ),
          defaultCallToolTimeoutMs,
          `MCP tool call timed out for ${serverName}/${toolName}`
        );
        return result as McpCallToolResult;
      } catch (error) {
        // A server that needs input mid-call: it either answers
        // `input_required` (multi round trip) or, following the spec, refuses
        // because this client declares no elicitation capability. Tell the
        // model plainly instead of surfacing a protocol error.
        if (isInputRequiredError(error)) {
          return { content: [{ type: "text", text: MCP_INPUT_REQUIRED_MESSAGE }], isError: true };
        }
        throw error;
      }
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      catalog = undefined;
      catalogInFlight = undefined;
      const connected = Array.from(sessions.values());
      sessions.clear();
      await Promise.allSettled(connected.map(disposeConnectedServer));
    }
  };
}

async function buildCatalog(input: {
  options: McpRuntimeOptions;
  sessions: Map<string, ConnectedMcpServer>;
  diagnostics: McpDiagnostic[];
  failIfDisposed: () => void;
}): Promise<McpToolCatalog> {
  const { options, sessions, diagnostics, failIfDisposed } = input;
  const servers: Record<string, McpServerCatalogEntry> = {};
  const tools: McpToolCatalogEntry[] = [];

  if (!options.enabled || !options.config.enabled) {
    diagnostics.push({
      level: "info",
      message: "MCP runtime is disabled."
    });
    return createCatalog(servers, tools, diagnostics);
  }

  for (const [serverName, server] of Object.entries(options.config.servers)) {
    failIfDisposed();

    const connected = await connectServer(serverName, server, options, diagnostics);
    if (!connected) continue;
    sessions.set(serverName, connected);

    try {
      const timeoutMs = server.connectionTimeoutMs ?? defaultListToolsTimeoutMs;
      const listed = await timeoutPromise(
        connected.client.listTools(undefined, { timeout: timeoutMs }),
        timeoutMs,
        `MCP tools/list timed out after ${timeoutMs}ms`
      );
      const protocolVersion = connected.client.getNegotiatedProtocolVersion();
      servers[serverName] = {
        serverName,
        transport: connected.transportType,
        ...(protocolVersion ? { protocolVersion } : {}),
        toolCount: listed.tools.length
      };
      for (const tool of listed.tools) {
        tools.push({
          serverName,
          toolName: tool.name,
          title: tool.title,
          description: tool.description,
          inputSchema: tool.inputSchema as McpToolInputSchema,
          ...annotationHints(tool.annotations)
        });
      }
    } catch (error) {
      diagnostics.push({
        level: "error",
        serverName,
        message: `Failed to list MCP tools: ${safeErrorMessage(error)}`
      });
      sessions.delete(serverName);
      await disposeConnectedServer(connected);
    }
  }

  return createCatalog(servers, tools, diagnostics);
}

/**
 * A client that negotiates the protocol revision: the current one with
 * servers that support it, the 2025 handshake with servers that do not.
 * Multi-round-trip input requests are not fulfilled (see callTool).
 */
function createClient(options: McpRuntimeOptions): Client {
  return new Client(
    {
      name: options.clientName ?? "agent-loop-core-mcp-runtime",
      version: options.clientVersion ?? "0.2.0"
    },
    {
      versionNegotiation: { mode: "auto" },
      inputRequired: { autoFulfill: false }
    }
  );
}

async function connectServer(
  serverName: string,
  server: McpServerConfig,
  options: McpRuntimeOptions,
  diagnostics: McpDiagnostic[]
): Promise<ConnectedMcpServer | undefined> {
  const transportType: McpTransport = isStdioServerConfig(server) ? "stdio" : "streamable-http";
  const client = createClient(options);
  const transport = isStdioServerConfig(server) ? createStdioTransport(server) : createHttpTransport(server);
  const timeoutMs = server.connectionTimeoutMs ?? defaultConnectionTimeoutMs;

  try {
    await timeoutPromise(
      client.connect(transport, { timeout: timeoutMs }),
      timeoutMs,
      `MCP ${transportType} server connection timed out after ${timeoutMs}ms`
    );
    return { client, transport, transportType };
  } catch (error) {
    diagnostics.push({
      level: "error",
      serverName,
      message: `Failed to connect MCP ${transportType} server: ${safeErrorMessage(error)}`
    });
    await disposeConnectedServer({ client, transport, transportType });
    return undefined;
  }
}

function createStdioTransport(server: McpStdioServerConfig): Transport {
  return new StdioClientTransport({
    command: server.command,
    args: server.args,
    env: server.env,
    cwd: server.cwd,
    stderr: "pipe"
  });
}

function createHttpTransport(server: McpHttpServerConfig): Transport {
  return new StreamableHTTPClientTransport(new URL(server.url), {
    ...(server.headers ? { requestInit: { headers: server.headers } } : {})
  });
}

async function disposeConnectedServer(server: ConnectedMcpServer): Promise<void> {
  // A 2025-era HTTP connection has a session to end; on the current revision
  // there is none and the call resolves without doing anything.
  if (server.transport instanceof StreamableHTTPClientTransport && server.client.getProtocolEra() === "legacy") {
    await server.transport.terminateSession().catch(() => {});
  }
  await server.client.close().catch(() => {});
  await server.transport.close().catch(() => {});
}

function createCatalog(
  servers: Record<string, McpServerCatalogEntry>,
  tools: McpToolCatalogEntry[],
  diagnostics: McpDiagnostic[]
): McpToolCatalog {
  return {
    generatedAt: new Date().toISOString(),
    servers,
    tools,
    diagnostics: [...diagnostics]
  };
}

const ANNOTATION_HINTS = ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"] as const;

/** Copies only boolean hint values; anything else a server sends is dropped. */
function annotationHints(annotations: unknown): { annotations?: ToolAnnotations } {
  if (!annotations || typeof annotations !== "object") return {};
  const hints: ToolAnnotations = {};
  for (const key of ANNOTATION_HINTS) {
    const value = (annotations as Record<string, unknown>)[key];
    if (typeof value === "boolean") hints[key] = value;
  }
  return Object.keys(hints).length ? { annotations: hints } : {};
}

function isStdioServerConfig(server: McpServerConfig): server is McpStdioServerConfig {
  return "command" in server;
}

function isInputRequiredError(error: unknown): boolean {
  if (error instanceof ProtocolError) return error.code === ProtocolErrorCode.MissingRequiredClientCapability;
  if (!(error instanceof SdkError)) return false;
  if (error.code === SdkErrorCode.InputRequiredRoundsExceeded) return true;
  const data = error.data as { resultType?: unknown } | undefined;
  return error.code === SdkErrorCode.UnsupportedResultType && data?.resultType === "input_required";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function timeoutPromise<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function safeErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

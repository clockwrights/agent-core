# Changelog

## Unreleased

### Breaking changes

- **Node.js 22 or later** (`engines`, previously 20). Node.js 20 reached end of life in April 2026.

## 0.2.0 — 2026-12-01

### Breaking changes

- **New package name:** `@clockwrights/agent-loop-core` (previously `@maya-ai/agent-loop-core`, which is no longer on npm). Update your dependencies and imports.
- **MCP client on `@modelcontextprotocol/client` v2.** The v1 SDK is no longer a dependency. Requires Node.js 20 or later (`engines`).
- **MCP config:** a server's shape decides its transport. `command` starts a stdio server and `url` connects over Streamable HTTP. The `transport` field and HTTP+SSE are removed, and so is `workingDirectory` (use `cwd`). A config that still sets either key gets an error diagnostic naming the replacement, and that server is skipped.
- **MCP API:** `createStdioMcpRuntime` / `StdioMcpRuntime` are removed; use `createMcpRuntime` / `McpRuntime`. `McpHttpTransport` is removed. `callTool()` returns agent-core's `McpCallToolResult`, and catalog input schemas are `McpToolInputSchema`, instead of SDK types.
- **Turn cap:** the reference adapter `createRuntimeToolLlmAdapter` caps runs at 50 model calls unless configured otherwise (`DEFAULT_ADAPTER_MAX_TURNS`).
- Requires `@clockwrights/tool-agent-runtime` ^0.2.0.

### Added

- **Wider adapter contract:** `ToolAgentInput` / `ToolAgentOutput` carry run limits, events, model selection, reasoning, `messages` / `resumeFrom` / `state`, approval hooks and interruptions, compaction counts and structured `output`. `metadata().supports` says which ones an adapter honours.
- **Reference adapter** `createRuntimeToolLlmAdapter` over tool-agent-runtime, forwarding all of the above.
- **MCP:** protocol negotiation on every connect (2026-07-28 with servers that support it, the 2025 handshake otherwise; reported as `protocolVersion`), and a clear error result (`MCP_INPUT_REQUIRED_MESSAGE`) when a server needs user input mid-call. Tool annotations and deferred tools are supported.
- **Context tools:** `limitToolResult` / `read_tool_output` to cap and page large results, `createToolResultClearing` to stub stale tool results, and `createToolSearch` (BM25 / regex) for deferred tools.
- **Tool approval policy:** `createToolApprovalPolicy` from tool risk, MCP hints and skill pre-approvals (`skillAllowedTools`).
- **Memory:** agent-written wiki pages with provenance (`wiki_write_page`, `wiki_edit_page`), untrusted-origin tracking and labelling, a budgeted always-loaded tier (`collectPinnedMemory`, `loadPinnedMemory`, `pinnedMemoryMessages`, `pinnedMemoryPrompt`).
- **Skills:** Agent Skills validation, optional frontmatter fields, and an opt-in `read_skill_file` tool scoped to the skill's folder.
- `executionModeFromRisk` when resolving tools.

### Changed

- Wiki index summaries skip leading frontmatter.

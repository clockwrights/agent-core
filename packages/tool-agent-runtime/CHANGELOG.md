# Changelog

## Unreleased

### Breaking changes

- **Node.js 22 or later** is now declared in `engines`.

## 0.2.0 — 2026-12-01

### Breaking changes

- **New package name:** `@clockwrights/tool-agent-runtime` (previously `@maya-ai/tool-agent-runtime`, which is no longer on npm). Update your dependencies and imports.
- Depends on `@earendil-works/pi-ai` 0.74 instead of the deprecated `@mariozechner/pi-ai`. The API and TypeBox schemas are the same; build your models with `@earendil-works/pi-ai`.
- `AgentEndReason` has new values: `interrupted` and `output_missing`. Code that switches over every reason must handle them, and should treat unknown values as "ended".

### Added

- **Run limits:** `maxTurns`, `maxToolCalls`, a token / cost `budget`, per-tool and run-level tool timeouts (`ToolTimeoutError`), and bounded parallelism (`maxParallelTools`, `toolBatchStrategy: "sequential-barriers"`). `agent_end` reports the end reason, summed usage and the error message; `turn_end` reports per-turn usage.
- **Step control:** `stopWhen` conditions (`stepCountIs`, `hasToolCall`), `prepareStep` to swap the model, system prompt, reasoning, active tools or messages for one step, and `composePrepareSteps`.
- **Conversations and resume:** `messages` (a prior conversation) and `resumeFrom` (a saved `RunState`) as inputs, a versioned JSON-serializable `RunState` on `agent_end`, `runAgent()` returning `{ state, reason, usage, messages, text, … }`, an `onCheckpoint` hook, and `serializeRunState` / `parseRunState`.
- **Tool approval hooks:** `beforeToolCall` (allow / deny / ask) pauses a run with reason `interrupted` and a `tool_approval_requested` event. Resume with `approvals`. `afterToolCall` may replace a result.
- **Compaction during a run** (`compaction`): older turns are replaced by a recall-first summary when the prompt reaches the trigger (85% of the context window by default), with `compact_boundary` / `compaction_failed` events, records in `RunState.compactions`, an optional retry after a context-overflow error, and `compactMessages` for manual use.
- **Tool execution context:** `AgentTool.execute` gets an optional fifth argument with the call id, turn, session id and the exact model request that produced the call.
- **Structured final output** (`output: { schema, … }`): the run ends when the model calls a schema-validated `final_answer` tool. The answer is in `RunResult.output`. A text-only reply or an invalid call gets a reminder, and after `maxRetries` the run ends with `output_missing`.
- **Testing entry point** `@clockwrights/tool-agent-runtime/testing`: scripted replay models, a recorder for cassettes, `recordTool` and `collectEvents`.
- `AGENT_EVENT_VERSION` marks the event and tool contract.

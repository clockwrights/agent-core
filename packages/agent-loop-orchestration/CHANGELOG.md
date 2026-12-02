# Changelog

## Unreleased

### Breaking changes

- **Node.js 22 or later** is now declared in `engines`.

## 0.2.0 — 2026-12-01

### Breaking changes

- **New package name:** `@clockwrights/agent-loop-orchestration` (previously `@maya-ai/agent-loop-orchestration`, which is no longer on npm). Update your dependencies and imports.
- `OrchestrationPolicy.defaultChildTokenBudget` is removed (it was never enforced).
- `ChildRunStatus` has a new value, `partial`, for children stopped by a turn cap, tool-call cap, budget or a pending approval.
- `ChildContextMode` has a new value, `inherit`.
- Requires `@clockwrights/agent-loop-core` and `@clockwrights/tool-agent-runtime` ^0.2.0.

### Added

- **Child results:** real usage, end reason and turn count when the adapter reports them, and `partial` results that keep text and tool calls with a warning naming the limit. A model error maps to `failed` (`llm_error`), and an abort to `cancelled`. Interrupted children keep their `interruptions`.
- **Per-child limits:** `maxTurns` per child, with a policy default, and per-child model and reasoning (`resolveChildModel`: request > profile > policy > adapter default).
- **Delegation guidance:** `buildDelegationGuidance` (a parent system-prompt block) and `buildDelegationBrief` (a five-part child brief), with `runOrchestrator({ appendDelegationGuidance: true })`.
- **`inherit` context mode:** enabled per delegate tool with `inherit: { parentTools }`. A child continues from the parent's exact model request plus one brief message, so the provider's prompt cache is reused, also across a `delegate_tasks` batch. The child may run only the parent tools its preset allows, never the delegation tools. It falls back to `isolated` with a warning when the parent request or adapter support is missing.

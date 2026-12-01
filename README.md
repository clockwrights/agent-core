# agent-core

Composable building blocks for tool-using LLM agent applications.

This monorepo is designed to minimize domain coupling: every package is intentionally reusable and documented at the component level.

## Why this repo exists

- Build robust agent systems from focused, reusable parts.
- Keep runtime contracts portable across apps.
- Separate generic agent infrastructure from domain logic.

## Packages

| Package | Purpose |
|---|---|
| [`@clockwrights/tool-agent-runtime`](./packages/tool-agent-runtime) | Domain-neutral tool-calling runtime with event streaming and validated tool execution. |
| [`@clockwrights/agent-loop-core`](./packages/agent-loop-core) | Tool registry, runtime context, MCP integration, skills, and the agent memory subsystem (incl. markdown-wiki engine). |
| [`@clockwrights/agent-loop-orchestration`](./packages/agent-loop-orchestration) | Multi-agent orchestration: parent run delegates bounded subtasks to child runs via `delegate_task` / `delegate_tasks`. |
| [`@clockwrights/document-pipeline`](./packages/document-pipeline) | Ingest PDFs, images, Office docs, ZIP archives into a normalized analysis package with three-tier classification. |
| [`@clockwrights/document-policies`](./packages/document-policies) | Manifest + Markdown body loader for named natural-language document policies. |
| [`@clockwrights/llm-profiles`](./packages/llm-profiles) | Multi-LLM profile config schema, loader with `${ENV_VAR}` interpolation, and a generic memoizing router. |

## How the packages fit together

```
@clockwrights/tool-agent-runtime         the inner loop: stream a model, run tools, emit events
        ▲
        │ used by
        │
@clockwrights/agent-loop-core            tool registry, runtime context, MCP, skills, memory
        ▲
        │ used by
        │
@clockwrights/agent-loop-orchestration   multi-agent delegation on top of the loop

@clockwrights/document-pipeline          end-to-end document ingestion → classification → continuation
        │ optionally consumes
        ▼
@clockwrights/document-policies          file-based loader for named natural-language policies

@clockwrights/llm-profiles               provider-agnostic routing config + memoising router
                                    (independent — pair with any of the above when you need
                                    component-aware LLM selection)
```

Every package is independently usable and has a single-line dependency story in its own README.

## Workspace commands

```bash
npm install
npm run build      # build every package
npm run test       # run every package's test script
npm run typecheck  # type-check src and test files (tsx strips types, so tests are not checked by `test`); run after build
```

## Provenance

Large parts of this codebase were generated and iterated by AI tooling in a highly caffeinated toolchain relay race.

Humans mostly showed up as QA gremlins: testing, poking edge cases, and occasionally confiscating the keyboard when the robots got too bold.

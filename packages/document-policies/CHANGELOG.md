# Changelog

## Unreleased

### Breaking changes

- **Node.js 22 or later** is now declared in `engines`.

## 0.2.0 — 2026-12-01

### Added

- **Front-matter:** policy files may start with a small front-matter block (`appliesTo`, `severity`, `component`, `outputSchema`, `examples`; other keys are kept as `meta`), parsed without dependencies. Files without front-matter load as before.
- **Rule anchors:** headings and list items ending in `{#rule-id}` become citable rules.
- **Verdict helpers:** `buildRuleCitationInstructions` and `checkPolicyVerdicts` help ask for and validate `{ ruleId, outcome, evidence }` verdicts.

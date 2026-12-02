# Changelog

## Unreleased

### Breaking changes

- **Node.js 22 or later** is now declared in `engines`.

## 0.2.0 — 2026-12-01

### Breaking changes

- The component routing key `fallback` is removed; use the ordered `fallbacks` list. A config that still sets `fallback` gets a problem report naming the replacement, and the key is ignored (in strict mode it throws).
- `ResolvedComponentRouting.fallback` is removed; use `fallbacks`.
- The router option `withFailover(primary, fallback)` is removed; use `withFallbacks(primary, fallbacks, context)`, for example around `createFailover`.

### Added

- **Routing:** ordered `fallbacks`, a `retry` policy, weighted `loadBalance` targets, and `requires` capability checks at load time. Profiles gain `capabilities` and `pricing` (pi-ai's `Model.cost` shape).
- **Helpers** (dependency-free): `createFailover`, `createLoadBalancer`, `pickWeighted` and `getErrorStatus`. The router gains `withFallbacks` and `withLoadBalance`.
- **Strict mode:** `loadLlmRoutingConfig({ strict: true })` throws `LlmProfilesConfigError` instead of warning.
- **Interpolation:** `${VAR:-default}` and `${VAR:?message}`.
- **Redaction:** `redactProfile` and `createSecretRedactor` for logging profiles and provider errors without keys.

### Fixed

- **Secrets in warnings:** a profile with missing fields was logged after `${VAR}` substitution, which could print a resolved API key, and JSON parse errors quoted part of the raw config. Warnings now name only the profile index, name and missing fields, and parse errors give only the line and column.

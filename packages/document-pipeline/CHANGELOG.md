# Changelog

## 0.2.0 — 2026-12-01

### Breaking changes

- **Node.js 22 or later** (`engines`), because `file-type` 22 requires it. `adm-zip` is 0.6 and `file-type` is 22; both upgrades close audit advisories.
- **Spreadsheets need a patched SheetJS.** The optional `xlsx` peer is `>=0.20.2`, installed from the SheetJS CDN (`npm install https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`). The pipeline refuses older versions, which have high advisories for reading untrusted files (GHSA-4r6h-8v6p-xvw6, GHSA-5pgg-2g8v-p4x9).
- **Unsplit fallback confidence:** a multi-unit submission that could not be split now reports segment confidence 0.5 (`UNSEGMENTED_FALLBACK_CONFIDENCE`) instead of 1.0.

### Added

- **Field citations** (`fieldCitations: true`): each field gets `citations` with a quote verified against the extracted text (unit, file, page, character span, a bounding box when positions exist, and a status). A quote found on another page of the group corrects `sourceUnitIndex`.
- **Review routing** (`review` thresholds): each group and the package get `review: { required, reasons }` with reason codes for low confidence, unknown or unsupported types, unverified citations and flagged uncertainty.
- **Positions:** positioned layout blocks for native PDF text (one per pdfjs text item, rotation-aware).
- **Native PDF for Tier C** (opt-in `nativePdf`): the source PDF is attached instead of rendered images, for adapters with `supportsDocuments`.
- **App-wide defaults:** `LLM_DEFAULT_FIELD_CITATIONS` and `LLM_DEFAULT_REVIEW`.
- **Testing:** a golden-document regression set (synthetic fixtures), and spreadsheet tests.

### Fixed

- **MRZ dates:** expiry dates from 2030 on were read as 19xx. The century is now inferred per field.
- **Ingest failures:** `policyRef` is kept when the pipeline aborts at ingest, and the continuation prompt cites the policy as `name@version#contentHash`.

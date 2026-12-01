// ---------------------------------------------------------------------------
// Tests: spreadsheets through the pipeline with the patched SheetJS, and the
// version guard that refuses xlsx releases with known read advisories.
// ---------------------------------------------------------------------------

import assert from "node:assert/strict";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { runDocumentPipeline } from "../src/pipeline.js";
import { MIN_XLSX_VERSION, XLSX_INSTALL_URL, assertPatchedXlsx, isPatchedXlsxVersion } from "../src/xlsx.js";

function workbookBuffer(): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Item", "Amount"], ["Paper", 12], ["Ink", 30]]), "Costs");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Note"], ["Synthetic test data"]]), "Notes");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

test("the workspace uses a patched xlsx", () => {
  assert.equal(MIN_XLSX_VERSION, "0.20.2");
  assert.ok(isPatchedXlsxVersion(XLSX.version), `xlsx ${XLSX.version}`);
});

test("isPatchedXlsxVersion compares major.minor.patch and rejects unknown versions", () => {
  assert.equal(isPatchedXlsxVersion("0.18.5"), false);
  assert.equal(isPatchedXlsxVersion("0.20.1"), false);
  assert.equal(isPatchedXlsxVersion("0.20.2"), true);
  assert.equal(isPatchedXlsxVersion("0.20.3"), true);
  assert.equal(isPatchedXlsxVersion("0.21.0"), true);
  assert.equal(isPatchedXlsxVersion("1.0.0-beta"), true);
  assert.equal(isPatchedXlsxVersion(undefined), false);
  assert.equal(isPatchedXlsxVersion("garbage"), false);
});

test("assertPatchedXlsx names the advisories and where to get a fixed version", () => {
  assert.throws(() => assertPatchedXlsx({ version: "0.18.5" }), (err: Error) => {
    assert.match(err.message, /xlsx 0\.18\.5 has known vulnerabilities/);
    assert.match(err.message, /GHSA-4r6h-8v6p-xvw6/);
    assert.ok(err.message.includes(XLSX_INSTALL_URL));
    return true;
  });
  assert.doesNotThrow(() => assertPatchedXlsx({ version: "0.20.3" }));
});

test("an .xlsx upload becomes one unit per sheet, each extracted as CSV text", async () => {
  const result = await runDocumentPipeline({
    buffer: workbookBuffer(),
    fileName: "costs.xlsx",
    executionMode: "deterministic-first",
  });
  const pkg = result.analysisPackage;
  assert.deepEqual(pkg.processingLog.filter((e) => e.status === "failed"), []);
  assert.deepEqual(
    pkg.units.map((u) => [u.kind, u.name]),
    [
      ["sheet", "Costs"],
      ["sheet", "Notes"],
    ],
  );
  const texts = pkg.unitExtractions.map((e) => e.text);
  assert.equal(texts[0], "[Sheet: Costs]\nItem,Amount\nPaper,12\nInk,30");
  assert.equal(texts[1], "[Sheet: Notes]\nNote\nSynthetic test data");
});

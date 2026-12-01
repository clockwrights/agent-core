import type { ExtractorPlugin, ExtractorPluginRequest, ExtractorPluginResult } from "../extract.js";
import { loadXlsx } from "../xlsx.js";

// ---------------------------------------------------------------------------
// Spreadsheet Extractor
//
// Handles XLSX and XLS files using the `xlsx` package (patched versions only, see xlsx.ts).
// Converts the target sheet (identified by unit.index - 1) to a CSV-style
// text representation so downstream stages can work with it as plain text.
// ---------------------------------------------------------------------------


const MAX_TEXT_CHARS = 200_000;

async function extractSpreadsheet(
  request: ExtractorPluginRequest,
): Promise<ExtractorPluginResult> {
  const xlsx = await loadXlsx();
  const workbook = xlsx.read(request.buffer, { type: "buffer" });

  // unit.index is 1-based; SheetNames is 0-based.
  const sheetIndex = Math.max(0, request.unit.index - 1);
  const sheetName = workbook.SheetNames[sheetIndex] ?? workbook.SheetNames[0];
  if (!sheetName) {
    return { text: "", blocks: [], images: [], ocrUsed: false };
  }

  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    return { text: "", blocks: [], images: [], ocrUsed: false };
  }

  const header = `[Sheet: ${sheetName}]\n`;
  const csv = xlsx.utils.sheet_to_csv(sheet);
  const combined = header + csv;
  const text = combined.length > MAX_TEXT_CHARS ? combined.slice(0, MAX_TEXT_CHARS) : combined;

  return { text, blocks: [], images: [], ocrUsed: false };
}

export function createSpreadsheetExtractor(): ExtractorPlugin {
  return {
    id: "spreadsheet",
    label: "Spreadsheet",
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
    ],
    priority: 20,
    extract: extractSpreadsheet,
  };
}

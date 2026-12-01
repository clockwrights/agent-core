// ---------------------------------------------------------------------------
// xlsx (SheetJS) loader shared by decomposition and extraction.
//
// SheetJS stopped publishing to npm at 0.18.5, which has two high advisories
// for reading untrusted files (prototype pollution, GHSA-4r6h-8v6p-xvw6;
// ReDoS, GHSA-5pgg-2g8v-p4x9). Fixed versions ship only from the SheetJS CDN.
// This loader refuses any version older than MIN_XLSX_VERSION.
// ---------------------------------------------------------------------------

/** Oldest `xlsx` version the pipeline will use (first release without the known read advisories). */
export const MIN_XLSX_VERSION = "0.20.2";

/** Where to install a fixed version from (SheetJS no longer publishes to npm). */
export const XLSX_INSTALL_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz";

export type XlsxSheet = object;

export type XlsxWorkbook = {
  SheetNames: string[];
  Sheets: Record<string, XlsxSheet>;
};

export type XlsxModule = {
  version?: string;
  read(buffer: Buffer, opts: { type: "buffer" }): XlsxWorkbook;
  utils: {
    sheet_to_csv(sheet: XlsxSheet): string;
  };
};

/**
 * Whether an `xlsx` version string is at least MIN_XLSX_VERSION. Missing or
 * unparsable versions count as not patched.
 */
export function isPatchedXlsxVersion(version: string | undefined): boolean {
  const parse = (v: string) => v.split(/[.-]/).slice(0, 3).map((part) => Number.parseInt(part, 10));
  if (!version) return false;
  const actual = parse(version);
  if (actual.length < 3 || actual.some((n) => !Number.isFinite(n))) return false;
  const minimum = parse(MIN_XLSX_VERSION);
  for (let i = 0; i < 3; i++) {
    if (actual[i]! !== minimum[i]!) return actual[i]! > minimum[i]!;
  }
  return true;
}

/** Throws when `mod` is an `xlsx` older than MIN_XLSX_VERSION. */
export function assertPatchedXlsx(mod: Pick<XlsxModule, "version">): void {
  if (!isPatchedXlsxVersion(mod.version)) {
    throw new Error(
      `xlsx ${mod.version ?? "(unknown version)"} has known vulnerabilities when reading files ` +
        `(GHSA-4r6h-8v6p-xvw6, GHSA-5pgg-2g8v-p4x9); install ${MIN_XLSX_VERSION} or later from ${XLSX_INSTALL_URL}`,
    );
  }
}

let xlsxPromise: Promise<XlsxModule> | null = null;

/** Load `xlsx` once, refusing versions with the known read advisories. */
export async function loadXlsx(): Promise<XlsxModule> {
  if (!xlsxPromise) {
    xlsxPromise = (import("xlsx") as Promise<XlsxModule>)
      .catch((err) => {
        throw new Error(`xlsx is required for spreadsheets; install it from ${XLSX_INSTALL_URL}`, { cause: err });
      })
      .then((mod) => {
        assertPatchedXlsx(mod);
        return mod;
      })
      .catch((err) => {
        xlsxPromise = null;
        throw err;
      });
  }
  return xlsxPromise;
}

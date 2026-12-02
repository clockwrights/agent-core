// Checks that every name a package exports (values and types, from each entry point's built
// .d.ts) is mentioned in that package's README. Run after `npm run build`.
//
// scripts/export-doc-gaps.json lists exports that were undocumented when this check was added.
// They are tolerated; new gaps fail. When a listed name gets documented or is no longer exported,
// the check fails until it is removed from the list, so the list only shrinks.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const packagesDir = "packages";
const knownGaps = JSON.parse(readFileSync("scripts/export-doc-gaps.json", "utf8"));
let problems = 0;

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

for (const dir of readdirSync(packagesDir)) {
  const root = join(packagesDir, dir);
  const manifestPath = join(root, "package.json");
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const readme = readFileSync(join(root, "README.md"), "utf8");

  for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
    const types = join(root, typeof target === "string" ? target : target.types);
    const label = `${manifest.name} (${subpath})`;
    if (!existsSync(types)) {
      console.error(`${label}: ${types} not found; run the build first`);
      problems += 1;
      continue;
    }

    const program = ts.createProgram([types], { noEmit: true, skipLibCheck: true });
    const checker = program.getTypeChecker();
    const source = program.getSourceFile(types);
    const moduleSymbol = source && checker.getSymbolAtLocation(source);
    const names = moduleSymbol ? checker.getExportsOfModule(moduleSymbol).map((s) => s.getName()) : [];

    const gapKey = subpath === "." ? manifest.name : manifest.name + subpath.slice(1);
    const tolerated = new Set(knownGaps[gapKey] ?? []);
    const undocumented = names.filter((name) => !new RegExp(`\\b${escapeRegExp(name)}\\b`).test(readme));
    const missing = undocumented.filter((name) => !tolerated.has(name));
    const stale = [...tolerated].filter((name) => !undocumented.includes(name));

    for (const name of missing) {
      console.error(`${label}: export \`${name}\` is not named in README.md`);
    }
    for (const name of stale) {
      console.error(`${label}: \`${name}\` is documented or no longer exported; remove it from scripts/export-doc-gaps.json`);
    }
    problems += missing.length + stale.length;
    console.log(`${label}: ${names.length} exports, ${tolerated.size} known gaps, ${missing.length + stale.length} problems`);
  }
}

if (problems > 0) {
  console.error(`\n${problems} problem(s) found.`);
  process.exit(1);
}

// Regression safety net: regenerates the full WTF/DTF events table from the
// checked-in data of each reviewed stock and compares it, line for line,
// against that stock's checked-in "golden" snapshot
// (data/<STOCK>_golden_events.tsv). Each golden file captures a state of the
// engine that was walked through and confirmed correct, date by date,
// against the actual rules (see the project's own conversation history for
// the walkthroughs these snapshots were taken from).
//
// Stocks covered:
//   ICICIBANK  -- reviewed 2002 .. 2026
//   WOCKPHARMA -- reviewed 2002 .. 2026
//
// This catches REGRESSIONS -- any future change to lib/tzEngineWtf.ts,
// lib/primeTrend.ts, or lib/tarTbar.ts that silently changes a
// previously-confirmed-correct result. It does NOT by itself prove a
// golden file is correct for every single date -- only the dates actually
// walked through and confirmed carry that weight. A change that is
// EXPECTED to alter output (a real, intended fix) will fail this test too
// -- that is not a bug in the test, it is the test doing its job. When that
// happens: re-verify the new output is correct (the same way every fix in
// this project has been verified, one event at a time against the actual
// rules), then regenerate the affected golden file (see "Updating a golden
// file" below) as part of that same commit, with the reason recorded in
// the commit message.
//
// Usage:
//   npx tsx scripts/regressionTest.ts
//
// Updating a golden file after a confirmed, intentional change:
//   npx tsx scripts/eventsTable.ts data/ICICIBANK_daily.csv data/ICICIBANK_weekly.csv data/ICICIBANK_golden_events.tsv
//   npx tsx scripts/eventsTable.ts data/WOCKPHARMA_daily.csv data/WOCKPHARMA_weekly.csv data/WOCKPHARMA_golden_events.tsv

import fs from "fs";
import path from "path";
import { buildEventsTable } from "./eventsTable";

const STOCKS = ["ICICIBANK", "WOCKPHARMA", "INDIGO", "NAUKRI", "MAZDOCK", "IRCTC", "BHARTIARTL", "BSE", "SUNPHARMA", "FILATEX", "USHAMART", "RELIANCE", "DIXON", "LT"];

function checkStock(stock: string): boolean {
  const dataDir = path.join(__dirname, "..", "data");
  const dailyCsv = path.join(dataDir, `${stock}_daily.csv`);
  const weeklyCsv = path.join(dataDir, `${stock}_weekly.csv`);
  const goldenFile = path.join(dataDir, `${stock}_golden_events.tsv`);
  if (!fs.existsSync(goldenFile)) {
    console.error(`FAIL: ${stock} golden file not found at ${goldenFile}`);
    return false;
  }
  const golden = fs.readFileSync(goldenFile, "utf8").split("\n");
  const current = buildEventsTable(dailyCsv, weeklyCsv);

  const diffs: string[] = [];
  const maxLen = Math.max(golden.length, current.length);
  for (let i = 0; i < maxLen; i++) {
    const g = golden[i];
    const c = current[i];
    if (g !== c) {
      diffs.push(`  line ${i + 1}: golden=${JSON.stringify(g ?? "<missing>")}  current=${JSON.stringify(c ?? "<missing>")}`);
    }
  }

  if (diffs.length === 0) {
    console.log(`PASS: ${stock} regression test -- ${current.length} rows match the golden file exactly.`);
    return true;
  }

  console.error(`FAIL: ${stock} regression test -- ${diffs.length} line(s) differ from the golden file.`);
  console.error(diffs.slice(0, 40).join("\n"));
  if (diffs.length > 40) console.error(`  ... and ${diffs.length - 40} more`);
  console.error("");
  console.error("If this change is a confirmed, intentional fix (verified against the actual");
  console.error("rules, not just accepted because the test complained), regenerate the golden");
  console.error("file and commit it alongside the fix:");
  console.error(`  npx tsx scripts/eventsTable.ts data/${stock}_daily.csv data/${stock}_weekly.csv data/${stock}_golden_events.tsv`);
  return false;
}

function main() {
  let ok = true;
  for (const stock of STOCKS) {
    if (!checkStock(stock)) ok = false;
  }
  process.exit(ok ? 0 : 1);
}

main();

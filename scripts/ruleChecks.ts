// Rule checks: invariants that must hold for EVERY stock, reviewed or not.
// The regression test (scripts/regressionTest.ts) only proves that already
// approved stocks did not change; it cannot catch a rule broken on a new
// stock. These checks run the engine and fail loudly on outcomes the
// user's rules forbid, whatever the data.
//
//   1. HALT: once a cycle's BAR SL 2 -> SAR -> SAR 2 has confirmed ("the
//      halt in the current cycle. A race will start. PERIOD."), that
//      letter forms no BAR / BAR 2 / BAR SL / RED1 / INVALID RED1 / RED2 --
//      shown OR backend-only -- until a new cycle (TZ GREEN of that letter)
//      or its REAR. (FILATEX: a backend BAR(C.2) 02/05/2023 kept C alive
//      and blocked the new cycle's TZ GREEN.)
//   2. ENTRY HAS A TRADE: every BAR THEORY "TAR ENTRY" / "BAR ENTRY" the
//      engine forms -- shown OR backend-only -- belongs to a trade it
//      recorded (closed or still open). An entry with no trade is a dropped
//      position (SUNPHARMA, BAR ENTRY(B.4) 29/04/2026).
//   3. SETTLED (warning only): the weekly/daily settling loop agreed with
//      itself. An unsettled run is where letter-keyed lookups can drift
//      (FILATEX 2023); approved stocks may still be unsettled, so this is
//      reported, not failed.
//
// Usage:
//   npx tsx scripts/ruleChecks.ts                      (every data/*_daily.csv)
//   npx tsx scripts/ruleChecks.ts <daily.csv> <weekly.csv> [<daily> <weekly> ...]
// Exits non-zero when any check fails.

import fs from "fs";
import path from "path";
import { buildEventsTable } from "./eventsTable";
import { computeTarTbar } from "../lib/tarTbar";
import * as primeTrend from "../lib/primeTrend";

type Row = { date: string; o: number; h: number; l: number; c: number };

function load(f: string): Row[] {
  const lines = fs.readFileSync(f, "utf8").trim().split(/\r?\n/);
  const rows: Row[] = [];
  for (let i = 1; i < lines.length; i++) {
    const [date, o, h, l, c] = lines[i].split(",");
    if (!date) continue;
    rows.push({ date, o: +o, h: +h, l: +l, c: +c });
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function splitEvents(cell: string): string[] {
  return cell
    .split(/, (?![^()]*\))/)
    .map((e) => e.trim())
    .filter((e) => e.length > 0);
}

function checkStock(name: string, dailyCsv: string, weeklyCsv: string): string[] {
  const problems: string[] = [];
  const table = buildEventsTable(dailyCsv, weeklyCsv, true).slice(1);
  const warnings: string[] = [];
  if (!primeTrend.lastWtfSettleConverged) warnings.push(`SETTLED (warning): the weekly/daily settling loop did not settle`);
  const daily = load(dailyCsv);
  const weekly = load(weeklyCsv);
  const hidden: { letter: string; label: string | null; date: string; event: string }[] = [];
  primeTrend.runWtfTrace(weekly, undefined, hidden as never, daily);

  // 1. HALT
  const halted = new Map<string, string>(); // letter -> SAR 2 date
  for (const line of table) {
    const [date, wtf = "", dtf = ""] = line.split("\t");
    for (const ev of splitEvents(wtf)) {
      const m = /^(TZ GREEN|REAR)\(([A-Z])/.exec(ev);
      if (m) halted.delete(m[2]);
    }
    for (const ev of splitEvents(wtf)) {
      const m = /^(BAR|BAR 2|BAR SL|BAR SL2|BAR 2 SL|RED1|INVALID RED1|RED2)\(([A-Z])[.)]/.exec(ev);
      if (m && halted.has(m[2])) problems.push(`HALT: ${date} ${ev} after ${m[2]}'s BAR SL 2 -> SAR -> SAR 2 (${halted.get(m[2])})`);
    }
    for (const ev of splitEvents(dtf)) {
      const m = /^SAR 2 \(BAR SL 2, ([A-Z])\)$/.exec(ev);
      if (m) halted.set(m[1], date);
    }
  }
  // ...and the engine's own backend log, shown or not.
  {
    const haltedAt = new Map<string, { from: string; until: string | null }[]>();
    let cur = new Map<string, string>();
    const spans: { letter: string; from: string; until: string | null }[] = [];
    for (const line of table) {
      const [date, wtf = "", dtf = ""] = line.split("\t");
      for (const ev of splitEvents(wtf)) {
        const m = /^(TZ GREEN|REAR)\(([A-Z])/.exec(ev);
        if (m && cur.has(m[2])) {
          spans.push({ letter: m[2], from: cur.get(m[2]) as string, until: date });
          cur.delete(m[2]);
        }
      }
      for (const ev of splitEvents(dtf)) {
        const m = /^SAR 2 \(BAR SL 2, ([A-Z])\)$/.exec(ev);
        if (m && !cur.has(m[1])) cur.set(m[1], date);
      }
    }
    for (const [letter, from] of cur) spans.push({ letter, from, until: null });
    void haltedAt;
    for (const h of hidden) {
      // INVALID RED1 only cancels a RED1 from before the halt -- not a new formation.
      if (!["BAR", "BAR 2", "BAR SL", "RED1", "RED2"].includes(h.event)) continue;
      const sp = spans.find((x) => x.letter === h.letter && h.date > x.from && (x.until === null || h.date < x.until));
      if (sp) problems.push(`HALT (backend): ${h.date} ${h.event}(${h.label ?? h.letter}) after ${h.letter}'s BAR SL 2 -> SAR -> SAR 2 (${sp.from})`);
    }
  }

  // 2. ENTRY HAS A TRADE
  const ctt = computeTarTbar(weekly, daily);
  for (const cp of ctt.barTheoryCheckpoints) {
    if (cp.label !== "TAR ENTRY" && cp.label !== "BAR ENTRY") continue;
    const hasTrade =
      ctt.results.some((r) => r.side === cp.label && r.wtfLabel === cp.wtfLabel && r.entryDate === cp.date) ||
      ctt.live.some((l) => l.side === cp.label && l.wtfLabel === cp.wtfLabel && l.since === cp.date);
    if (!hasTrade) problems.push(`ENTRY HAS A TRADE: ${cp.date} ${cp.label}(${cp.wtfLabel}) formed but no trade was recorded for it`);
  }
  for (const line of table) {
    const [date, , dtf = ""] = line.split("\t");
    for (const ev of splitEvents(dtf)) {
      const m = /^(TAR ENTRY|BAR ENTRY)\(([A-Z]\.\d+)\)$/.exec(ev);
      if (!m) continue;
      const [, side, label] = m;
      const hasTrade =
        ctt.results.some((r) => r.side === side && r.wtfLabel === label && r.entryDate === date && !r.displaySuppressed) ||
        ctt.live.some((l) => l.side === side && l.wtfLabel === label && l.since === date && !l.displaySuppressed);
      if (!hasTrade) problems.push(`ENTRY HAS A TRADE: ${date} ${ev} is shown but no trade was recorded for it`);
    }
  }
  return problems.concat(warnings.map((w) => `~${w}`));
}

function main() {
  const args = process.argv.slice(2);
  const pairs: { name: string; daily: string; weekly: string }[] = [];
  if (args.length === 0) {
    const dir = path.join(__dirname, "..", "data");
    for (const f of fs.readdirSync(dir).sort()) {
      const m = /^(.+)_daily\.csv$/.exec(f);
      if (m && fs.existsSync(path.join(dir, `${m[1]}_weekly.csv`)))
        pairs.push({ name: m[1], daily: path.join(dir, f), weekly: path.join(dir, `${m[1]}_weekly.csv`) });
    }
  } else {
    for (let i = 0; i + 1 < args.length; i += 2) pairs.push({ name: path.basename(args[i]), daily: args[i], weekly: args[i + 1] });
  }
  let failed = 0;
  for (const p of pairs) {
    const all = checkStock(p.name, p.daily, p.weekly);
    const problems = all.filter((x) => !x.startsWith("~"));
    const warns = all.filter((x) => x.startsWith("~")).map((x) => x.slice(1));
    if (problems.length === 0) {
      console.log(`PASS: ${p.name} -- all rule checks hold.`);
      for (const w of warns) console.log(`  ${w}`);
    } else {
      failed++;
      console.log(`FAIL: ${p.name} -- ${problems.length} problem(s):`);
      for (const pr of problems.concat(warns)) console.log(`  ${pr}`);
    }
  }
  if (failed > 0) process.exit(1);
}

main();

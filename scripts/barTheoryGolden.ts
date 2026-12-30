// BAR THEORY golden files: golden/bar-theory/<STOCK>/prices.csv (daily OHLC)
// plus, for each theory, the expected outputs:
//   dtf-*    DTF BAR THEORY (default engine)
//   barsl-*  BAR SL THEORY (engine option slRules, trades exitAtBarSl)
//   sr-*     DTF SINGLE RED THEORY (engine slRules + singleRed, trades
//            singleRed); "RED1→RED2" in the Cycle column marks the switch from
//            single RED to double RED; that RED2 is also a trade exit
//   *-events.md       the event table as shared (| Date | Cycle | TZ BUY | BAR |,
//                     HH / LL and hidden events not shown; barsl-* also shows
//                     the trade exit next to a BAR SL that closes a trade)
//   *-events-full.md  every event of every day, HH / LL and hidden included
//   *-trades.md       the trade report and compounded return
//
// Usage:
//   npx tsx scripts/barTheoryGolden.ts check   compare current code with the files
//   npx tsx scripts/barTheoryGolden.ts write   (re)write the expected outputs
// Add a stock: create golden/bar-theory/<STOCK>/prices.csv, then run write.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { DtfBarTheoryEngine, type DtfBarTheoryOptions } from "../lib/dtfBarTheory";
import { computeDtfBarTheoryTrades, type DtfBarTheoryTradeOptions } from "../lib/dtfBarTheoryTrades";
import type { Day, HistoryRowLike } from "../lib/tzEngineWtf";

const ROOT = join(__dirname, "..", "golden", "bar-theory");

function readRows(file: string): HistoryRowLike[] {
  const lines = readFileSync(file, "utf8").trim().split(/\r?\n/);
  const hdr = lines[0].split(",").map((s) => s.trim().toLowerCase());
  const ix = (n: string) => hdr.findIndex((h) => h.startsWith(n));
  return lines.slice(1).map((l) => {
    const c = l.split(",");
    const num = (n: string) => {
      const v = parseFloat(c[ix(n)]);
      return Number.isFinite(v) ? v : null;
    };
    return { date: c[ix("date")].trim(), open: num("open"), high: num("high"), low: num("low"), close: num("close") } as HistoryRowLike;
  });
}

function toDays(rows: HistoryRowLike[]): Day[] {
  return rows
    .filter((r) => r.open !== null && r.high !== null && r.low !== null && r.close !== null)
    .map((r) => ({ date: r.date, o: r.open as number, h: r.high as number, l: r.low as number, c: r.close as number }));
}

const letter = (n: number) => {
  let s = "";
  while (n > 0) {
    n--;
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
};
const fmt = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(2, 4)}`;
const label = (seq: number, text: string) => {
  const m = text.match(/^(.*)\((\d+)\)$/);
  return m ? `${m[1]}(${letter(seq)}.${m[2]})` : `${text}(${letter(seq)})`;
};

// BAR SL THEORY (user): the trade exit is shown next to the BAR SL that
// closes it (also TZ BUY SL, TZ BUY SL2 and the RED2 switch) -- TZ BUY ENTRY
// EXIT (trade entered at TZ BUY ENTRY, re-entries included) or BAR EXIT
// (entered at BAR ENTRY). Display only: events and trades are unchanged.
const BAR_SL_EXITS = new Set(["BAR SL", "BAR SL2", "BAR SL3", "BAR ENTRY SL", "TZ BUY SL", "TZ BUY SL2", "RED2 EXIT"]);

function exitLabels(rows: HistoryRowLike[], topts: DtfBarTheoryTradeOptions = { exitAtBarSl: true }): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of computeDtfBarTheoryTrades(rows, topts)) {
    if (t.exitDate === null || t.exitBy === null) continue;
    if (!BAR_SL_EXITS.has(t.exitBy)) continue;
    const kind = t.entryKind.startsWith("BAR ENTRY") ? "BAR EXIT" : "TZ BUY ENTRY EXIT";
    // A RED2 exit is shown next to the switch marker (single RED) or the
    // RED2 of the double-RED gate.
    out.set(`${t.exitDate}|${t.cycle}|${t.exitBy === "RED2 EXIT" ? "RED2 EXIT" : t.exitBy}`, kind);
  }
  return out;
}

function events(days: Day[], opts: DtfBarTheoryOptions, exits = new Map<string, string>()): { table: string; full: string } {
  const e = new DtfBarTheoryEngine(opts);
  const table = ["| Date | Cycle | TZ BUY | BAR |", "|---|---|---|---|"];
  const full = ["| Date | Events | Hidden |", "|---|---|---|"];
  for (let i = 1; i < days.length; i++) {
    const hadTz = new Set(e.cycles.filter((c) => c.tz !== null || c.stz !== null).map((c) => c.seq));
    const all = e.processTagged(days[i - 1], days[i]);
    const hidden = e.dayHidden;
    if (all.length || hidden.length) {
      full.push(
        `| ${fmt(days[i].date)} | ${all.map((x) => label(x.seq, x.text)).join(", ")} | ${hidden.map((x) => label(x.seq, x.text)).join(", ")} |`,
      );
    }
    const ev = all.filter((x) => !/ (HH|LL)$/.test(x.text.replace(/\(\d+\)$/, "")));
    if (!ev.length) continue;
    const cols: string[][] = [[], [], []];
    for (const x of ev) {
      let k = 2;
      if (/^(TZ GREEN|RED1→RED2)/.test(x.text)) k = 0;
      else if (/^(TZ BUY|INVALID TZ BUY|REAR A|REAR ENTRY$)/.test(x.text)) k = 1;
      else if (/^(RED|INVALID RED)/.test(x.text)) k = hadTz.has(x.seq) ? 2 : 0;
      cols[k].push(label(x.seq, x.text));
      const base = x.text.replace(/\(\d+\)$/, "");
      const sw = ev.some((y) => y.seq === x.seq && y.text === "RED1→RED2"); // the switch marker wins
      const isRed2 = base === "RED1→RED2" || (base === "RED2" && !sw);
      const key = `${days[i].date}|${x.seq}|${isRed2 ? "RED2 EXIT" : base}`;
      const exit = exits.get(key);
      if (exit !== undefined) {
        cols[k].push(`${exit}(${letter(x.seq)})`);
        exits.delete(key); // once, next to the first matching BAR SL
      }
    }
    table.push(`| ${fmt(days[i].date)} | ${cols.map((c) => c.join(", ")).join(" | ")} |`);
  }
  return { table: table.join("\n") + "\n", full: full.join("\n") + "\n" };
}

function trades(rows: HistoryRowLike[], topts: DtfBarTheoryTradeOptions): string {
  const out = [
    "| # | Cycle | Entry date | Entry | Entry by | Exit date | Exit by | Exit | P/L |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  let comp = 1;
  let n = 0;
  let wins = 0;
  for (const t of computeDtfBarTheoryTrades(rows, topts)) {
    const entry = `${t.entryPrice.toFixed(2)}${t.entryGap ? " gap" : ""}`;
    if (t.pct === null) {
      out.push(`| open | ${letter(t.cycle)} | ${fmt(t.entryDate)} | ${entry} | ${t.entryKind} | – | still open | – | – |`);
      continue;
    }
    n++;
    if (t.pct > 0) wins++;
    comp *= 1 + t.pct / 100;
    const exit = `${t.exitPrice!.toFixed(2)}${t.exitGap ? " gap" : t.exitAtClose ? " close" : ""}`;
    out.push(
      `| ${n} | ${letter(t.cycle)} | ${fmt(t.entryDate)} | ${entry} | ${t.entryKind} | ${fmt(t.exitDate!)} | ${t.exitBy} | ${exit} | ${t.pct >= 0 ? "+" : ""}${t.pct.toFixed(2)}% |`,
    );
  }
  out.push("", `Trades ${n}, wins ${wins}, losses ${n - wins}, compounded ${comp >= 1 ? "+" : ""}${((comp - 1) * 100).toFixed(2)}%`);
  return out.join("\n") + "\n";
}

const mode = process.argv[2];
if (mode !== "check" && mode !== "write") {
  console.error("usage: npx tsx scripts/barTheoryGolden.ts check|write");
  process.exit(2);
}
let bad = 0;
for (const stock of readdirSync(ROOT).sort()) {
  const dir = join(ROOT, stock);
  const prices = join(dir, "prices.csv");
  if (!existsSync(prices)) continue;
  const rows = readRows(prices);
  const days = toDays(rows);
  const outputs: Record<string, string> = {};
  const theories: [string, DtfBarTheoryOptions, DtfBarTheoryTradeOptions, boolean][] = [
    ["dtf", {}, {}, false],
    ["barsl", { slRules: true }, { exitAtBarSl: true }, true],
    ["sr", { slRules: true, singleRed: true }, { singleRed: true }, true],
  ];
  for (const [name, opts, topts, showExits] of theories) {
    const ev = events(days, opts, showExits ? exitLabels(rows, topts) : undefined);
    outputs[`${name}-events.md`] = ev.table;
    outputs[`${name}-events-full.md`] = ev.full;
    outputs[`${name}-trades.md`] = trades(rows, topts);
  }
  for (const [file, text] of Object.entries(outputs)) {
    const path = join(dir, file);
    if (mode === "write") {
      writeFileSync(path, text);
    } else if (!existsSync(path) || readFileSync(path, "utf8") !== text) {
      bad++;
      console.log(`DIFFERENT: ${stock}/${file}`);
    }
  }
  console.log(`${mode === "write" ? "written" : "checked"}: ${stock}`);
}
if (mode === "check") {
  console.log(bad === 0 ? "ALL GOLDEN FILES MATCH" : `${bad} golden file(s) differ`);
  process.exit(bad === 0 ? 0 : 1);
}

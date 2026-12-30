// DTF BAR THEORY trade report (user-defined rules):
//   Entry: every TZ BUY ENTRY (re-entries included), at the trigger + 0.20 --
//     TZ BUY's reference high for a breakout over TZ BUY, the previous day's
//     high for a re-entry on a green candle.
//   Exit: the first TZ BUY ENTRY SL, BAR SL 3 or TZ GREEN SL of that cycle,
//     at the reference low it broke - 0.20.
//   Gap days: if the day opens beyond that level (above the entry level, or
//     below the exit level), the price is the open + 0.20 for an entry and
//     the open - 0.20 for an exit.
//   Gap-down exit (user rule, every SL exit): when the day opens 0.20 or more
//     below the reference low and the low does not fall a further 0.20 below
//     the open, the exit is at the close (the SL is confirmed by the close);
//     if it does fall 0.20 or more below the open, the exit is the open - 0.20.
// Prices come from DtfBarTheoryEngine.dayLevels; no costs.
//
// Analysis `exitAtBarSl` (user, BAR SL THEORY): the engine runs with slRules.
//   Entry: the first TZ BUY ENTRY of the cycle; with no trade open the next
//   TZ BUY ENTRY / BAR ENTRY (reactivations included) re-enters (BAR1's high
//   + 0.20; previous high + 0.20 for a reactivation on a green candle).
//   Exit: the first of TZ BUY ENTRY SL, TZ BUY SL, TZ BUY SL2, BAR SL (also
//   BAR SL again), BAR SL2 (also BAR SL2 again), BAR SL3, TZ GREEN SL, and
//   RED1 -> RED2 in double RED (RED2 EXIT, at the RED1 low - 0.20). A trade
//   opened at BAR ENTRY (re-entry or BAR ENTRY reactivation) also exits at
//   BAR ENTRY SL.
//   When several SLs of a cycle break the same day, the exit is the highest
//   one (the first touched). A flat candle is never an SL (engine).
//
// Analysis `singleRed` (user, DTF SINGLE RED THEORY; implies exitAtBarSl):
//   the engine runs with slRules + singleRed. While a cycle is single RED a
//   bare BAR SL (BAR1 SL before BAR ENTRY) is an exit too (the engine records
//   its level only then), and so is the switch to double RED (RED1 -> RED2):
//   at the completed RED1's low - 0.20 (gap-down rule as for every SL).

import { DtfBarTheoryEngine } from "./dtfBarTheory";

export interface DtfBarTheoryTradeOptions {
  exitAtBarSl?: boolean;
  singleRed?: boolean;
}
import { THRESH, EPS, type Day, type HistoryRowLike } from "./tzEngineWtf";

export interface DtfBarTheoryTrade {
  /** House (cycle) number. */
  cycle: number;
  entryDate: string;
  entryPrice: number;
  /** "TZ BUY high" (breakout over TZ BUY) or "re-entry" (green candle). */
  entryKind: string;
  /** True when the entry day opened above the entry level (price = open + 0.20). */
  entryGap: boolean;
  /** null while the trade is still open at the last row. */
  exitDate: string | null;
  exitBy: string | null;
  exitPrice: number | null;
  /** True when the exit day opened below the exit level (price = open - 0.20). */
  exitGap: boolean;
  /** True when the exit is at the close: a gap-down open (0.20 or more below
   * the reference low) that did not fall a further 0.20 below the open. */
  exitAtClose: boolean;
  /** Profit / loss in percent (null while open). */
  pct: number | null;
}

const EXITS = new Set(["TZ BUY ENTRY SL", "BAR SL3", "TZ GREEN SL"]);
const EXITS_SL_RULES = new Set(["TZ BUY ENTRY SL", "TZ BUY SL", "TZ BUY SL2", "BAR SL", "BAR SL2", "TZ GREEN SL", "RED2 EXIT", "BAR SL3"]);
const ENTRIES_SL_RULES = new Set(["TZ BUY ENTRY", "BAR ENTRY"]);

export function computeDtfBarTheoryTrades(rows: HistoryRowLike[], opts: DtfBarTheoryTradeOptions = {}): DtfBarTheoryTrade[] {
  const single = opts.singleRed === true;
  const alt = opts.exitAtBarSl === true || single;
  const entries = alt ? ENTRIES_SL_RULES : new Set(["TZ BUY ENTRY"]);
  const exits = alt ? EXITS_SL_RULES : EXITS;
  const days: Day[] = rows
    .filter((r) => r.open !== null && r.high !== null && r.low !== null && r.close !== null)
    .map((r) => ({ date: r.date, o: r.open as number, h: r.high as number, l: r.low as number, c: r.close as number }));
  const engine = new DtfBarTheoryEngine({ slRules: alt, singleRed: single });
  const open = new Map<number, DtfBarTheoryTrade>();
  const trades: DtfBarTheoryTrade[] = [];
  for (let i = 1; i < days.length; i++) {
    const prev = days[i - 1];
    const day = days[i];
    engine.processTagged(prev, day);
    // BAR SL THEORY / DTF SINGLE RED: when several SLs of a cycle break the
    // same day, the trade exits at the highest one (the first one touched).
    const best = new Map<number, { text: string; ref: number }>();
    // BAR ENTRY SL is the exit of a trade opened at BAR ENTRY (user rule).
    const isExit = (lv: { seq: number; text: string }) =>
      exits.has(lv.text) ||
      (alt && lv.text === "BAR ENTRY SL" && open.has(lv.seq) && open.get(lv.seq)!.entryKind.startsWith("BAR ENTRY"));
    if (alt) {
      for (const lv of engine.dayLevels) {
        if (!isExit(lv)) continue;
        const b = best.get(lv.seq);
        if (b === undefined || lv.ref > b.ref) best.set(lv.seq, lv);
      }
    }
    for (const lv0 of engine.dayLevels) {
      const lv = alt && isExit(lv0) && best.has(lv0.seq) ? { ...lv0, ...best.get(lv0.seq)! } : lv0;
      if (entries.has(lv.text) && !open.has(lv.seq)) {
        const reentry = lv.reentry === true;
        const level = lv.ref + THRESH;
        const entryGap = day.o > level + EPS;
        const t: DtfBarTheoryTrade = {
          cycle: lv.seq,
          entryDate: day.date,
          entryPrice: entryGap ? day.o + THRESH : level,
          entryKind: lv.text !== "TZ BUY ENTRY" ? lv.text + (reentry ? " re-entry" : "") : reentry ? "re-entry" : "TZ BUY high",
          entryGap,
          exitDate: null,
          exitBy: null,
          exitPrice: null,
          exitGap: false,
          exitAtClose: false,
          pct: null,
        };
        open.set(lv.seq, t);
        trades.push(t);
      } else if (open.has(lv.seq) && isExit(lv)) {
        const t = open.get(lv.seq)!;
        open.delete(lv.seq);
        t.exitDate = day.date;
        t.exitBy = lv.text;
        const level = lv.ref - THRESH;
        const gapDown = day.o <= level + EPS; // open 0.20 or more below the reference low
        t.exitAtClose = gapDown && day.l > day.o - THRESH + EPS;
        t.exitGap = gapDown && !t.exitAtClose;
        t.exitPrice = t.exitAtClose ? day.c : t.exitGap ? day.o - THRESH : level;
        t.pct = (t.exitPrice / t.entryPrice - 1) * 100;
      }
    }
  }
  return trades;
}

// DTF BAR THEORY trade report (user-defined rules):
//   Entry: every TZ BUY ENTRY (re-entries included), at the trigger + 0.20 --
//     TZ BUY's reference high for a breakout over TZ BUY, the previous day's
//     high for a re-entry on a green candle.
//   Exit: the first TZ BUY ENTRY SL, BAR SL 3 or TZ GREEN SL of that cycle,
//     at the reference low it broke - 0.20.
// Prices come from DtfBarTheoryEngine.dayLevels; no costs.

import { DtfBarTheoryEngine } from "./dtfBarTheory";
import { THRESH, type Day, type HistoryRowLike } from "./tzEngineWtf";

export interface DtfBarTheoryTrade {
  /** House (cycle) number. */
  cycle: number;
  entryDate: string;
  entryPrice: number;
  /** "TZ BUY high" (breakout over TZ BUY) or "re-entry" (green candle). */
  entryKind: string;
  /** null while the trade is still open at the last row. */
  exitDate: string | null;
  exitBy: string | null;
  exitPrice: number | null;
  /** Profit / loss in percent (null while open). */
  pct: number | null;
}

const EXITS = new Set(["TZ BUY ENTRY SL", "BAR SL3", "TZ GREEN SL"]);

export function computeDtfBarTheoryTrades(rows: HistoryRowLike[]): DtfBarTheoryTrade[] {
  const days: Day[] = rows
    .filter((r) => r.open !== null && r.high !== null && r.low !== null && r.close !== null)
    .map((r) => ({ date: r.date, o: r.open as number, h: r.high as number, l: r.low as number, c: r.close as number }));
  const engine = new DtfBarTheoryEngine();
  const open = new Map<number, DtfBarTheoryTrade>();
  const trades: DtfBarTheoryTrade[] = [];
  for (let i = 1; i < days.length; i++) {
    const prev = days[i - 1];
    const day = days[i];
    engine.processTagged(prev, day);
    for (const lv of engine.dayLevels) {
      if (lv.text === "TZ BUY ENTRY" && !open.has(lv.seq)) {
        const reentry = lv.reentry === true;
        const t: DtfBarTheoryTrade = {
          cycle: lv.seq,
          entryDate: day.date,
          entryPrice: lv.ref + THRESH,
          entryKind: reentry ? "re-entry" : "TZ BUY high",
          exitDate: null,
          exitBy: null,
          exitPrice: null,
          pct: null,
        };
        open.set(lv.seq, t);
        trades.push(t);
      } else if (EXITS.has(lv.text) && open.has(lv.seq)) {
        const t = open.get(lv.seq)!;
        open.delete(lv.seq);
        t.exitDate = day.date;
        t.exitBy = lv.text;
        t.exitPrice = lv.ref - THRESH;
        t.pct = (t.exitPrice / t.entryPrice - 1) * 100;
      }
    }
  }
  return trades;
}

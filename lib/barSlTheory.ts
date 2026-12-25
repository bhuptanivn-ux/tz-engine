// BAR SL THEORY (user analysis, double RED): the engine option slRules (one
// reactivation of TZ BUY ENTRY / BAR ENTRY / TZ BUY / BAR, TZ BUY SL2 / BAR
// SL2 end the cycle, no REAR, no DORMANT) and trades that exit at BAR SL and
// re-enter at BAR ENTRY (exitAtBarSl). The engine and its helpers are shared
// with DTF BAR THEORY and DTF SINGLE RED THEORY.

import {
  computeDtfBarTheoryEvents,
  computeDtfBarTheoryTaggedEvents,
  type TaggedEvent,
} from "./dtfBarTheory";
import { computeDtfBarTheoryTrades, type DtfBarTheoryTrade } from "./dtfBarTheoryTrades";
import type { HistoryRowLike } from "./tzEngineWtf";

export function computeBarSlTheoryEvents(rows: HistoryRowLike[]): Map<string, string> {
  return computeDtfBarTheoryEvents(rows, { slRules: true });
}

export function computeBarSlTheoryTaggedEvents(rows: HistoryRowLike[]): Map<string, TaggedEvent[]> {
  return computeDtfBarTheoryTaggedEvents(rows, { slRules: true });
}

export function computeBarSlTheoryTrades(rows: HistoryRowLike[]): DtfBarTheoryTrade[] {
  return computeDtfBarTheoryTrades(rows, { exitAtBarSl: true });
}

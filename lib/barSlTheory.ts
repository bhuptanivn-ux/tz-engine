// BAR SL THEORY (user analysis): DTF BAR THEORY with every rule the same,
// except REAR after BAR SL (engine option rearAfterBarSl) and trades that
// exit at BAR SL and re-enter at REAR ENTRY / BAR ENTRY (exitAtBarSl).
// The engine is shared, so any rule change in DTF BAR THEORY applies here too.

import {
  computeDtfBarTheoryEvents,
  computeDtfBarTheoryTaggedEvents,
  type TaggedEvent,
} from "./dtfBarTheory";
import { computeDtfBarTheoryTrades, type DtfBarTheoryTrade } from "./dtfBarTheoryTrades";
import type { HistoryRowLike } from "./tzEngineWtf";

export function computeBarSlTheoryEvents(rows: HistoryRowLike[]): Map<string, string> {
  return computeDtfBarTheoryEvents(rows, { rearAfterBarSl: true });
}

export function computeBarSlTheoryTaggedEvents(rows: HistoryRowLike[]): Map<string, TaggedEvent[]> {
  return computeDtfBarTheoryTaggedEvents(rows, { rearAfterBarSl: true });
}

export function computeBarSlTheoryTrades(rows: HistoryRowLike[]): DtfBarTheoryTrade[] {
  return computeDtfBarTheoryTrades(rows, { exitAtBarSl: true });
}

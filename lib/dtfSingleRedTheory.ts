// DTF SINGLE RED THEORY (user analysis): single RED, then BAR SL THEORY after the
// switch: every cycle starts single RED (engine option singleRed, with
// slRules; trades option singleRed) and moves to double RED (BAR SL THEORY)
// once RED1 -> RED2 completes, never back.
// The engine is shared, so any rule change in DTF BAR THEORY applies here too.

import {
  computeDtfBarTheoryEvents,
  computeDtfBarTheoryTaggedEvents,
  type DtfBarTheoryOptions,
  type TaggedEvent,
} from "./dtfBarTheory";
import { computeDtfBarTheoryTrades, type DtfBarTheoryTrade } from "./dtfBarTheoryTrades";
import type { HistoryRowLike } from "./tzEngineWtf";

const OPTS: DtfBarTheoryOptions = { slRules: true, singleRed: true };

export function computeDtfSingleRedTheoryEvents(rows: HistoryRowLike[]): Map<string, string> {
  return computeDtfBarTheoryEvents(rows, OPTS);
}

export function computeDtfSingleRedTheoryTaggedEvents(rows: HistoryRowLike[]): Map<string, TaggedEvent[]> {
  return computeDtfBarTheoryTaggedEvents(rows, OPTS);
}

export function computeDtfSingleRedTheoryTrades(rows: HistoryRowLike[]): DtfBarTheoryTrade[] {
  return computeDtfBarTheoryTrades(rows, { singleRed: true });
}

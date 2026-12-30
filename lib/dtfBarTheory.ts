// DTF BAR THEORY -- a DTF-only theory built on the SAME event vocabulary as
// lib/dtfBar.ts (TZ GREEN, RED1/RED2, TZ BUY, BAR1 / BAR ENTRY, REAR) but with a
// different hierarchy, defined rule by rule by the user rather than ported
// from the WTF/PRIME TREND rulebook. Kept as its own file per
// DTF_THEORIES_RULEBOOK.md's own convention: a related but structurally
// different theory gets its own file, not a patch onto another one.
// lib/dtfBar.ts itself is untouched by this file.
//
// Terms: a "green candle" is the plain day-over-day breakout (low >= previous
// low, high >= previous high + 0.20, close >= previous high). "Breakout over
// X" is the same test against a level X instead of the previous high. An SL
// of a low Y needs low <= Y - 0.20 and close <= Y.
//
// Rules (user-confirmed; anything still unconfirmed is flagged per day in
// `dayDoubts` so a report can show it):
//
// House: TZ GREEN (green candle) -> RED1 -> RED2 -> TZ BUY (green candle).
//   TZ GREEN SL (SL of TZ GREEN's reference low, TZ GREEN LL lowers it), at
//   any stage, ends the house and every later house: no REAR or any later
//   event. A new TZ GREEN may start. TZ GREEN HH is tracked, not recorded.
// Phase 1 (TZ level), stage 1 = TZ BUY (or REAR A), stage 2 = TZ BUY ENTRY:
//   TZ BUY ENTRY: breakout over TZ BUY's high (or over REAR A's high).
//   Bare TZ BUY SL (no TZ BUY ENTRY yet): TZ BUY again on the next green candle.
//   TZ BUY ENTRY SL, TZ BUY active: TZ BUY ENTRY again on the next green
//     candle, once per TZ BUY; if that reactivated TZ BUY ENTRY hits SL, the
//     cycle ends. TZ BUY ENTRY SL 2 (an SL below the TZ BUY ENTRY SL candle's
//     low): no TZ BUY ENTRY reactivation; the next green candle starts a new
//     cycle unless a first TZ BUY SL comes first (then TZ BUY again). That
//     green candle leaves this cycle DORMANT, not ended: its events are still
//     shown, a TZ BUY reactivation makes it active again, and it ends when a
//     later cycle reaches TZ BUY ENTRY (or by TZ BUY SL 2 / TZ GREEN SL).
//     Meanwhile every new high above the highest high since the earlier TZ
//     BUY ENTRY is INVALID TZ BUY ENTRY HH.
//   TZ BUY reactivation after a TZ BUY SL (after TZ BUY ENTRY) happens once;
//     a bare TZ BUY SL of the reactivated TZ BUY repeats freely, but a TZ BUY
//     SL after its TZ BUY ENTRY ends the cycle. Same candle: TZ BUY SL wins
//     over TZ BUY ENTRY SL 2.
//   TZ BUY SL after TZ BUY ENTRY (TZ BUY ENTRY SL included): the next green
//     candle is TZ BUY again (same house) unless TZ BUY SL 2 (a decisive close
//     below the TZ BUY SL candle's low, moved down by TZ BUY SL LL) confirms
//     first. TZ BUY SL 2 starts the race: this house's REAR A above that
//     highest high, then REAR ENTRY above REAR A's high (REAR A then acts as
//     TZ BUY). A REAR A SL before its REAR ENTRY: the next REAR must clear
//     that REAR's running high.
//   RED2 arms BAR1 only while TZ BUY ENTRY is active.
// BAR level (only while TZ BUY ENTRY is active). RED1 -> RED2 -> BAR1 (green
//   candle) -> BAR ENTRY (above BAR1's high), in a loop; the previous BAR
//   ENTRY stays live until the next BAR ENTRY. While BAR1 is bare, RED1 / RED2
//   are not sought. Bare BAR1 SL: BAR1 again on the next green candle.
//   BAR ENTRY SL, BAR still active: BAR ENTRY again on the next green candle;
//     if a RED2 has completed (before, on or after the SL day), the next green
//     candle is a new BAR1 instead (BAR 2 of a new cycle, ending the earlier),
//     and the earlier BAR can no longer re-enter BAR ENTRY.
//   BAR SL (of a BAR that reached BAR ENTRY; BAR ENTRY SL included): from the
//     anchor BAR1's low. No REAR. The BAR SL candle sets a BAR SL level: its
//     low (BAR SL LL lowers it) for BAR SL 2, its high as the running high
//     for INVALID BAR SL (H >= running high + 0.20, C >= running high;
//     hidden; once per BAR SL). Before INVALID BAR SL, a decisive close below
//     the low is BAR SL 2. After it, an SL below the low is BAR SL again
//     (reactivation: a new BAR SL candle). The level is dead after INVALID
//     BAR SL AND a newer BAR -> BAR ENTRY, in either order. Several levels
//     can be live. After BAR SL (and BAR SL again) the next green candle is
//     BAR (shown).
//   BAR SL 2: the next green candle is BAR. No
//     INVALID on BAR SL 2. BAR SL 3 (a decisive close below the BAR SL 2
//     candle's low, BAR SL2 LL lowers it) stays possible until a new BAR ->
//     BAR ENTRY confirms with RED1 -> RED2 since the previous BAR ENTRY; that
//     is a new BAR cycle, and BAR SL -> BAR SL 2 must form again below it.
//   BAR SL 3: the race -- REAR B above BAR ENTRY's running high, then REAR
//     ENTRY above that REAR. Until then no new BAR1 and the RED gate pauses.
//   REAR (A or B) is the lineage's reactivation stage 1; there is no REAR SL
//     2. Bare REAR SL: REAR again above that REAR's running high. REAR SL
//     after the ENTRY above it: REAR again above that ENTRY's reference high
//     (TZ BUY ENTRY for REAR A, BAR ENTRY for REAR B), back in the race.
//   A TZ BUY ENTRY SL during that race drops REAR B; the race goes on while
//     TZ BUY is active (TZ BUY ENTRY again on the next green candle). TZ BUY
//     SL as well: the TZ BUY SL race (REAR A).
// For now (REAR_RACE off): the REAR theory below is stored but not executed.
//   TZ BUY SL 2 and BAR SL 3 end the cycle, with no race, and a new cycle may
//   start. With REAR_RACE on:
// Race (after TZ BUY SL 2 or BAR SL 3). This house wins at its 1st BAR ENTRY
//   after REAR ENTRY (REAR -> REAR ENTRY -> RED1 -> RED2 -> BAR -> BAR
//   ENTRY). The new house wins at its BAR ENTRY after its TZ BUY ENTRY. The new house is
//   shown while the race is open. This house first (or the same day): the
//   new house terminates. The new house first: this house goes dormant (keeps
//   running in the background, nothing shown; its REAR level only ratchets
//   up with every new high).

import { THRESH, EPS, type Day, type HistoryRowLike } from "./tzEngineWtf";

/** REAR theory switch (user, for now: off). Off: the REAR logic is stored but
 * not executed anywhere (front end or back end): TZ BUY SL 2 and BAR SL 3
 * end the cycle, and a new cycle may start. On: the REAR / REAR ENTRY race
 * decides between the cycles. */
const REAR_RACE = false;

function breaksRef(prev: Day, cur: Day, ref: number): boolean {
  return cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref;
}

/** The green candle: TZ GREEN / TZ BUY / BAR1 / REAR C all use it. */
function green(prev: Day, cur: Day): boolean {
  return breaksRef(prev, cur, prev.h);
}

/** TZ GREEN, TZ BUY, TZ BUY ENTRY, BAR and BAR ENTRY also need the high at
 * least 0.20 above today's open, so a flat candle (O = H = L = C) is never
 * one of them (user-confirmed). SL tests are not affected. */
function openOk(cur: Day): boolean {
  return cur.h - cur.o >= THRESH - EPS;
}

function greenTz(prev: Day, cur: Day): boolean {
  return green(prev, cur) && openOk(cur);
}

/** BAR ENTRY ("BAR ENTRY(n)"), or BAR 2 of a new BAR cycle ("BAR 2(n)"). */
function isBarEntryEvent(text: string): boolean {
  return /^(BAR ENTRY|BAR 2)\(/.test(text);
}

function isRed1(prev: Day, cur: Day): boolean {
  return cur.h <= prev.h && cur.l < prev.l && prev.l - cur.l >= THRESH - EPS && cur.c <= prev.l;
}

/** slRules (user rule): a flat candle (open = high = low = close) is never an
 * SL -- not TZ BUY / ENTRY / BAR / SL2 / BAR SL again / TZ GREEN SL. */
function slHit(cur: Day, refLow: number): boolean {
  return !(cur.h - cur.l < EPS) && isSl(cur, refLow);
}

function isSl(cur: Day, refLow: number): boolean {
  return cur.l <= refLow && refLow - cur.l >= THRESH - EPS && cur.c <= refLow + EPS;
}

/** SL extension (user rule, TZ ENGINE): once LL has lowered an ENTRY's SL
 * (TZ BUY ENTRY, BAR ENTRY, REAR ENTRY) 4% or more below its original SL --
 * today's low included -- the SL is tested against the original SL again: low
 * <= original - 0.20 and close <= original is the ENTRY SL (exit at the
 * original SL). Below 4% the lowered SL applies as before. Not for BAR SL,
 * REAR SL or TZ GREEN SL. */
const SL_EXTENSION = 0.04;
function entrySlLevel(t: Tier, cur: Day): number {
  const low = cur.l < t.refLow ? cur.l : t.refLow;
  return t.origLow - low >= SL_EXTENSION * t.origLow - EPS ? t.origLow : t.refLow;
}

/** BAR SL after BAR ENTRY SL (user rule): once the BAR's BAR ENTRY SL has
 * fired (on an earlier day), BAR SL follows the same 4% rule: BAR1's low as it
 * stood when BAR ENTRY first formed is the original BAR SL, and once LL has
 * lowered it 4% or more (today's low included) BAR SL is tested against that
 * original low. Not before BAR ENTRY SL, for a bare BAR1, REAR B or the BAR
 * SL 2 race. */
function barSlLevel(lin: BarLineage, cur: Day): number {
  if (lin.barSl !== null) return lin.barSl.refLow;
  const o = lin.slOrig;
  if (o === null || lin.rearStage || lin.bar2 === null || !lin.bar2.sl) return lin.refLow;
  const low = cur.l < lin.refLow ? cur.l : lin.refLow;
  return o - low >= SL_EXTENSION * o - EPS ? o : lin.refLow;
}

function quietLl(cur: Day, refLow: number): number | null {
  if (cur.l >= refLow) return null;
  const gap = refLow - cur.l;
  if ((gap >= THRESH - EPS && cur.c > refLow + EPS) || gap < THRESH - EPS) return cur.l;
  return null;
}

// ---------------------------------------------------------------------
// State
// ---------------------------------------------------------------------

/** A level pair with an SL flag: stage 2 tiers and the REARs. */
export class Tier {
  sl = false;
  /** The reference low the tier started with (its original SL). */
  readonly origLow: number;
  constructor(public refHigh: number, public refLow: number) {
    this.origLow = refLow;
  }
}

export class Red {
  active = true;
  /** singleRed: this RED1 arms the next green candle (TZ BUY / BAR). The
   * green candle that uses it or an ENTRY disarms it; it stays alive for
   * RED1 -> RED2 until its INVALID RED1. */
  armed = true;
  constructor(public refHigh: number, public refLow: number) {}
}

/** Waiting for a REAR (A or B) above `target`. */
export class RearSeek {
  rear: Tier | null = null; // formed, stage 2 not yet re-formed above it
  constructor(
    public target: number,
    public afterRearSl: boolean,
    /** The ENTRY whose running high `target` follows (TZ BUY ENTRY / REAR ENTRY). */
    public entryName = "TZ BUY ENTRY",
  ) {}
}

/** BAR level: stage 1 (BAR1 or REAR B) + stage 2 (BAR ENTRY). */
export class BarLineage {
  bar2: Tier | null = null;
  /** BAR ENTRY's running reference high since this lineage's first BAR
   * ENTRY (BAR ENTRY HH, INVALID BAR ENTRY HH, re-formed BAR ENTRYs). */
  barTop = 0;
  /** The BAR SL candle behind a BAR SL 2 race (cleared when REAR B takes
   * over as BAR1). */
  barSl: Tier | null = null;
  /** In a BAR SL 2 race (cleared when BAR ENTRY re-forms above REAR B). */
  barSlLive = false;
  /** BAR SL 2 has fired (opens the race). */
  sl2 = false;
  /** BAR ENTRY SL + RED2: no BAR ENTRY again for this BAR (user-confirmed);
   * only the new BAR1 -> BAR ENTRY counts. */
  noReentry = false;
  /** Stage 1 is REAR B (BAR ENTRY formed above it after BAR SL 2): its SL is
   * REAR B SL, and REAR B reactivates above BAR ENTRY's reference high. */
  rearStage = false;
  /** The ENTRY whose running high the race REAR must clear (after BAR SL 2:
   * BAR ENTRY; after REAR B SL behind its REAR ENTRY: REAR ENTRY). */
  seekEntry = "BAR ENTRY";
  /** The REAR waiting for BAR ENTRY to re-form above it. */
  rear: Tier | null = null;
  /** After a REAR SL: the earlier REAR's running high the next REAR must clear. */
  rearHigh: number | null = null;
  /** BAR1's low when BAR ENTRY first formed: the original BAR SL (4% rule). */
  slOrig: number | null = null;
  constructor(public label: string, public refHigh: number, public refLow: number) {}
}

/** A BAR SL level: the BAR SL candle's low (BAR SL LL lowers it) for BAR SL
 * 2, and its high as the running high for INVALID BAR SL. */
export class BarSlLevel {
  /** INVALID BAR SL has occurred (once per BAR SL): no BAR SL 2 from it; an
   * SL below its low is BAR SL again (reactivation). */
  invalid = false;
  /** A newer BAR -> BAR ENTRY has confirmed. With `invalid`
   * the level (the earlier lineage) is dead. */
  newerEntry = false;
  /** BAR SL 2 candle (BAR SL2 LL lowers its low): BAR SL 3 is a decisive
   * close below it. No INVALID on BAR SL 2. */
  sl2: Tier | null = null;
  constructor(
    public label: string,
    public refHigh: number,
    public refLow: number,
    /** BAR ENTRY's running high (the race REAR after BAR SL 3 must clear it). */
    public barTop: number,
  ) {}
}

/** Stage 1 at the TZ level: TZ BUY, or REAR A (the race REAR after TZ BUY
 * SL, once TZ BUY ENTRY has formed above it; it then acts as TZ BUY). */
export class Stage1 {
  alive = true;
  constructor(public kind: "TZ BUY" | "REAR A", public refHigh: number, public refLow: number) {}
}

/** TZ level of a house: stage 1 (TZ BUY / REAR A) + stage 2 (TZ BUY ENTRY),
 * plus the RED gate and BAR stage under TZ BUY ENTRY. */
export class TzLevel {
  s1: Stage1;
  /** A bare TZ BUY SL (no TZ BUY ENTRY yet): TZ BUY again on the next green
   * candle. */
  bareSl = false;
  /** The one TZ BUY reactivation after a TZ BUY SL (after TZ BUY ENTRY) is used. */
  buyReactUsed = false;
  /** The one TZ BUY ENTRY reactivation after a TZ BUY ENTRY SL is used (per TZ BUY). */
  entryReactUsed = false;
  /** TZ BUY ENTRY SL candle (LL lowers its low): TZ BUY ENTRY SL 2 is an SL below it. */
  entrySlRef: Tier | null = null;
  /** TZ BUY ENTRY SL 2 has confirmed: no TZ BUY ENTRY reactivation. The next
   * green candle starts a new cycle, unless a first TZ BUY SL comes first. */
  entrySl2 = false;
  /** TZ BUY SL after TZ BUY ENTRY: the SL candle (TZ BUY SL LL lowers its
   * low). The next green candle is TZ BUY again (same house); TZ BUY SL 2 (a
   * decisive close below it) brings REAR A and the race. */
  buySl: Tier | null = null;
  entry: Tier | null = null;
  /** Highest high since the earlier TZ BUY ENTRY (INVALID TZ BUY ENTRY HH
   * raises it): the race REAR after TZ BUY SL must clear it. */
  entryTop = 0;
  seek: RearSeek | null = null;
  red: Red | null = null;
  redSeek = false;
  barPending = false;
  barLineages: BarLineage[] = [];
  barGen = 0;
  barDeadLabels = new Set<number>();
  barEntryEver = false;
  /** Live BAR SL levels (BAR SL 2 / BAR SL 3 / INVALID BAR SL). */
  barSlLevels: BarSlLevel[] = [];
  /** A RED2 has completed since the last BAR ENTRY: the next BAR -> BAR
   * ENTRY closes the door on BAR SL 3 below an earlier BAR SL 2. */
  red2SinceEntry = false;
  /** SAR reference: the low of the latest RED2 of the RED gate (LL lowers
   * it). SAR is a decisive close below it, until the new BAR -> BAR ENTRY
   * confirms (user-confirmed). */
  sarRef: number | null = null;
  /** rearAfterBarSl: the next green candle after BAR SL / BAR SL 2 decides
   * REAR (RED2 not done) or BAR (RED2 done); `slLabel` labels that REAR. */
  slPending = false;
  slLabel = "";
  rearC: RearAfterSl | null = null;
  constructor(refHigh: number, refLow: number) {
    this.s1 = new Stage1("TZ BUY", refHigh, refLow);
  }

  resetBarStage(): void {
    this.red = null;
    this.redSeek = false;
    this.barPending = false;
    this.barLineages = [];
    this.barEntryEver = false;
    this.barSlLevels = [];
    this.red2SinceEntry = false;
    this.slPending = false;
    this.rearC = null;
  }

  /** BAR is not considered while TZ BUY ENTRY is not active. */
  endBarStage(): void {
    this.barLineages = [];
    this.barPending = false;
    this.barEntryEver = false;
    this.barSlLevels = [];
    this.red2SinceEntry = false;
    this.slPending = false;
    this.rearC = null;
  }
}

/** An open race (after TZ BUY SL or BAR SL 2): the first house to reach
 * BAR ENTRY after a BAR wins. */
export class Race {
  open = true;
  /** "TZ": started by TZ BUY SL 2 (or REAR A SL); "BAR": by BAR SL 3 (or
   * REAR B SL). Both are decided at BAR ENTRY (user-confirmed). */
  constructor(public kind: "TZ" | "BAR") {}
}

/** One house: TZ GREEN -> ... */
export class Cycle {
  active = true;
  red: Red | null = null;
  tz: TzLevel | null = null;
  race: Race | null = null;
  /** Set on the day TZ GREEN SL ends this cycle (every later cycle ends too). */
  greenSlToday = false;
  /** Lost a race: keeps running in the background, nothing of it is shown. */
  dormant = false;
  /** DORMANT after TZ BUY ENTRY SL 2 (user-confirmed): a green candle came
   * while TZ BUY is still active. The cycle keeps running and its events are
   * shown, but it does not stop a new cycle from starting. A TZ BUY
   * reactivation (after its first TZ BUY SL) makes it active again. It ends
   * when a later cycle reaches TZ BUY ENTRY, or by its own rules (TZ BUY SL 2,
   * TZ GREEN SL, TZ BUY SL of the reactivated TZ BUY). */
  parked = false;
  /** slRules (double RED): the reactivated TZ BUY hit SL after its TZ BUY
   * ENTRY: the cycle no longer stops a new cycle (it still waits for RED1 ->
   * RED2 -> BAR); a new TZ GREEN ends it. A BAR1 makes it blocking again. */
  yields = false;
  /** slRules: the TZ level (TZ BUY, TZ BUY ENTRY, BARs). */
  stz: SlTz | null = null;
  /** singleRed: the cycle is still single RED (until RED1 -> RED2). */
  single = false;
  /** singleRed: TZ BUY SL2 / BAR SL2 confirmed: no more single-RED events;
   * the cycle waits for RED1 -> RED2 (the switch) or TZ GREEN SL. */
  dead = false;
  /** singleRed: BAR numbers used before the switch (numbering continues). */
  barGenCarry = 0;
  /** singleRed: a TZ BUY has formed in this cycle. */
  hadTz = false;
  /** singleRed: the live RED1s -- the earlier one and any nested RED1. Each
   * lives until its INVALID RED1; a RED2 of any of them is the switch. */
  sreds: Red[] = [];
  constructor(public seq: number, public refHigh: number, public refLow: number) {}
}

/** slRules: one BAR (BAR1 + BAR ENTRY). */
export class SlBar {
  entry: Tier | null = null;
  /** The one BAR ENTRY reactivation after BAR ENTRY SL is used. */
  entryReact = false;
  /** BAR ENTRY SL candle: BAR ENTRY SL2 is an SL below its low. */
  entrySlRef: Tier | null = null;
  /** BAR ENTRY cannot come back (BAR ENTRY SL2, or the reactivated one hit SL). */
  entryDone = false;
  /** A newer BAR1 formed after this BAR's BAR ENTRY SL: no reactivation. */
  noReentry = false;
  /** BAR ENTRY SL has fired at least once (4% rule on BAR SL, double RED). */
  entrySlFired = false;
  /** BAR1's low when BAR ENTRY first formed: the original BAR SL (4% rule). */
  slOrig: number | null = null;
  /** BAR1's low when it formed: the original bare BAR SL (single RED 4% rule). */
  readonly origLow: number;
  constructor(
    public label: string,
    public refHigh: number,
    public refLow: number,
    /** The BAR reactivated after a BAR SL (its own BAR SL allows no more). */
    public react: boolean,
  ) {
    this.origLow = refLow;
  }
}

/** slRules: a BAR SL level -- the BAR SL candle's low (LL lowers it) for BAR
 * SL2 / BAR SL again, and its high as the running high for INVALID BAR SL. */
export class SlLevel {
  /** INVALID BAR SL (hidden): high >= running high + 0.20 and close >= it. */
  invalid = false;
  /** A BAR ENTRY formed after this level: with `invalid`, the level is dead. */
  newerEntry = false;
  /** 1 = a BAR SL candle (BAR SL2 below it), 2 = a BAR SL2 candle (BAR SL3
   * below it ends the cycle). */
  stage = 1;
  constructor(public label: string, public refHigh: number, public refLow: number) {}
}

/** slRules: the TZ level of a cycle. */
export class SlTz {
  s1: Stage1;
  /** Bare TZ BUY SL: TZ BUY again on the next green candle. */
  bareSl = false;
  entry: Tier | null = null;
  /** The one TZ BUY ENTRY reactivation after TZ BUY ENTRY SL is used. */
  entryReact = false;
  /** TZ BUY ENTRY SL candle: TZ BUY ENTRY SL2 is an SL below its low. */
  entrySlRef: Tier | null = null;
  /** TZ BUY ENTRY cannot come back (SL2, or the reactivated one hit SL). */
  entryDone = false;
  /** TZ BUY SL after TZ BUY ENTRY: the SL candle (TZ BUY SL2 below its low). */
  buySl: Tier | null = null;
  /** TZ BUY reactivations after TZ BUY SL (double RED: one). */
  buyReact = 0;
  /** Double RED: the reactivated TZ BUY hit SL: BAR only, after RED1 -> RED2. */
  noTzBuy = false;
  bars: SlBar[] = [];
  barGen = 0;
  /** Bare BAR SL: BAR again on the next green candle (same label). */
  barFree: { label: string; react: boolean } | null = null;
  /** After BAR SL (after BAR ENTRY) / BAR SL again: BAR on the next green
   * candle when `react` (the one reactivation), until the next BAR. */
  barSlWait: { label: string; react: boolean } | null = null;
  /** Live BAR SL levels (BAR SL candles): BAR SL2 / INVALID BAR SL / BAR SL
   * again, as in the earlier BAR SL THEORY. */
  slLevels: SlLevel[] = [];
  /** Double RED: the RED gate after an ENTRY, and RED2 done (arms BAR1). */
  redSeek = false;
  red: Red | null = null;
  red2 = false;
  sarRef: number | null = null;
  constructor(refHigh: number, refLow: number) {
    this.s1 = new Stage1("TZ BUY", refHigh, refLow);
  }

  /** TZ BUY ENTRY SL / TZ BUY SL / a new TZ BUY: the BAR stage restarts.
   * The BAR SL candle (BAR SL2) stays live until the next TZ BUY / BAR. */
  dropBars(newTzBuy = false): void {
    this.bars = [];
    this.barFree = null;
    if (newTzBuy) {
      this.barSlWait = null;
      this.slLevels = [];
    }
    this.redSeek = false;
    this.red = null;
    this.red2 = false;
  }
}

/** One event, attributed to the house (Cycle.seq) that produced it. */
export interface TaggedEvent {
  seq: number;
  text: string;
}

// ---------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------

/** Analysis options (the default engine uses none). */
export interface DtfBarTheoryOptions {
  /** REAR after BAR SL (user analysis): after a BAR SL (after BAR -> BAR
   * ENTRY), a reactivated BAR SL or BAR SL 2, the next green candle is REAR
   * if RED1 -> RED2 has not completed since the last BAR ENTRY (on or before
   * the SL day, or after it before that green candle), else BAR as usual.
   *   REAR ENTRY: breakout over REAR's running high. The RED gate keeps
   *     running (REAR ENTRY does not reset it); once RED2 completes, the next
   *     green candle is BAR -> BAR ENTRY.
   *   Bare REAR SL (below REAR's low): REAR again on the next green candle.
   *   After REAR ENTRY the SL is still REAR's low (REAR SL); REAR ENTRY SL
   *     (below REAR ENTRY's low) alone: REAR ENTRY again on the next green
   *     candle.
   *   BAR SL levels keep running as usual (INVALID BAR SL, reactivated BAR SL,
   *     BAR SL 2, BAR SL 3); each BAR SL / BAR SL 2 drops the REAR and the
   *     next green candle is REAR again (or BAR after RED2).
   *   Assumed: after RED2, a REAR without REAR ENTRY is dropped, and a REAR
   *     with REAR ENTRY makes no REAR ENTRY re-entry; it stays live for REAR SL
   *     until the new BAR -> BAR ENTRY. */
  rearAfterBarSl?: boolean;
  /** BAR SL THEORY (user, Dec 2026; double RED) -- also the double-RED part
   * of DTF SINGLE RED THEORY. Its own path through the engine; DTF BAR
   * THEORY is not affected. Same TZ GREEN / RED1 -> RED2 / TZ BUY / BAR
   * vocabulary, but:
   *   TZ BUY ENTRY SL / BAR ENTRY SL: the ENTRY again on the next green
   *     candle, once. ENTRY SL2 (an SL below the ENTRY SL candle's low) or
   *     the reactivated ENTRY hitting SL: no more; wait for RED1 -> RED2
   *     (then BAR -> BAR ENTRY, even with TZ BUY ENTRY SL'd) or TZ BUY SL /
   *     BAR SL. A RED2 after BAR ENTRY SL: the next green candle is a new BAR1.
   *   TZ BUY SL / BAR SL (after their ENTRY): an exit; TZ BUY / BAR again on
   *     the next green candle, once. The reactivated one hitting SL: wait for
   *     RED1 -> RED2, then BAR (not TZ BUY); after the reactivated TZ BUY SL
   *     a new cycle may start meanwhile, and its TZ GREEN ends this one.
   *   TZ BUY SL2 (an SL below the TZ BUY SL candle's low, until the next TZ
   *     BUY) / BAR SL2 (below a live BAR SL level without INVALID BAR SL):
   *     the cycle ends; a new cycle starts with TZ GREEN.
   *   BAR SL levels (the BAR SL candle; LL lowers its low): INVALID BAR SL
   *     (hidden, once per level); after it an SL below the low is BAR SL
   *     again (an exit, a new level, BAR on the next green candle). A level
   *     is dead after INVALID BAR SL and a newer BAR ENTRY (either order).
   *   BAR ENTRY SL is the exit of a trade opened at BAR ENTRY (re-entries and
   *     BAR ENTRY reactivations included); its level is always recorded.
   *   4% rule: on the ENTRY SLs only (not on BAR SL).
   *   SL order on a day: BAR SL levels, BAR SL, then TZ BUY ENTRY SL / TZ BUY
   *     SL, then TZ GREEN SL (all shown). A flat candle is never an SL.
   *   Bare TZ BUY SL / bare BAR SL: TZ BUY / BAR again on the next green
   *     candle. While a BAR1 is bare no other BAR forms (only its BAR ENTRY).
   *   No REAR, no DORMANT, no BAR SL3. */
  slRules?: boolean;
  /** DTF SINGLE RED THEORY (with slRules): every cycle starts single RED and
   * can switch to double RED (slRules) once, never back.
   *   RED1s: a RED1 stays alive until its INVALID RED1 (any later day); a
   *     RED1 candle while one is alive is a nested RED1. A RED2 of any live
   *     RED1 is the switch: an exit ("RED2 EXIT" at that RED1's low), and the
   *     cycle restarts at TZ BUY as double RED.
   *   A RED1 arms one green candle: TZ BUY (no TZ level yet) or a new BAR1
   *     (TZ BUY ENTRY active, no bare BAR1), even if that candle also
   *     invalidates it. TZ BUY ENTRY / BAR ENTRY disarm the RED1s before them.
   *   TZ BUY ENTRY SL: once again on the next green candle; then (or after
   *     TZ BUY ENTRY SL2) only TZ BUY SL -> TZ BUY or the switch. TZ BUY SL:
   *     TZ BUY again on the next green candle, no limit, until TZ BUY SL2.
   *   BAR ENTRY SL: once again on the next green candle, unless a RED1 arms a
   *     new BAR1; then (or after BAR ENTRY SL2) a RED1 for a new BAR, or BAR
   *     SL. BAR SL: an exit; BAR again on the next green candle, once; then
   *     a RED1 is needed. Bare BAR SL: an exit; BAR again on the next green
   *     candle (any number of times). The 4% rule covers the bare BAR SL
   *     (not BAR SL after BAR ENTRY). No SAR.
   *   TZ BUY SL2 / BAR SL2: no more single-RED events; the cycle waits for
   *     the switch or TZ GREEN SL (the only end of a single-RED cycle). */
  singleRed?: boolean;
}

/** The REAR after BAR SL (DtfBarTheoryOptions.rearAfterBarSl). */
export class RearAfterSl {
  entry: Tier | null = null;
  constructor(public label: string, public rear: Tier) {}
}

export class DtfBarTheoryEngine {
  cycles: Cycle[] = [];
  /** Defaults the day's events relied on (keyed by house seq). */
  dayDoubts: { seq: number; doubt: string }[] = [];
  /** The day's hidden (back-end) events (INVALID BAR SL). */
  dayHidden: TaggedEvent[] = [];
  /** The day's trade levels: TZ BUY ENTRY with its trigger (the reference
   * high it broke), and TZ BUY ENTRY SL / BAR SL3 / TZ GREEN SL with the
   * reference low they broke (used by lib/dtfBarTheoryTrades.ts). */
  dayLevels: { seq: number; text: string; ref: number; reentry?: boolean }[] = [];
  // Levels also recorded: BAR ENTRY / BAR 2 (BAR1's high), REAR ENTRY (REAR's
  // high, or the previous high for a re-entry), BAR SL, BAR SL2, REAR ENTRY SL,
  // REAR SL.
  private seq = 0;
  private cur: Cycle | null = null;
  private readonly rearAfterBarSl: boolean;
  private readonly slRules: boolean;
  private readonly singleRed: boolean;
  /** singleRed: today is a green candle after an armed RED1. */
  private redArm = false;
  /** singleRed: the RED1 that formed today. */
  private newRed: Red | null = null;

  constructor(opts: DtfBarTheoryOptions = {}) {
    this.rearAfterBarSl = opts.rearAfterBarSl === true;
    this.slRules = opts.slRules === true;
    this.singleRed = this.slRules && opts.singleRed === true;
  }

  /** After a BAR SL / BAR SL 2: BAR on the next green candle, or (with
   * rearAfterBarSl) that candle decides REAR or BAR. */
  private afterBarSl(tz: TzLevel, label: string): void {
    if (this.rearAfterBarSl) {
      tz.barPending = false;
      tz.slPending = true;
      tz.slLabel = label;
      tz.rearC = null;
    } else {
      tz.barPending = true;
    }
  }

  process(prev: Day, cur: Day): string[] {
    return this.processTagged(prev, cur).map((e) => e.text);
  }

  processTagged(prev: Day, cur: Day): TaggedEvent[] {
    this.dayDoubts = [];
    this.dayHidden = [];
    this.dayLevels = [];
    const byCycle = new Map<Cycle, string[]>();
    for (const c of this.cycles) c.greenSlToday = false;
    for (const cyc of this.cycles) {
      if (!cyc.active) continue;
      this.cur = cyc;
      cyc.greenSlToday = false;
      byCycle.set(cyc, this.evalHouse(cyc, prev, cur));
    }
    // TZ GREEN SL ends that cycle and every later cycle (user-confirmed).
    for (const g of this.cycles) {
      if (!g.greenSlToday) continue;
      for (const c of this.cycles) {
        if (c.seq <= g.seq || !c.active) continue;
        c.active = false;
        byCycle.delete(c);
      }
    }

    // Races (after TZ BUY SL or BAR SL 2): they continue until a house reaches
    // BAR ENTRY after a BAR (REAR -> REAR ENTRY -> RED1 -> RED2 -> BAR -> BAR
    // ENTRY for this house; ... -> TZ BUY ENTRY -> RED1 -> RED2 -> BAR -> BAR
    // ENTRY for the new one) (user-confirmed). This house first, or on the
    // same day: the new house terminates. The new house first: this house
    // goes dormant (keeps running in the background, nothing shown).
    // A DORMANT cycle (after TZ BUY ENTRY SL 2) ends when a later cycle
    // reaches TZ BUY ENTRY (user-confirmed).
    for (const c of this.cycles) {
      if (!c.active || !(byCycle.get(c) ?? []).includes("TZ BUY ENTRY")) continue;
      for (const old of this.cycles) if (old.seq < c.seq && old.active && old.parked) old.active = false;
    }

    const barEntryToday = (c: Cycle) => (byCycle.get(c) ?? []).some(isBarEntryEvent);
    for (const old of this.cycles) {
      if (!old.active || old.dormant || !old.race?.open) continue;
      const younger = this.cycles.filter((c) => c.seq > old.seq && c.active && !c.dormant);
      if (barEntryToday(old)) {
        old.race.open = false;
        for (const c of younger) {
          c.active = false;
          byCycle.delete(c);
        }
      } else if (younger.some(barEntryToday)) {
        old.race.open = false;
        old.dormant = true;
      }
    }

    const ev: TaggedEvent[] = [];
    for (const [cyc, texts] of byCycle) {
      if (cyc.dormant) continue; // dormant: nothing of it is shown
      for (const text of texts) ev.push({ seq: cyc.seq, text });
    }
    // A dormant house shows nothing, not even its back-end (hidden) events; a
    // house terminated today by a race shows nothing either.
    const silent = (seq: number) => {
      const c = this.cycles.find((x) => x.seq === seq);
      return c === undefined || c.dormant || !byCycle.has(c);
    };
    this.dayDoubts = this.dayDoubts.filter((d) => !silent(d.seq));
    this.dayHidden = this.dayHidden.filter((d) => !silent(d.seq));

    // A new house may start when no shown house is live outside an open race.
    const blocking = this.cycles.some((c) => c.active && !c.dormant && !c.parked && !c.yields && !c.race?.open);
    if (!blocking && greenTz(prev, cur)) {
      this.seq += 1;
      const fresh = new Cycle(this.seq, cur.h, cur.l);
      fresh.single = this.singleRed;
      // slRules: a yielding cycle ends when the new cycle starts.
      for (const c of this.cycles) if (c.active && c.yields) c.active = false;
      this.cycles.push(fresh);
      ev.push({ seq: fresh.seq, text: "TZ GREEN" });
    }
    return ev;
  }

  private level(text: string, ref: number, reentry = false): void {
    if (this.cur !== null) this.dayLevels.push({ seq: this.cur.seq, text, ref, reentry });
  }

  private hidden(text: string): void {
    if (this.cur !== null) this.dayHidden.push({ seq: this.cur.seq, text });
  }

  private doubt(text: string): void {
    if (this.cur !== null) this.dayDoubts.push({ seq: this.cur.seq, doubt: text });
  }

  private openRace(cyc: Cycle, kind: "TZ" | "BAR"): void {
    if (!REAR_RACE) {
      // REAR theory stored, not executed (user): the cycle ends here (today's
      // TZ BUY SL 2 / BAR SL 3 is still shown), and a new cycle may start.
      cyc.active = false;
      return;
    }
    if (cyc.race === null || !cyc.race.open) cyc.race = new Race(kind);
  }


  // -----------------------------------------------------------------
  private evalHouse(cyc: Cycle, prev: Day, cur: Day): string[] {
    if (this.slRules) return this.evalHouseSl(cyc, prev, cur);
    const ev: string[] = [];
    const tz = cyc.tz;
    if (cur.h > cyc.refHigh) cyc.refHigh = cur.h; // TZ GREEN HH: not recorded
    // The live RED1 is evaluated first, so a RED2 on the TZ GREEN SL candle
    // counts (TZ GREEN SL after RED2 does not end the house).
    let redEv: string[] | null = null;
    if (tz === null && cyc.red !== null && cyc.red.active) {
      redEv = this.evalRed(cyc.red, prev, cur);
      if (redEv.includes("INVALID RED1")) cyc.red = null;
    }
    // TZ GREEN SL at any stage ends this cycle and every later cycle: no REAR
    // or any later event; a new cycle may start (user-confirmed).
    if (isSl(cur, cyc.refLow)) {
      cyc.active = false;
      cyc.greenSlToday = true;
      this.level("TZ GREEN SL", cyc.refLow);
      return ["TZ GREEN SL"];
    }
    const low = quietLl(cur, cyc.refLow);
    if (low !== null) {
      cyc.refLow = low;
      if (tz === null || !tz.s1.alive) ev.push("TZ GREEN LL");
    }

    if (tz === null) {
      if (redEv !== null) {
        ev.push(...redEv); // the live RED1, evaluated above
      } else if (cyc.red === null) {
        if (isRed1(prev, cur)) {
          cyc.red = new Red(cur.h, cur.l);
          ev.push("RED1");
        }
      } else if (greenTz(prev, cur)) {
        cyc.tz = new TzLevel(cur.h, cur.l);
        ev.push("TZ BUY");
      }
      return ev;
    }

    ev.push(...this.evalTz(cyc, tz, prev, cur));
    return ev;
  }

  // -----------------------------------------------------------------
  private evalRed(red: Red, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    // slRules (user rule): a flat candle (O = H = L = C) is never RED1 /
    // RED2 / INVALID RED1, and does not move the RED1 levels.
    if (this.slRules && cur.h - cur.l < EPS) return ev;
    if (cur.h > red.refHigh && cur.h - red.refHigh >= THRESH - EPS && cur.c >= red.refHigh) {
      red.active = false;
      return ["INVALID RED1"];
    }
    if (cur.h > red.refHigh) {
      red.refHigh = cur.h;
      ev.push("RED1 HH");
    }
    if (cur.l < red.refLow) {
      if (cur.h <= prev.h && red.refLow - cur.l >= THRESH - EPS && cur.c <= red.refLow + EPS) {
        red.active = false;
        ev.push("RED2");
      } else {
        red.refLow = cur.l;
        ev.push("RED1 LL");
      }
    }
    return ev;
  }

  private evalRedGate(tz: TzLevel, prev: Day, cur: Day): string[] {
    if (!tz.redSeek) return [];
    if (tz.red === null) {
      if (isRed1(prev, cur)) {
        tz.red = new Red(cur.h, cur.l);
        return ["RED1"];
      }
      return [];
    }
    const r = this.evalRed(tz.red, prev, cur);
    if (r.includes("RED2")) {
      // RED2 arms BAR1 only while TZ BUY ENTRY is active (user-confirmed).
      tz.red2SinceEntry = true;
      tz.sarRef = cur.l; // SAR armed at this RED2's low
      if (tz.entry !== null && !tz.entry.sl) tz.barPending = true;
      tz.redSeek = false;
      tz.red = null;
    } else if (r.includes("INVALID RED1")) {
      tz.red = null;
    }
    return r;
  }

  // -----------------------------------------------------------------
  /** HH/LL/SL of a REAR (A, B or C) still waiting for its stage 2. */
  private evalRearTier(r: Tier, name: string, cur: Day, ev: string[]): boolean {
    const slNow = isSl(cur, r.refLow);
    if (cur.h > r.refHigh) {
      r.refHigh = cur.h;
      if (!slNow) ev.push(`${name} HH`);
    }
    const l = quietLl(cur, r.refLow);
    if (l !== null) {
      r.refLow = l;
      ev.push(`${name} LL`);
    }
    if (slNow) {
      r.sl = true;
      ev.push(`${name} SL`);
    }
    return slNow;
  }

  // -----------------------------------------------------------------
  private evalTz(cyc: Cycle, tz: TzLevel, prev: Day, cur: Day): string[] {
    let ev: string[] = [];

    // SAR: a decisive close below the latest RED2's low (LL lowers it), until
    // the new BAR -> BAR ENTRY confirms. Recorded only; it changes nothing
    // else (user-confirmed).
    if (tz.sarRef !== null) {
      if (isSl(cur, tz.sarRef)) {
        ev.push("SAR");
        tz.sarRef = null;
      } else {
        const sl = quietLl(cur, tz.sarRef);
        if (sl !== null) tz.sarRef = sl;
      }
    }

    // Bare TZ BUY SL (no TZ BUY ENTRY yet): TZ BUY again on the next green candle.
    if (tz.bareSl) {
      if (greenTz(prev, cur)) {
        tz.bareSl = false;
        tz.s1 = new Stage1("TZ BUY", cur.h, cur.l);
        ev.push("TZ BUY");
      }
      return ev;
    }

    // TZ BUY SL after TZ BUY ENTRY (user-confirmed): TZ BUY again on the next
    // green candle (same house), unless TZ BUY SL 2 confirms first -- then
    // REAR A and the race.
    if (tz.buySl !== null) {
      const b = tz.buySl;
      if (isSl(cur, b.refLow)) {
        tz.buySl = null;
        if (cur.h > tz.entryTop) tz.entryTop = cur.h;
        tz.seek = new RearSeek(tz.entryTop, false, "TZ BUY ENTRY");
        this.openRace(cyc, "TZ");
        return [...ev, "TZ BUY SL2"];
      }
      const bl = quietLl(cur, b.refLow);
      if (bl !== null) {
        b.refLow = bl;
        ev.push("TZ BUY SL LL");
      }
      if (greenTz(prev, cur)) {
        // The one TZ BUY reactivation (user-confirmed).
        tz.buySl = null;
        tz.entry = null;
        tz.entrySlRef = null;
        tz.buyReactUsed = true;
        tz.entryReactUsed = false;
        tz.entrySl2 = false;
        tz.s1 = new Stage1("TZ BUY", cur.h, cur.l);
        cyc.parked = false; // active again
        ev.push("TZ BUY");
        return ev;
      }
      if (cur.h > tz.entryTop) {
        tz.entryTop = cur.h;
        ev.push("INVALID TZ BUY ENTRY HH");
      }
      return ev;
    }

    // After TZ BUY SL 2 (or REAR A SL): the race REAR, until REAR ENTRY forms
    // above it.
    if (tz.seek !== null) {
      const s = tz.seek;
      if (s.rear !== null) {
        if (breaksRef(prev, cur, s.rear.refHigh)) {
          // TZ BUY ENTRY above REAR; REAR now acts as TZ BUY.
          tz.s1 = new Stage1("REAR A", s.rear.refHigh, s.rear.refLow);
          tz.entry = new Tier(cur.h, cur.l);
          tz.entryTop = cur.h;
          tz.seek = null;
          tz.redSeek = true;
          tz.red = null;
          return [...ev, "REAR ENTRY"];
        }
        if (this.evalRearTier(s.rear, "REAR A", cur, ev)) {
          // REAR SL: the next REAR must clear this REAR's running high.
          s.target = s.rear.refHigh;
          s.afterRearSl = true;
          s.rear = null;
        }
        return ev;
      }
      if (breaksRef(prev, cur, s.target)) {
        s.rear = new Tier(cur.h, cur.l);
        return [...ev, "REAR A"];
      }
      if (cur.h > s.target) {
        s.target = cur.h;
        return [...ev, s.afterRearSl ? "INVALID REAR A HH" : `INVALID ${s.entryName} HH`];
      }
      return ev;
    }

    const s1 = tz.s1;
    // The ENTRY above REAR A is named REAR ENTRY (user-confirmed).
    const en = s1.kind === "REAR A" ? "REAR ENTRY" : "TZ BUY ENTRY";

    // First TZ BUY ENTRY: breakout over TZ BUY's high.
    if (tz.entry === null && breaksRef(prev, cur, s1.refHigh) && openOk(cur)) {
      this.level(en, s1.refHigh);
      tz.entry = new Tier(cur.h, cur.l);
      tz.entryTop = cur.h;
      s1.refHigh = cur.h;
      tz.redSeek = true;
      tz.red = null;
      return [...ev, "TZ BUY ENTRY"];
    }

    // Stage 1 (TZ BUY / REAR A) HH / LL / SL.
    const slNow = isSl(cur, s1.refLow);
    if (cur.h > s1.refHigh) {
      s1.refHigh = cur.h;
      if (!slNow && tz.entry === null) ev.push(`${s1.kind} HH`);
    }
    const l1 = quietLl(cur, s1.refLow);
    if (l1 !== null) {
      s1.refLow = l1;
      ev.push(`${s1.kind} LL`);
    }
    if (slNow) {
      s1.alive = false;
      if (tz.entry === null) {
        tz.bareSl = true;
        ev.push("TZ BUY SL");
      } else {
        if (!tz.entry.sl) {
          ev.push(`${en} SL`);
          this.level(`${en} SL`, entrySlLevel(tz.entry, cur));
        }
        ev.push(`${s1.kind} SL`);
        if (cur.h > tz.entryTop) tz.entryTop = cur.h;
        if (s1.kind === "TZ BUY" && tz.buyReactUsed) {
          // TZ BUY SL again for the reactivated TZ BUY: no 2nd reactivation;
          // the cycle ends and a new cycle may start (user-confirmed).
          cyc.active = false;
        } else if (s1.kind === "TZ BUY") {
          // TZ BUY SL after TZ BUY ENTRY: wait for TZ BUY SL 2 or the next
          // green candle (see tz.buySl above).
          tz.buySl = new Tier(cur.h, cur.l);
        } else {
          // REAR A SL after its REAR ENTRY: REAR again above REAR ENTRY's
          // reference high, back in the race (no REAR SL 2).
          tz.seek = new RearSeek(tz.entryTop, false, en);
          this.openRace(cyc, "TZ");
        }
      }
      tz.resetBarStage();
      return ev;
    }

    // Stage 2: TZ BUY ENTRY.
    const e = tz.entry;
    if (e !== null && !e.sl) {
      const eRef = entrySlLevel(e, cur);
      const eSl = isSl(cur, eRef);
      if (cur.h > e.refHigh) {
        e.refHigh = cur.h;
        if (cur.h > tz.entryTop) tz.entryTop = cur.h;
        if (!eSl && !tz.barEntryEver) ev.push(`${en} HH`);
      }
      const el = quietLl(cur, e.refLow);
      if (el !== null) {
        e.refLow = el;
        ev.push(`${en} LL`);
      }
      if (eSl) {
        e.sl = true;
        ev.push(`${en} SL`);
        this.level(`${en} SL`, eRef);
        if (tz.entryReactUsed) {
          // The reactivated TZ BUY ENTRY hit SL: no new TZ BUY ENTRY; the
          // cycle ends and a new cycle may start (user-confirmed).
          cyc.active = false;
          tz.endBarStage();
          return ev;
        }
        tz.entrySlRef = new Tier(cur.h, cur.l);
        // BAR is not considered while TZ BUY ENTRY is SL'd: a pending BAR SL 2
        // race REAR B is dropped, but the race stays open at the TZ level
        // (user-confirmed): TZ BUY ENTRY again vs the new house's TZ BUY ENTRY.
        tz.endBarStage();
      }
    } else if (e !== null && e.sl) {
      // TZ BUY ENTRY SL, TZ BUY active: TZ BUY ENTRY SL 2 (an SL below the
      // TZ BUY ENTRY SL candle's low) ends the cycle; otherwise TZ BUY ENTRY
      // again on the next green candle, once (user-confirmed).
      if (tz.entrySl2) {
        // After TZ BUY ENTRY SL 2: the next green candle starts a new cycle
        // (this one ends), unless a first TZ BUY SL comes first (user-
        // confirmed; the TZ BUY SL is handled above).
        if (greenTz(prev, cur)) cyc.parked = true;
        return ev;
      }
      const r = tz.entrySlRef;
      if (r !== null && isSl(cur, r.refLow)) {
        tz.entrySl2 = true;
        tz.entrySlRef = null;
        return [...ev, `${en} SL2`];
      }
      if (r !== null) {
        const rl = quietLl(cur, r.refLow);
        if (rl !== null) r.refLow = rl;
      }
      if (greenTz(prev, cur)) {
        tz.entryReactUsed = true;
        tz.entrySlRef = null;
        this.level(en, prev.h, true); // re-entry on a green candle: trigger = previous high
        tz.entry = new Tier(cur.h, cur.l);
        if (cur.h > tz.entryTop) tz.entryTop = cur.h;
        tz.redSeek = true;
        ev.push(en);
      } else if (cur.h > tz.entryTop) {
        tz.entryTop = cur.h;
        ev.push(`INVALID ${en} HH`);
      }
    }

    // BAR stage (only while TZ BUY ENTRY is active) and RED gate.
    const bar = tz.entry !== null && !tz.entry.sl ? this.evalBarLineages(cyc, tz, prev, cur) : [];
    if (bar.some(isBarEntryEvent)) tz.sarRef = null; // the new BAR ENTRY closes the SAR window
    if (!tz.barEntryEver && bar.some(isBarEntryEvent)) {
      tz.barEntryEver = true;
      ev = ev.filter((x) => x !== "TZ BUY ENTRY HH" && x !== "REAR ENTRY HH");
    }
    ev.push(...bar);
    // The RED gate runs only while TZ BUY ENTRY is active (user-confirmed):
    // not on a TZ BUY ENTRY SL day, and not while TZ BUY ENTRY is SL'd or
    // absent; a RED1 in progress is dropped then.
    if (tz.entry !== null && !tz.entry.sl) ev.push(...this.evalRedGate(tz, prev, cur));
    else tz.red = null;
    return ev;
  }

  // -----------------------------------------------------------------
  private nextBarLabel(tz: TzLevel): string {
    let n: number;
    if (tz.barDeadLabels.size > 0) {
      n = Math.min(...tz.barDeadLabels);
      tz.barDeadLabels.delete(n);
    } else {
      tz.barGen += 1;
      n = tz.barGen;
    }
    return String(n);
  }

  private evalBarLineages(cyc: Cycle, tz: TzLevel, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    // rearAfterBarSl: REAR SL is checked before the BAR SL levels, so a day
    // with both shows REAR SL too (REAR's low is the higher level).
    if (this.rearAfterBarSl && tz.rearC !== null && isSl(cur, tz.rearC.rear.refLow)) {
      const r = tz.rearC;
      if (r.entry !== null && !r.entry.sl) {
        ev.push(`REAR ENTRY SL(${r.label})`);
        this.level("REAR ENTRY SL", entrySlLevel(r.entry, cur));
      }
      ev.push(`REAR SL(${r.label})`);
      this.level("REAR SL", r.rear.refLow);
      tz.rearC = null;
      tz.slPending = true;
      tz.slLabel = r.label;
    }
    if (this.evalBarSlLevels(cyc, tz, cur, ev)) return ev;
    if (this.rearAfterBarSl) {
      if (this.evalRearAfterSl(tz, prev, cur, ev)) return ev;
      if (tz.slPending && greenTz(prev, cur)) {
        tz.slPending = false;
        if (tz.red2SinceEntry || tz.barPending) {
          tz.barPending = true; // RED1 -> RED2 done: BAR, as usual
        } else {
          tz.rearC = new RearAfterSl(tz.slLabel, new Tier(cur.h, cur.l));
          ev.push(`REAR(${tz.slLabel})`);
          return ev;
        }
      }
    }
    // RED2 arms BAR1. After BAR SL 2 the house only
    // moves via REAR -> BAR ENTRY: no new BAR1.
    const inSl2 = tz.barLineages.some((l) => l.sl2 || l.barSlLive);
    if (tz.barPending && !inSl2 && greenTz(prev, cur)) {
      const label = this.nextBarLabel(tz);
      tz.barLineages = tz.barLineages.filter((l) => l.bar2 !== null);
      for (const l of tz.barLineages) if (l.bar2!.sl) l.noReentry = true;
      tz.barLineages.push(new BarLineage(label, cur.h, cur.l));
      tz.barPending = false;
      ev.push(`BAR1(${label})`);
      return ev;
    }
    const start = ev.length;
    // Newest first: a BAR ENTRY superseded today by the next one has no events.
    for (const lin of [...tz.barLineages].reverse()) {
      if (!tz.barLineages.includes(lin)) continue;
      const stop = this.evalLineage(cyc, tz, lin, prev, cur, ev);
      if (stop) break;
    }
    if (ev.slice(start).some(isBarEntryEvent)) {
      tz.rearC = null; // the new BAR -> BAR ENTRY ends the REAR
      this.markBarEntry(tz);
      // BAR -> BAR ENTRY after BAR SL 2 (no BAR SL 3), with RED1 -> RED2
      // completed since the previous BAR ENTRY: a new BAR cycle. BAR SL 3 can
      // no longer occur below the earlier BAR SL 2; BAR SL -> BAR SL 2 must
      // form again below the new BAR (user-confirmed).
      if (tz.red2SinceEntry) tz.barSlLevels = tz.barSlLevels.filter((lv) => lv.sl2 === null);
      tz.red2SinceEntry = false;
    }
    return ev;
  }

  /** rearAfterBarSl: the REAR after BAR SL. Returns true when today's green
   * candle was used (REAR ENTRY). */
  private evalRearAfterSl(tz: TzLevel, prev: Day, cur: Day, ev: string[]): boolean {
    const r = tz.rearC;
    if (r === null) return false;
    const L = r.label;
    const red2Done = tz.barPending || tz.barLineages.length > 0;
    if (r.entry === null && red2Done) {
      tz.rearC = null; // RED2 completed before REAR ENTRY: BAR -> BAR ENTRY now
      return false;
    }
    const rr = r.rear;
    const slNow = isSl(cur, rr.refLow);
    if (r.entry === null && !slNow && breaksRef(prev, cur, rr.refHigh) && openOk(cur)) {
      this.level("REAR ENTRY", rr.refHigh);
      r.entry = new Tier(cur.h, cur.l);
      ev.push(`REAR ENTRY(${L})`);
      return true;
    }
    if (slNow) {
      // REAR SL (bare, or after REAR ENTRY): REAR again on the next green
      // candle (or BAR, once RED1 -> RED2 has completed).
      if (r.entry !== null && !r.entry.sl) {
        ev.push(`REAR ENTRY SL(${L})`);
        this.level("REAR ENTRY SL", entrySlLevel(r.entry, cur));
      }
      ev.push(`REAR SL(${L})`);
      this.level("REAR SL", rr.refLow);
      tz.rearC = null;
      tz.slPending = true;
      tz.slLabel = L;
      return false;
    }
    if (r.entry === null && cur.h > rr.refHigh) {
      rr.refHigh = cur.h;
      ev.push(`REAR HH(${L})`);
    }
    const l = quietLl(cur, rr.refLow);
    if (l !== null) {
      rr.refLow = l;
      ev.push(`REAR LL(${L})`);
    }
    const e = r.entry;
    if (e === null) return false;
    if (!e.sl) {
      const eRef = entrySlLevel(e, cur);
      const eSl = isSl(cur, eRef);
      if (cur.h > e.refHigh) {
        e.refHigh = cur.h;
        if (!eSl) ev.push(`REAR ENTRY HH(${L})`);
      }
      const le = quietLl(cur, e.refLow);
      if (le !== null) {
        e.refLow = le;
        ev.push(`REAR ENTRY LL(${L})`);
      }
      if (eSl) {
        e.sl = true;
        ev.push(`REAR ENTRY SL(${L})`);
        this.level("REAR ENTRY SL", eRef);
      }
      return false;
    }
    // REAR ENTRY SL, REAR still live: REAR ENTRY again on the next green
    // candle (not once RED2 has armed BAR).
    if (!red2Done && greenTz(prev, cur)) {
      this.level("REAR ENTRY", prev.h, true);
      r.entry = new Tier(cur.h, cur.l);
      ev.push(`REAR ENTRY(${L})`);
      return true;
    }
    return false;
  }

  /** A newer BAR -> BAR ENTRY confirmed: a level that also
   * has INVALID BAR SL is dead (user-confirmed). */
  private markBarEntry(tz: TzLevel): void {
    for (const lv of tz.barSlLevels) lv.newerEntry = true;
    tz.barSlLevels = tz.barSlLevels.filter((lv) => !(lv.invalid && lv.newerEntry));
  }

  /** The live BAR SL levels: BAR SL 2 (opens the race; returns true),
   * BAR SL LL, INVALID BAR SL (hidden) and the silent running high. */
  private evalBarSlLevels(cyc: Cycle, tz: TzLevel, cur: Day, ev: string[]): boolean {
    // BAR SL 3: a decisive close below a live BAR SL 2 (user-confirmed). It
    // happens once: the race opens and every level is cleared.
    const hit = tz.barSlLevels.find((lv) => lv.sl2 !== null && isSl(cur, lv.sl2.refLow));
    if (hit !== undefined) {
      // From BAR SL 3 the house only moves via REAR -> REAR ENTRY -> RED1 ->
      // RED2 -> BAR -> BAR ENTRY: other BAR rounds and the RED gate stop.
      const lin = new BarLineage(hit.label, hit.refHigh, hit.refLow);
      lin.bar2 = new Tier(hit.barTop, hit.refLow);
      lin.bar2.sl = true;
      lin.barTop = Math.max(hit.barTop, cur.h);
      lin.barSl = new Tier(hit.refHigh, hit.refLow);
      lin.barSlLive = true;
      lin.sl2 = true;
      tz.barLineages = [lin];
      tz.barSlLevels = [];
      tz.barPending = false;
      tz.slPending = false;
      tz.rearC = null;
      tz.redSeek = false;
      tz.red = null;
      this.openRace(cyc, "BAR");
      ev.push(`BAR SL3(${hit.label})`);
      this.level("BAR SL3", hit.sl2!.refLow);
      return true;
    }
    // BAR SL 2: a decisive close below a live BAR SL (no INVALID BAR SL on
    // it). The next green candle is BAR; BAR SL 3 stays possible below this
    // BAR SL 2 until a new BAR -> BAR ENTRY confirms with RED1 -> RED2 since
    // the previous BAR ENTRY (user-confirmed).
    let sl2Today: BarSlLevel | null = null;
    const slToday: BarSlLevel[] = [];
    const s2 = tz.barSlLevels.find((lv) => lv.sl2 === null && !lv.invalid && isSl(cur, lv.refLow));
    if (s2 !== undefined) {
      // A live BAR whose own BAR SL also breaks today is shown with the BAR SL
      // 2 (user-confirmed): BAR SL (with BAR ENTRY SL if still open), and its
      // BAR SL level is kept, as on any BAR SL day.
      for (const lin of tz.barLineages) {
        if (lin.barSlLive || lin.sl2 || lin.rear !== null || lin.rearHigh !== null) continue;
        const level = barSlLevel(lin, cur);
        if (!isSl(cur, level)) continue;
        if (lin.bar2 !== null && !lin.bar2.sl) {
          lin.bar2.sl = true;
          ev.push(`BAR ENTRY SL(${lin.label})`);
        }
        ev.push(`BAR SL(${lin.label})`);
        if (lin.bar2 === null) {
          tz.barDeadLabels.add(parseInt(lin.label, 10)); // bare BAR1 SL
          continue;
        }
        const lv = new BarSlLevel(lin.label, cur.h, cur.l, Math.max(lin.barTop, cur.h));
        tz.barSlLevels.push(lv);
        slToday.push(lv);
        this.level("BAR SL", level);
      }
      s2.sl2 = new Tier(cur.h, cur.l);
      sl2Today = s2;
      tz.barLineages = [];
      this.afterBarSl(tz, s2.label);
      ev.push(`BAR SL2(${s2.label})`);
      this.level("BAR SL2", s2.refLow);
    }
    // After INVALID BAR SL (once per BAR SL), the BAR SL reactivates: an SL
    // below the earlier BAR SL low is BAR SL again (a new BAR SL candle,
    // INVALID BAR SL / BAR SL 2 measured from it); BAR on the next green candle.
    const re = sl2Today === null ? tz.barSlLevels.find((lv) => lv.sl2 === null && lv.invalid && isSl(cur, lv.refLow)) : undefined;
    let fresh: BarSlLevel | null = null;
    if (re !== undefined) {
      fresh = new BarSlLevel(re.label, cur.h, cur.l, Math.max(re.barTop, cur.h));
      const f = fresh;
      tz.barSlLevels = tz.barSlLevels.map((lv) => (lv === re ? f : lv));
      tz.barLineages = [];
      this.afterBarSl(tz, re.label); // BAR again on the next green candle
      ev.push(`BAR SL(${re.label})`);
      this.level("BAR SL", re.refLow);
    }
    for (const lv of tz.barSlLevels) {
      if (cur.h > lv.barTop) lv.barTop = cur.h;
      if (lv === fresh || lv === sl2Today || slToday.includes(lv)) continue; // today's SL candle
      if (lv.sl2 !== null) {
        const l2 = quietLl(cur, lv.sl2.refLow);
        if (l2 !== null) {
          lv.sl2.refLow = l2;
          ev.push(`BAR SL2 LL(${lv.label})`);
        }
        continue; // no INVALID on BAR SL 2
      }
      const l = quietLl(cur, lv.refLow);
      if (l !== null) {
        lv.refLow = l;
        if (lv.invalid) this.hidden(`BAR SL LL(${lv.label})`);
        else ev.push(`BAR SL LL(${lv.label})`);
      }
      if (lv.invalid) continue;
      // INVALID BAR SL: once per BAR SL, above its running high.
      if (cur.h >= lv.refHigh + THRESH - EPS && cur.c >= lv.refHigh) {
        lv.invalid = true;
        this.hidden(`INVALID BAR SL(${lv.label})`);
      } else if (cur.h > lv.refHigh) lv.refHigh = cur.h;
    }
    tz.barSlLevels = tz.barSlLevels.filter((lv) => !(lv.invalid && lv.newerEntry));
    return false;
  }

  /** Returns true when the lineage set was replaced (stop iterating). */
  private evalLineage(cyc: Cycle, tz: TzLevel, lin: BarLineage, prev: Day, cur: Day, ev: string[]): boolean {
    const L = lin.label;

    // Fresh BAR1 (no BAR ENTRY yet).
    if (lin.bar2 === null) {
      if (breaksRef(prev, cur, lin.refHigh) && openOk(cur)) {
        // With the earlier BAR ENTRY active this is BAR ENTRY; with it not
        // active it is BAR 2 of a new BAR cycle. Either way the earlier BAR
        // cycle ends here.
        const earlier = tz.barLineages.find((x) => x !== lin && x.bar2 !== null);
        const name = earlier !== undefined && earlier.bar2!.sl ? "BAR 2" : "BAR ENTRY";
        this.level("BAR ENTRY", lin.refHigh);
        lin.slOrig = lin.refLow;
        lin.bar2 = new Tier(cur.h, cur.l);
        lin.barTop = cur.h;
        tz.barLineages = [lin];
        tz.redSeek = true;
        ev.push(`${name}(${L})`);
        return true;
      }
      const slNow = isSl(cur, lin.refLow);
      if (cur.h > lin.refHigh) {
        lin.refHigh = cur.h;
        if (!slNow) ev.push(`BAR1 HH(${L})`);
      }
      const l = quietLl(cur, lin.refLow);
      if (l !== null) {
        lin.refLow = l;
        ev.push(`BAR1 LL(${L})`);
      }
      if (slNow) {
        // Bare BAR1 SL: BAR1 again on the next green candle.
        tz.barDeadLabels.add(parseInt(L, 10));
        tz.barLineages = tz.barLineages.filter((x) => x !== lin);
        tz.barPending = true;
        ev.push(`BAR SL(${L})`);
      }
      return false;
    }

    const b2 = lin.bar2;
    // The ENTRY above REAR B is named REAR ENTRY (user-confirmed).
    const EN = lin.rearStage ? "REAR ENTRY" : "BAR ENTRY";

    // Stage 1: BAR SL (BAR ENTRY SL included), measured from the anchor
    // BAR1's low (or REAR B's low once REAR B acts as BAR1).
    if (lin.rearStage && !lin.sl2) {
      if (isSl(cur, lin.refLow)) {
        // REAR B SL (after its BAR ENTRY): REAR B reactivates above BAR
        // ENTRY's reference high; the lineage is back in the race (user-
        // confirmed). No REAR SL 2, no BAR SL.
        if (!b2.sl) {
          b2.sl = true;
          ev.push(`REAR ENTRY SL(${L})`);
        }
        ev.push(`REAR B SL(${L})`);
        if (cur.h > lin.barTop) lin.barTop = cur.h;
        lin.rearStage = false;
        lin.seekEntry = "REAR ENTRY";
        lin.sl2 = true;
        lin.barSlLive = true;
        lin.rear = null;
        lin.rearHigh = null;
        tz.barLineages = [lin];
        tz.barSlLevels = [];
        tz.barPending = false;
        tz.redSeek = false;
        tz.red = null;
        this.openRace(cyc, "BAR");
        return true;
      }
      const lr = quietLl(cur, lin.refLow);
      if (lr !== null) {
        lin.refLow = lr;
        ev.push(`REAR B LL(${L})`);
      }
    } else if (!lin.barSlLive && !lin.sl2) {
      const level = barSlLevel(lin, cur);
      if (isSl(cur, level)) {
        if (!b2.sl) {
          b2.sl = true;
          ev.push(`BAR ENTRY SL(${L})`);
        }
        ev.push(`BAR SL(${L})`);
        // No REAR: a BAR SL level, and BAR again on the next green candle. A
        // newer BAR1 in progress is dropped.
        tz.barSlLevels.push(new BarSlLevel(L, cur.h, cur.l, Math.max(lin.barTop, cur.h)));
        tz.barLineages = [];
        this.afterBarSl(tz, L);
        this.level("BAR SL", level);
        return true;
      }
      if (lin.barSl === null && cur.h > lin.refHigh) lin.refHigh = cur.h;
      const l1 = quietLl(cur, lin.barSl !== null ? lin.barSl.refLow : lin.refLow);
      if (l1 !== null) {
        if (lin.barSl !== null) {
          lin.barSl.refLow = l1;
          ev.push(`BAR SL LL(${L})`);
        } else {
          lin.refLow = l1;
          ev.push(`BAR1 LL(${L})`);
        }
      }
    }

    // Stage 2: BAR ENTRY active.
    if (!b2.sl) {
      const slNow = isSl(cur, entrySlLevel(b2, cur));
      if (cur.h > b2.refHigh) {
        b2.refHigh = cur.h;
        if (cur.h > lin.barTop) lin.barTop = cur.h;
        if (!slNow) ev.push(`${EN} HH(${L})`);
      }
      const l = quietLl(cur, b2.refLow);
      if (l !== null) {
        b2.refLow = l;
        ev.push(`${EN} LL(${L})`);
      }
      if (slNow) {
        b2.sl = true;
        ev.push(`${EN} SL(${L})`);
      }
      return false;
    }

    // BAR ENTRY sits SL'd.
    // A REAR is waiting: BAR ENTRY re-forms above its high.
    if (lin.rear !== null) {
      const r = lin.rear;
      if (breaksRef(prev, cur, r.refHigh)) {
        // BAR ENTRY above REAR B; REAR B is now stage 1 of this lineage (as
        // REAR A acts as TZ BUY). Its SL is REAR B SL, never BAR SL / SL 2.
        lin.refHigh = r.refHigh;
        lin.refLow = r.refLow;
        lin.barSl = null;
        lin.rearStage = true;
        lin.bar2 = new Tier(cur.h, cur.l);
        if (cur.h > lin.barTop) lin.barTop = cur.h;
        lin.rear = null;
        lin.rearHigh = null;
        lin.barSlLive = false;
        lin.sl2 = false;
        tz.redSeek = true;
        ev.push(`REAR ENTRY(${L})`);
        return false;
      }
      const before = ev.length;
      if (this.evalRearTier(r, "REAR B", cur, ev)) {
        // REAR SL: the next REAR must clear this REAR's running high.
        lin.rearHigh = r.refHigh;
        lin.rear = null;
      }
      for (let i = before; i < ev.length; i++) ev[i] = `${ev[i]}(${L})`;
      if (cur.h > lin.barTop) lin.barTop = cur.h;
      return false;
    }

    // Plain BAR ENTRY SL (BAR still active): BAR ENTRY again on the next green
    // candle -- unless a RED2 has armed a new BAR cycle (BAR1 on the next green
    // candle instead, see evalBarLineages) (user-confirmed).
    if (!lin.barSlLive && !lin.sl2 && lin.rearHigh === null) {
      // A newer BAR1 already exists (RED2 completed before this SL): no re-entry.
      if (tz.barLineages.indexOf(lin) < tz.barLineages.length - 1) lin.noReentry = true;
      if (lin.noReentry || tz.barPending) {
        // BAR ENTRY SL + RED2: this BAR cannot re-enter, but until the new
        // lineage reaches BAR ENTRY it can still go BAR SL -> BAR SL 2, so its
        // running high (the race REAR must clear it) is still recorded.
        if (cur.h > lin.barTop) {
          lin.barTop = cur.h;
          ev.push(`INVALID ${EN} HH(${L})`);
        }
        return false;
      }
      if (greenTz(prev, cur)) {
        lin.bar2 = new Tier(cur.h, cur.l);
        if (cur.h > lin.barTop) lin.barTop = cur.h;
        tz.redSeek = true;
        ev.push(`${EN}(${L})`);
        return false;
      }
      if (cur.h > lin.barTop) {
        lin.barTop = cur.h;
        ev.push(`INVALID ${EN} HH(${L})`);
      }
      return false;
    }

    // After BAR SL 2: the race REAR above BAR ENTRY's running high (or, after a
    // REAR SL, above that REAR's running high), then BAR ENTRY above that REAR.
    const afterRearSl = lin.rearHigh !== null;
    const target = afterRearSl ? lin.rearHigh! : lin.barTop;
    if (breaksRef(prev, cur, target)) {
      lin.rear = new Tier(cur.h, cur.l);
      ev.push(`REAR B(${L})`);
    } else if (cur.h > target) {
      if (afterRearSl) {
        lin.rearHigh = cur.h;
        ev.push(`INVALID REAR B HH(${L})`);
      } else {
        lin.barTop = cur.h;
        ev.push(`INVALID ${lin.seekEntry} HH(${L})`);
      }
    }
    if (cur.h > lin.barTop) lin.barTop = cur.h;
    return false;
  }

  // =================================================================
  // slRules: BAR SL THEORY (double RED) and DTF SINGLE RED THEORY
  // (see DtfBarTheoryOptions.slRules). The DTF BAR THEORY path above is not
  // used for these cycles; the helpers (green candle, SL, LL, RED1 / RED2,
  // the 4% rule) are shared.
  // =================================================================

  /** singleRed: the green candle after RED1 formed TZ BUY / BAR1. The RED1
   * stays alive for RED2; it arms nothing more. */
  private useRed(cyc: Cycle): void {
    if (!cyc.single || !this.redArm) return;
    for (const r of cyc.sreds) r.armed = false;
    this.redArm = false;
  }

  /** singleRed: an ENTRY formed: a new RED1 is needed (the live ones still
   * count for RED2). */
  private disarm(cyc: Cycle): void {
    if (!cyc.single) return;
    for (const r of cyc.sreds) if (r !== this.newRed) r.armed = false;
    if (!cyc.sreds.some((r) => r.armed)) this.redArm = false;
  }

  /** TZ BUY SL2 / BAR SL2: a double-RED cycle ends; a single-RED cycle has
   * no more single-RED events (it waits for RED1 -> RED2 or TZ GREEN SL). */
  private endSl(cyc: Cycle): void {
    if (cyc.single) {
      cyc.dead = true;
      cyc.stz = null;
    } else cyc.active = false;
  }

  /** A BAR ENTRY formed: BAR SL levels with INVALID BAR SL are dead. */
  private markLevels(tz: SlTz): void {
    for (const lv of tz.slLevels) lv.newerEntry = true;
    tz.slLevels = tz.slLevels.filter((lv) => !(lv.invalid && lv.newerEntry));
  }

  private startGate(tz: SlTz): void {
    tz.redSeek = true;
    tz.red = null;
  }

  private evalHouseSl(cyc: Cycle, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    if (cur.h > cyc.refHigh) cyc.refHigh = cur.h; // TZ GREEN HH: not recorded
    // Double RED before TZ BUY: the live RED1 first, as in DTF BAR THEORY.
    let redEv: string[] | null = null;
    if (!cyc.single && cyc.stz === null && cyc.red !== null && cyc.red.active) {
      redEv = this.evalRed(cyc.red, prev, cur);
      if (redEv.includes("INVALID RED1")) cyc.red = null;
    }
    if (slHit(cur, cyc.refLow)) {
      // TZ GREEN SL ends the cycle; the BAR SL / TZ BUY ENTRY SL / TZ BUY SL
      // the same day are shown (and exit) first -- they are higher levels.
      const pre: string[] = [];
      if (cyc.stz !== null) {
        this.redArm = false;
        this.newRed = null;
        pre.push(...this.evalTzSl(cyc, cyc.stz, prev, cur));
      }
      cyc.active = false;
      cyc.greenSlToday = true;
      this.level("TZ GREEN SL", cyc.refLow);
      return [...pre, "TZ GREEN SL"];
    }
    const low = quietLl(cur, cyc.refLow);
    if (low !== null) {
      cyc.refLow = low;
      if (cyc.stz === null || !cyc.stz.s1.alive) ev.push("TZ GREEN LL");
    }
    const g = greenTz(prev, cur);
    if (cyc.single) {
      this.newRed = null;
      // Not a green candle: the RED1s first (a RED2 of any live RED1 is the
      // switch). A RED1 candle that is no RED2 is a nested RED1.
      if (!g) {
        const r = this.evalSingleReds(cyc, prev, cur);
        if (r.includes("RED2")) {
          ev.push(...r);
          this.switchToDouble(cyc, cur, ev);
          return ev;
        }
        ev.push(...r);
        if (isRed1(prev, cur) && !(cur.h - cur.l < EPS)) {
          this.newRed = new Red(cur.h, cur.l);
          cyc.sreds.push(this.newRed);
          ev.push("RED1");
        }
      }
      this.redArm = g && cyc.sreds.some((r) => r.armed);
      if (!cyc.dead) {
        if (cyc.stz === null) {
          if (this.redArm) {
            cyc.stz = new SlTz(cur.h, cur.l);
            cyc.hadTz = true;
            this.useRed(cyc);
            ev.push("TZ BUY");
          }
        } else ev.push(...this.evalTzSl(cyc, cyc.stz, prev, cur));
      }
      // A green candle: the RED1s after TZ BUY / BAR (INVALID RED1 possible).
      if (g) ev.push(...this.evalSingleReds(cyc, prev, cur));
      return ev;
    }
    if (cyc.stz === null) {
      if (redEv !== null) ev.push(...redEv);
      else if (cyc.red === null) {
        if (isRed1(prev, cur) && !(cur.h - cur.l < EPS)) {
          cyc.red = new Red(cur.h, cur.l);
          ev.push("RED1");
        }
      } else if (g) {
        cyc.stz = new SlTz(cur.h, cur.l);
        cyc.stz.barGen = cyc.barGenCarry;
        ev.push("TZ BUY");
      }
      return ev;
    }
    ev.push(...this.evalTzSl(cyc, cyc.stz, prev, cur));
    return ev;
  }

  /** singleRed: today's candle against every live RED1 (INVALID RED1 drops
   * that one). Each event once; "RED2" when any of them completes. */
  private evalSingleReds(cyc: Cycle, prev: Day, cur: Day): string[] {
    const out: string[] = [];
    for (const red of [...cyc.sreds]) {
      const r = this.evalRed(red, prev, cur);
      if (r.includes("RED2")) {
        cyc.red = red; // completed: the next green candle is TZ BUY (double RED)
        return [...out.filter((x) => x !== "RED1 LL"), "RED2"];
      }
      if (r.includes("INVALID RED1")) cyc.sreds = cyc.sreds.filter((x) => x !== red);
      for (const x of r) if (!out.includes(x)) out.push(x);
    }
    return out;
  }

  /** singleRed: RED1 -> RED2 completed today: an exit, and the switch to
   * double RED for good; the cycle restarts at TZ BUY. */
  private switchToDouble(cyc: Cycle, cur: Day, ev: string[]): void {
    cyc.single = false;
    cyc.sreds = [];
    cyc.dead = false;
    const old = cyc.stz;
    cyc.stz = null;
    if (old !== null) cyc.barGenCarry = old.barGen;
    if (old !== null || cyc.hadTz) ev.push("RED1→RED2");
    if (old !== null && cyc.red !== null) this.level("RED2 EXIT", cyc.red.refLow);
    void cur;
  }

  /** The BAR SL levels first, so a TZ BUY ENTRY SL / TZ BUY SL the same day
   * cannot hide them (both shown):
   *   BAR SL2: a decisive close below a BAR SL candle without INVALID BAR
   *     SL: an exit and a BAR SL2 candle; BAR on the next green candle (user
   *     rule: BAR SL2 no longer ends the cycle).
   *   BAR SL3: a decisive close below a BAR SL2 candle without INVALID BAR
   *     SL2: an exit, and the cycle ends (single RED: no more single-RED
   *     events).
   *   BAR SL / BAR SL2 again: after INVALID BAR SL / INVALID BAR SL2, an SL
   *     below that candle's low: an exit and a new candle of the same kind
   *     (INVALID can occur again for it); BAR on the next green candle.
   *   INVALID BAR SL / BAR SL2 (hidden, once per candle): high >= running
   *     high + 0.20 and close >= running high. LL lowers the low. A level is
   *     dead after INVALID and a newer BAR ENTRY (either order). */
  private evalTzSl(cyc: Cycle, tz: SlTz, prev: Day, cur: Day): string[] {
    const pre: string[] = [];
    let end = false;
    const hit = tz.slLevels.find((lv) => slHit(cur, lv.refLow));
    let fresh: SlLevel | null = null;
    if (hit !== undefined && !hit.invalid && hit.stage === 2) {
      // BAR SL3 below the BAR SL2 candle: the cycle ends.
      pre.push(`BAR SL3(${hit.label})`);
      this.level("BAR SL3", hit.refLow);
      tz.slLevels = [];
      end = true;
    } else if (hit !== undefined) {
      // BAR SL2 below the BAR SL candle, or (after INVALID) BAR SL / BAR SL2
      // again: an exit and a new SL candle; BAR on the next green candle.
      const stage = hit.invalid ? hit.stage : 2;
      const name = stage === 1 ? "BAR SL" : "BAR SL2";
      pre.push(`${name}(${hit.label})`);
      this.level(name, hit.refLow);
      fresh = new SlLevel(hit.label, cur.h, cur.l);
      fresh.stage = stage;
      const f = fresh;
      tz.slLevels = tz.slLevels.map((lv) => (lv === hit ? f : lv));
      tz.bars = [];
      tz.barFree = null;
      tz.barSlWait = { label: hit.label, react: true };
    }
    if (!end) {
      for (const lv of tz.slLevels) {
        if (lv === fresh) continue; // today's SL candle
        const l = quietLl(cur, lv.refLow);
        if (l !== null) {
          lv.refLow = l;
          if (lv.invalid) this.hidden(`BAR SL LL(${lv.label})`);
          else pre.push(`BAR SL${lv.stage === 2 ? "2" : ""} LL(${lv.label})`);
        }
        if (lv.invalid) continue;
        if (cur.h >= lv.refHigh + THRESH - EPS && cur.c >= lv.refHigh) {
          lv.invalid = true;
          this.hidden(`INVALID BAR SL${lv.stage === 2 ? "2" : ""}(${lv.label})`);
        } else if (cur.h > lv.refHigh) lv.refHigh = cur.h;
      }
      tz.slLevels = tz.slLevels.filter((lv) => !(lv.invalid && lv.newerEntry));
      // BAR SL before TZ BUY ENTRY SL / TZ BUY SL: a day breaking both shows
      // both (the BAR's SL is the higher level).
      pre.push(...this.lineageBarSl(tz, cur, cyc.single));
    }
    const ev = end ? [] : this.evalTzSlDay(cyc, tz, prev, cur);
    if (end) this.endSl(cyc);
    return [...pre, ...ev];
  }

  private evalTzSlDay(cyc: Cycle, tz: SlTz, prev: Day, cur: Day): string[] {
    const single = cyc.single;
    const g = greenTz(prev, cur);
    const ev: string[] = [];

    // SAR (double RED; recorded only): a decisive close below the latest
    // RED2's low, until the new BAR -> BAR ENTRY.
    if (!single && tz.sarRef !== null) {
      if (slHit(cur, tz.sarRef)) {
        ev.push("SAR");
        tz.sarRef = null;
      } else {
        const sl = quietLl(cur, tz.sarRef);
        if (sl !== null) tz.sarRef = sl;
      }
    }

    // Bare TZ BUY SL: TZ BUY again on the next green candle (no limit).
    if (tz.bareSl) {
      if (g) {
        tz.bareSl = false;
        tz.s1 = new Stage1("TZ BUY", cur.h, cur.l);
        this.useRed(cyc);
        ev.push("TZ BUY");
      }
      return ev;
    }

    // TZ BUY SL after TZ BUY ENTRY: TZ BUY SL2 (an SL below that candle's
    // low) ends; otherwise TZ BUY again on the next green candle -- no limit
    // in single RED, once in double RED (then BAR only, after RED1 -> RED2).
    if (tz.buySl !== null) {
      const b = tz.buySl;
      if (slHit(cur, b.refLow)) {
        tz.buySl = null;
        this.level("TZ BUY SL2", b.refLow);
        this.endSl(cyc);
        return [...ev, "TZ BUY SL2"];
      }
      const bl = quietLl(cur, b.refLow);
      if (bl !== null) {
        b.refLow = bl;
        ev.push("TZ BUY SL LL");
      }
      if (!tz.noTzBuy) {
        if (g) {
          tz.buySl = null;
          tz.buyReact += 1;
          tz.s1 = new Stage1("TZ BUY", cur.h, cur.l);
          tz.entry = null;
          tz.entryReact = false;
          tz.entrySlRef = null;
          tz.entryDone = false;
          tz.dropBars(true);
          this.useRed(cyc);
          ev.push("TZ BUY");
        }
        return ev;
      }
    }

    const s1 = tz.s1;
    if (s1.alive && tz.entry === null) {
      // TZ BUY ENTRY: breakout over TZ BUY's high.
      if (breaksRef(prev, cur, s1.refHigh) && openOk(cur)) {
        this.level("TZ BUY ENTRY", s1.refHigh);
        tz.entry = new Tier(cur.h, cur.l);
        s1.refHigh = cur.h;
        this.startGate(tz);
        this.disarm(cyc);
        return [...ev, "TZ BUY ENTRY"];
      }
      const slNow = slHit(cur, s1.refLow);
      if (cur.h > s1.refHigh) {
        s1.refHigh = cur.h;
        if (!slNow) ev.push("TZ BUY HH");
      }
      const l1 = quietLl(cur, s1.refLow);
      if (l1 !== null) {
        s1.refLow = l1;
        ev.push("TZ BUY LL");
      }
      if (slNow) {
        s1.alive = false;
        tz.bareSl = true;
        ev.push("TZ BUY SL");
      }
      return ev;
    }

    if (s1.alive && tz.entry !== null) {
      // TZ BUY SL after TZ BUY ENTRY (with TZ BUY ENTRY SL if still open).
      const e = tz.entry;
      const slNow = slHit(cur, s1.refLow);
      if (cur.h > s1.refHigh) s1.refHigh = cur.h;
      const l1 = quietLl(cur, s1.refLow);
      if (l1 !== null) {
        s1.refLow = l1;
        ev.push("TZ BUY LL");
      }
      if (slNow) {
        if (!e.sl) {
          ev.push("TZ BUY ENTRY SL");
          this.level("TZ BUY ENTRY SL", entrySlLevel(e, cur));
        }
        ev.push("TZ BUY SL");
        this.level("TZ BUY SL", s1.refLow);
        s1.alive = false;
        tz.buySl = new Tier(cur.h, cur.l);
        tz.dropBars();
        if (!single && tz.buyReact >= 1) {
          // The reactivated TZ BUY hit SL: BAR after RED1 -> RED2, unless a
          // new cycle starts first (user rule).
          tz.noTzBuy = true;
          cyc.yields = true;
          this.startGate(tz);
        }
        return ev;
      }
      if (!e.sl) {
        const eRef = entrySlLevel(e, cur);
        const eSl = slHit(cur, eRef);
        if (cur.h > e.refHigh) {
          e.refHigh = cur.h;
          if (!eSl) ev.push("TZ BUY ENTRY HH");
        }
        const el = quietLl(cur, e.refLow);
        if (el !== null) {
          e.refLow = el;
          ev.push("TZ BUY ENTRY LL");
        }
        if (eSl) {
          // TZ BUY ENTRY SL: TZ BUY ENTRY again on the next green candle,
          // once. The reactivated one hitting SL (or TZ BUY ENTRY SL2): wait
          // for TZ BUY SL -> TZ BUY, or RED1 -> RED2 (single: the switch;
          // double: BAR -> BAR ENTRY).
          e.sl = true;
          ev.push("TZ BUY ENTRY SL");
          this.level("TZ BUY ENTRY SL", eRef);
          tz.dropBars();
          if (tz.entryReact) {
            tz.entryDone = true;
            if (!single) this.startGate(tz);
          } else tz.entrySlRef = new Tier(cur.h, cur.l);
          return ev;
        }
      } else if (!tz.entryDone) {
        const r = tz.entrySlRef;
        if (r !== null && slHit(cur, r.refLow)) {
          tz.entryDone = true;
          tz.entrySlRef = null;
          if (!single) this.startGate(tz);
          return [...ev, "TZ BUY ENTRY SL2"];
        }
        if (r !== null) {
          const rl = quietLl(cur, r.refLow);
          if (rl !== null) r.refLow = rl;
        }
        if (g) {
          tz.entryReact = true;
          tz.entrySlRef = null;
          this.level("TZ BUY ENTRY", prev.h, true); // re-entry: trigger = previous high
          tz.entry = new Tier(cur.h, cur.l);
          this.startGate(tz);
          this.disarm(cyc);
          ev.push("TZ BUY ENTRY");
        }
        return ev;
      }
    }

    // BAR stage: while TZ BUY ENTRY is active; in double RED also once TZ BUY
    // ENTRY cannot come back or the reactivated TZ BUY hit SL.
    const e = tz.entry;
    const barOk = (s1.alive && e !== null && !e.sl) || (!single && (tz.entryDone || tz.noTzBuy));
    if (!barOk) return ev;
    const bar = this.evalBarsSl(cyc, tz, prev, cur);
    ev.push(...bar);
    if (cyc.dead || !cyc.active) return ev;
    if (bar.some(isBarEntryEvent)) tz.sarRef = null;
    if (!single) ev.push(...this.evalGateSl(tz, prev, cur));
    return ev;
  }

  /** Double RED: the RED gate (RED1 -> RED2) after an ENTRY; RED2 arms BAR1
   * and is an exit (RED2 EXIT, at the RED1 low; user rule). */
  private evalGateSl(tz: SlTz, prev: Day, cur: Day): string[] {
    if (!tz.redSeek) return [];
    if (tz.red === null) {
      if (isRed1(prev, cur) && !(cur.h - cur.l < EPS)) {
        tz.red = new Red(cur.h, cur.l);
        return ["RED1"];
      }
      return [];
    }
    const r = this.evalRed(tz.red, prev, cur);
    if (r.includes("RED2")) {
      // RED1 -> RED2 after an ENTRY is an exit (user rule), at the RED1 low.
      this.level("RED2 EXIT", tz.red.refLow);
      tz.red2 = true;
      tz.sarRef = cur.l;
      tz.redSeek = false;
      tz.red = null;
    } else if (r.includes("INVALID RED1")) tz.red = null;
    return r;
  }

  /** BAR SL of a BAR: BAR1's low (LL lowers it). The 4% rule only for the
   * bare BAR SL in single RED (user rule); not for BAR SL after BAR ENTRY. */
  private slBarLevel(lin: SlBar, cur: Day, single: boolean): number {
    const o = lin.entry === null && single ? lin.origLow : null;
    if (o === null) return lin.refLow;
    const low = cur.l < lin.refLow ? cur.l : lin.refLow;
    return o - low >= SL_EXTENSION * o - EPS ? o : lin.refLow;
  }

  /** BAR SL of a BAR that reached BAR ENTRY (BAR ENTRY SL included): an
   * exit and a BAR SL level. The next green candle is BAR again, once (the
   * reactivated BAR's own BAR SL needs RED1 (single) / RED1 -> RED2 (double)
   * for the next BAR). */
  private lineageBarSl(tz: SlTz, cur: Day, single: boolean): string[] {
    const ev: string[] = [];
    for (const lin of [...tz.bars].reverse()) {
      if (lin.entry === null) continue;
      const level = this.slBarLevel(lin, cur, single);
      if (!slHit(cur, level)) continue;
      if (!lin.entry.sl) {
        this.level("BAR ENTRY SL", entrySlLevel(lin.entry, cur));
        lin.entry.sl = true;
        ev.push(`BAR ENTRY SL(${lin.label})`);
      }
      ev.push(`BAR SL(${lin.label})`);
      this.level("BAR SL", level);
      tz.slLevels.push(new SlLevel(lin.label, cur.h, cur.l));
      tz.barSlWait = { label: lin.label, react: !lin.react };
      tz.bars = [];
      tz.barFree = null;
      return ev;
    }
    return ev;
  }

  private evalBarsSl(cyc: Cycle, tz: SlTz, prev: Day, cur: Day): string[] {
    const single = cyc.single;
    const g = greenTz(prev, cur);
    const ev: string[] = [];

    // (BAR SL2, BAR SL again, BAR SL LL: see evalTzSl.)
    const w = tz.barSlWait;

    // BAR SL of a BAR that reached BAR ENTRY: see lineageBarSl (also run
    // before the TZ level, see evalTzSl).
    const sl = this.lineageBarSl(tz, cur, single);
    if (sl.length > 0) return [...ev, ...sl];
    // BAR1 LL after BAR ENTRY: a day below BAR1's low that closes above it
    // lowers the BAR SL level (no SL).
    for (const lin of tz.bars) {
      if (lin.entry === null) continue;
      const l = quietLl(cur, lin.refLow);
      if (l !== null) {
        lin.refLow = l;
        ev.push(`BAR1 LL(${lin.label})`);
      }
    }

    // A new BAR1 on a green candle: after a bare BAR SL (BAR again), the one
    // reactivation after BAR SL, or RED1 (single) / RED1 -> RED2 (double).
    // While a BAR1 is bare, no other BAR forms (only its BAR ENTRY).
    const hasBare = tz.bars.some((l) => l.entry === null);
    const armed = single ? this.redArm : tz.red2;
    const react = w !== null && w.react && tz.barSlWait === w;
    if (g && !hasBare && (tz.barFree !== null || react || armed)) {
      let label: string;
      let isReact = false;
      if (tz.barFree !== null) {
        label = tz.barFree.label;
        isReact = tz.barFree.react;
      } else if (react && !armed) {
        label = w!.label;
        isReact = true;
      } else {
        tz.barGen += 1;
        label = String(tz.barGen);
      }
      tz.bars = tz.bars.filter((l) => l.entry !== null);
      for (const l of tz.bars) if (l.entry!.sl) l.noReentry = true;
      tz.bars.push(new SlBar(label, cur.h, cur.l, isReact));
      tz.barFree = null;
      tz.barSlWait = null;
      tz.red2 = false;
      cyc.yields = false;
      this.useRed(cyc);
      ev.push(`BAR1(${label})`);
      return ev;
    }

    // Newest first: a BAR ENTRY superseded today by the next one has no events.
    for (const lin of [...tz.bars].reverse()) {
      if (!tz.bars.includes(lin)) continue;
      const L = lin.label;
      if (lin.entry === null) {
        if (breaksRef(prev, cur, lin.refHigh) && openOk(cur)) {
          const earlier = tz.bars.find((x) => x !== lin && x.entry !== null);
          const name = earlier !== undefined && earlier.entry!.sl ? "BAR 2" : "BAR ENTRY";
          this.level("BAR ENTRY", lin.refHigh);
          lin.slOrig = lin.refLow;
          lin.entry = new Tier(cur.h, cur.l);
          tz.bars = [lin];
          this.startGate(tz);
          this.disarm(cyc);
          tz.sarRef = null;
          this.markLevels(tz);
          ev.push(`${name}(${L})`);
          break;
        }
        // Bare BAR SL: BAR again on the next green candle (single RED: an exit).
        const level = this.slBarLevel(lin, cur, single);
        const slNow = slHit(cur, level);
        if (cur.h > lin.refHigh) {
          lin.refHigh = cur.h;
          if (!slNow) ev.push(`BAR1 HH(${L})`);
        }
        const l = quietLl(cur, lin.refLow);
        if (l !== null) {
          lin.refLow = l;
          ev.push(`BAR1 LL(${L})`);
        }
        if (slNow) {
          tz.bars = tz.bars.filter((x) => x !== lin);
          tz.barFree = { label: L, react: lin.react };
          if (single) this.level("BAR SL", level);
          ev.push(`BAR SL(${L})`);
        }
        continue;
      }
      const b = lin.entry;
      if (!b.sl) {
        const ref = entrySlLevel(b, cur);
        const slNow = slHit(cur, ref);
        if (cur.h > b.refHigh) {
          b.refHigh = cur.h;
          if (!slNow) ev.push(`BAR ENTRY HH(${L})`);
        }
        const l = quietLl(cur, b.refLow);
        if (l !== null) {
          b.refLow = l;
          ev.push(`BAR ENTRY LL(${L})`);
        }
        if (slNow) {
          // BAR ENTRY SL: BAR ENTRY again on the next green candle, once.
          this.level("BAR ENTRY SL", ref); // the exit of a trade opened at BAR ENTRY
          b.sl = true;
          lin.entrySlFired = true;
          ev.push(`BAR ENTRY SL(${L})`);
          if (lin.entryReact) lin.entryDone = true;
          else lin.entrySlRef = new Tier(cur.h, cur.l);
        }
        continue;
      }
      if (lin.entryDone || lin.noReentry) continue;
      const r = lin.entrySlRef;
      if (r !== null && slHit(cur, r.refLow)) {
        lin.entryDone = true;
        lin.entrySlRef = null;
        ev.push(`BAR ENTRY SL2(${L})`);
        continue;
      }
      if (r !== null) {
        const rl = quietLl(cur, r.refLow);
        if (rl !== null) r.refLow = rl;
      }
      if (g) {
        lin.entryReact = true;
        lin.entrySlRef = null;
        this.level("BAR ENTRY", prev.h, true);
        lin.entry = new Tier(cur.h, cur.l);
        this.startGate(tz);
        this.disarm(cyc);
        this.markLevels(tz);
        ev.push(`BAR ENTRY(${L})`);
      }
    }
    return ev;
  }
}

function toDays(rows: HistoryRowLike[]): Day[] {
  return rows
    .filter((r) => r.open !== null && r.high !== null && r.low !== null && r.close !== null)
    .map((r) => ({
      date: r.date,
      o: r.open as number,
      h: r.high as number,
      l: r.low as number,
      c: r.close as number,
    }));
}

/** Runs a fresh DtfBarTheoryEngine over a sequence of OHLC rows (ascending
 * by date) and produces a date -> comma-joined-event-string map, same shape
 * as lib/dtfBar.ts's own computeDtfBarEvents. */
export function computeDtfBarTheoryEvents(rows: HistoryRowLike[], opts: DtfBarTheoryOptions = {}): Map<string, string> {
  const days = toDays(rows);
  const engine = new DtfBarTheoryEngine(opts);
  const map = new Map<string, string>();
  for (let i = 1; i < days.length; i++) {
    const events = engine.process(days[i - 1], days[i]);
    if (events.length > 0) map.set(days[i].date, events.join(", "));
  }
  return map;
}

/** Same as computeDtfBarTheoryEvents, but keeps each event's originating
 * house `seq` (see DtfBarTheoryEngine.processTagged). */
export function computeDtfBarTheoryTaggedEvents(rows: HistoryRowLike[], opts: DtfBarTheoryOptions = {}): Map<string, TaggedEvent[]> {
  const days = toDays(rows);
  const engine = new DtfBarTheoryEngine(opts);
  const map = new Map<string, TaggedEvent[]>();
  for (let i = 1; i < days.length; i++) {
    const events = engine.processTagged(days[i - 1], days[i]);
    if (events.length > 0) map.set(days[i].date, events);
  }
  return map;
}

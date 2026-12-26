// PRIME TREND -- the DTF-with-respect-to-WTF cross-timeframe follow-up
// theory, built on top of TZ BUY (tzEngineWtf.ts). See
// PRIME_TREND_RULEBOOK.md for the full specification. This module does
// NOT modify or extend TZEngine -- it's a separate, dependent consumer: it
// runs TZEngine once over the WTF series to get the WTF event trace
// (alongside a snapshot of each branch's own "2"-tier reference low before
// every candle -- needed to resolve the exact WTF-side exit price), then
// walks the DTF series on its own using that trace as an anchor.
//
// Anchors off THREE WTF-side tiers, not just TZ BUY 2: TZ BUY 2, REAR 2,
// and REAR RE-ENTER 2 all get the identical treatment, since the engine
// itself treats REAR 2 and REAR RE-ENTER 2 as "TZ BUY 2 variant"s
// throughout (same decisive own-SL, same "whichever is higher" self-
// recovery, same BAR-family attachment).
//
// Originally a direct, faithful port of prime_trend.py (Python dev branch
// claude/epic-darwin-pxs5s3), verified against real ADANIENT.NS and
// ICICIBANK.NS WTF+DTF data (see test_prime_trend_smoke.py in the Python
// source tree) -- that was Stage 1 (DTF TZ BUY) escalating directly to
// Stage 2 (a plain-breakout "DTF TZ BUY ENTRY") via no RED gate at all.
//
// REVISED: "DTF TZ BUY ENTRY" is no longer applicable. Stage 1 (DTF TZ
// BUY) is unchanged -- still the mandatory, unconditional breakout above
// WTF's own anchor reference -- but it no longer escalates directly.
// Instead, once Stage 1 is active, it needs its own retracement (RED1,
// or RED1-RED2) before a DTF BAR can form; BAR then escalates to BAR
// ENTRY by clearing its own reference high, and BAR ENTRY (not TZ BUY
// ENTRY) is now what "PRIME TREND confirmed" means. This is structurally
// the same grammar as lib/tarTbar.ts's TAR/TBAR (continuous RED1->RED2
// tracker, parent/child dependency, nested BAR1/BAR2 routine phase), but
// with a corrected, simpler REAR-escalation rule -- see the BAR/BAR
// ENTRY section below, and PRIME_TREND_RULEBOOK.md for the full
// derivation. TZ BUY's own SL still wipes the whole BAR/BAR ENTRY
// structure outright ("active TZ BUY is mandatory"), and TZ BUY's own
// reactivation (above its own earlier reference high, unchanged) starts
// a brand new BAR/BAR ENTRY window from scratch every time.
//
// PRIME TREND BAR THEORY (DTF PBAR/PBAR ENTRY, and TAR/TAR ENTRY + the
// nested BAR1/BAR2 cascade) -- REMOVED from this module's active
// computation path per the user's own instruction ("Remove the BAR THEORY
// of PRIME TREND including PBAR/PBAR ENTRY and save it elsewhere ... It
// will not be part of our testing. It will not be part of PRIME TREND
// now."). The full state machines (PbarLevelState/stepPbarLevel,
// TarLevelState/stepTarLevel, Bar1LevelState/stepBar1Level) and their own
// "WTF BAR active" windowing (wtfBarWindowsForLetter) have been relocated
// verbatim to lib/primeTrendBarTheory.ts for possible future reinstatement
// -- see that file's own header for the full prior derivation and for why
// the per-candle wiring glue itself was not relocated as live code.
//
// PRIME TREND's only currently active entry point is the BAR/BAR ENTRY
// ladder below: TZ BUY -> RED -> BAR -> BAR ENTRY. A TZ BUY SL reactivates
// above the running reference high above TZ BUY's own occurrence high
// (which keeps climbing even after a BAR ENTRY occurred, via the same
// quiet-climb tracking used everywhere else in this file).

import { ANY, branchLabel, Day, EPS, THRESH, TZEngine, ParentCycle, type HiddenEventLogEntry } from "./tzEngineWtf";

export type PrimeTrendFamily = "TZ BUY 2" | "REAR 2" | "REAR RE-ENTER 2";

export interface PrimeTrendResult {
  family: PrimeTrendFamily;
  letter: string;
  wtfFormationDate: string;
  // level 0 = BAR ENTRY itself, 1 = REAR ENTRY, 2+ = REAR RE-ENTER
  // (collapsed); "side" names which of those this row is, or "BAR2" for
  // the nested BAR1->BAR2 cycle's own row (see the BAR/BAR ENTRY section
  // below) -- a BAR2 row OVERLAPS its enclosing level's own row rather
  // than replacing it. "PBAR ENTRY" is the WTF-BAR-anchored ladder's own
  // tier 2 (see the DTF PBAR / PBAR ENTRY section above) -- level is
  // always 0 for now (its escalation past a decisive SL is deferred, see
  // that section).
  level: number;
  side:
    | "BAR ENTRY"
    | "REAR ENTRY"
    | "REAR RE-ENTER"
    | "BAR2"
    | "PBAR ENTRY"
    | "TAR ENTRY"
    | "BAR 1 - BAR 2"
    | "INVALID SAR ENTRY";
  entryDate: string;
  entryPrice: number;
  exitType: string;
  exitDate: string;
  exitPrice: number | null;
  highestHigh: number | null;
  highestHighDate: string | null;
}

/** A live/right-now snapshot of one currently-open WTF anchor instance's
 * own Stage 1 / Stage 2 state -- for a screener asking "is this stock
 * sitting in a PRIME TREND zone right now", as opposed to
 * computePrimeTrend's own historical trade log (which only reports a
 * CLOSED or still-open Stage 2 entry, per the Filter rule in
 * PRIME_TREND_RULEBOOK.md -- a stock that's only reached Stage 1 never
 * appears there at all). Both stage1* and stage2* fields are null when
 * that stage isn't currently active; stage2Active implies stage1Active
 * (Stage 2 cannot outlive Stage 1's own SL -- see
 * PRIME_TREND_RULEBOOK.md's "Dependency on Stage 1"). */
export interface PrimeTrendLiveStatus {
  family: PrimeTrendFamily;
  letter: string;
  stage1Active: boolean;
  stage1Since: string | null;
  stage1ActivationPrice: number | null;
  // The stage's own live SL level -- i.e. Stage.refLow while active. Not a
  // fixed value: it ratchets down to a new, lower reference low as the
  // stage progresses (see the `if (cur.l < s1.refLow) s1.refLow = cur.l`
  // step below), so this is always "the SL price as of right now", not a
  // one-time snapshot the way stage1ActivationPrice is.
  stage1StopLoss: number | null;
  stage1HighestHigh: number | null;
  stage1HighestHighDate: string | null;
  // BAR (tier 1 of the DTF-TZ-BUY-anchored ladder) currently active --
  // i.e. BarLevelState.mode === "BAR_ACTIVE" on the main ("BAR") track.
  // Distinct from stage2Active (BAR ENTRY, tier 2): a stock can be here
  // without ever having reached BAR ENTRY yet.
  barActive: boolean;
  barSince: string | null;
  barActivationPrice: number | null;
  barStopLoss: number | null;
  barHighestHigh: number | null;
  barHighestHighDate: string | null;
  // "Stage 2" = BAR ENTRY (or REAR ENTRY / REAR RE-ENTER, same tier one
  // level up) currently active.
  stage2Active: boolean;
  stage2Since: string | null;
  stage2ActivationPrice: number | null;
  stage2StopLoss: number | null;
  stage2HighestHigh: number | null;
  stage2HighestHighDate: string | null;
  // The WTF-BAR-anchored DTF PBAR/PBAR ENTRY ladder (see the DTF PBAR /
  // PBAR ENTRY section above) -- gated at its own starting WTF BAR on
  // "DTF BAR ENTRY not currently active then", but runs continuously and
  // independently of Stage 1/Stage 2 from that point on, for the rest of
  // this instance's own window.
  // Tier 1 (PBAR itself) currently active -- not yet escalated to PBAR
  // ENTRY.
  pbarTier1Active: boolean;
  pbarTier1Since: string | null;
  pbarTier1ActivationPrice: number | null;
  pbarTier1StopLoss: number | null;
  pbarTier1HighestHigh: number | null;
  pbarTier1HighestHighDate: string | null;
  // Tier 2 -- PBAR ENTRY -- currently active (a confirmed entry is open
  // right now).
  pbarActive: boolean;
  pbarSince: string | null;
  pbarActivationPrice: number | null;
  pbarStopLoss: number | null;
  pbarHighestHigh: number | null;
  pbarHighestHighDate: string | null;
}

// --------------------------------------------------------------------
// Stage 1 / Stage 2 state (mirrors Buy/Bar2's own ref_high/ref_low shape)
// --------------------------------------------------------------------

class Stage {
  active = true;
  frozenRef: number | null = null;
  entryRatchet: number; // tracks the NEXT tier's own escalation ladder (Stage 1 -> Stage 2's ladder, Stage 2 -> Stage 3's, etc.)
  constructor(public refHigh: number, public refLow: number) {
    this.entryRatchet = refHigh;
  }
}

export function breakoutShape(prev: Day, cur: Day, ref: number): boolean {
  return cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref;
}

export function slShape(cur: Day, refLow: number): boolean {
  return cur.l < refLow && refLow - cur.l >= THRESH - EPS && cur.c <= refLow + EPS;
}

/** Re-entry rules shared by every ENTRY that can reactivate after a
 * plain ENTRY SL while its own base is still alive -- BAR ENTRY (PRIME
 * TREND and BAR THEORY), TAR ENTRY and INVALID SAR ENTRY. Per the user's
 * own rules (2026-12-03):
 * 1. ENTRY SL 2: after a plain ENTRY SL, that SL day's Low is a new
 *    reference low, ratcheting down to any lower low that closes back
 *    above it; a later day with Low >= 0.20 below it AND Close below it
 *    is "ENTRY SL 2".
 * 2. As long as ENTRY SL 2 does not confirm, every plain ENTRY SL is
 *    followed by a NEXT GREEN reactivation -- any number of times
 *    ("Long as SL 2 DOES NOT CONFIRM, MULTIPLE REACTIVATION CONFIRM").
 * 3. Once ENTRY SL 2 confirms, reactivation only above the RATCHET HIGH
 *    of the entry (first or reactivated) whose SL it followed -- the
 *    highest High since that entry's own (re)activation day, still
 *    ratcheting up afterwards. Confirmed real-data (ICICIBANK.NS, BAR
 *    ENTRY (C)): reactivations 24/11/2003, 02/06/2004, 06/07/2004,
 *    16/07/2004, each after a plain SL with no ENTRY SL 2.
 * 4. 3% rule: each (re)activation's own entry-day Low is its ORIGINAL
 *    SL. Once the entry's ratcheting reference low has moved MORE than 3%
 *    below that original SL, any LATER day with Close below the original
 *    SL and Low >= 0.20 below it is a plain ENTRY SL.
 * Confirmed real-data (ICICIBANK.NS): INVALID SAR ENTRY (RED 2, C) SL
 * 21/11/2005, ENTRY SL 2 22/11/2005 -> no next-green 24/11/2005;
 * reactivates 12/12/2005 above the ratchet high 101.09 (02/12/2005);
 * original SL 100.16 (3% = 97.16), reference low ratchets 98.39 /
 * 96.37 / 93.05. BAR ENTRY (D) SL 06/02/2013, ENTRY SL 2 07/02/2013 ->
 * only above 224.00 (31/01/2013). INVALID SAR ENTRY (RED 2, F) SL
 * 25/11/2025 -> next green 27/11/2025 -> SL 02/12/2025 -> only above
 * 1400.00 (01/12/2025). */
export class ReentryGate {
  chainHigh = 0;
  slRefLow = 0;
  requireRatchet = false;
  origSl = 0;
  deep = false;
  reactivated = false;
  lastEntryPrice = 0;
  /** The first ENTRY of a new chain (its base just formed / reformed). */
  startChain(cur: Day): void {
    this.chainHigh = cur.h;
    this.requireRatchet = false;
    this.reactivated = false;
    this.onOpen(cur);
  }
  /** An ENTRY (first or reactivated) opened on this candle: the ratchet
   * high and the 3% rule both start again from this day. */
  onOpen(cur: Day): void {
    this.origSl = cur.l;
    this.deep = false;
    this.chainHigh = cur.h;
  }
  /** Rule 4 -- the 3% SL, checked while the ENTRY is active. */
  deepSl(cur: Day): boolean {
    return this.deep && cur.c < this.origSl - EPS && this.origSl - cur.l >= THRESH - EPS;
  }
  /** End of an active day, after the entry's own reference low ratchet. */
  afterActiveDay(cur: Day, entryRefLow: number): void {
    if (cur.h > this.chainHigh) this.chainHigh = cur.h;
    if (entryRefLow < this.origSl * 0.97 - EPS) this.deep = true;
  }
  /** A plain ENTRY SL on this candle (base still alive). */
  onPlainSl(cur: Day): void {
    this.slRefLow = cur.l;
    this.requireRatchet = false;
    if (cur.h > this.chainHigh) this.chainHigh = cur.h;
  }
  /** A waiting day; returns the entry price if the ENTRY reactivates on
   * this candle, else null. */
  waitingDay(prev: Day, cur: Day): number | null {
    const preHigh = this.chainHigh;
    if (!this.requireRatchet) {
      if (slShape(cur, this.slRefLow)) this.requireRatchet = true; // ENTRY SL 2
      else if (cur.l < this.slRefLow) this.slRefLow = cur.l;
    }
    let price: number | null = null;
    if (this.requireRatchet) {
      if (breakoutShape(prev, cur, preHigh)) price = preHigh + THRESH;
    } else if (breakoutShape(prev, cur, prev.h)) {
      price = prev.h + THRESH;
    }
    if (cur.h > this.chainHigh) this.chainHigh = cur.h;
    if (price !== null && gapUpHeld(cur, price)) price = null;
    if (price !== null) {
      price = gapUpEntry(price, cur);
      this.reactivated = true;
      this.lastEntryPrice = price;
      this.onOpen(cur);
    }
    return price;
  }
}

// --------------------------------------------------------------------
// BAR / BAR ENTRY -- DTF TZ BUY's own continuation ladder, replacing the
// old plain-breakout "DTF TZ BUY ENTRY" (Stage 2). Mirrors
// lib/tarTbar.ts's TAR/TBAR mechanics closely (same continuous
// RED1->RED2 tracker, same parent/child dependency, same nested
// BAR1/BAR2 "routine" phase) -- just anchored on DTF TZ BUY itself
// instead of a WTF BAR milestone, and freshly (re)created every time
// Stage 1 (TZ BUY) itself (re)forms: "active TZ BUY is mandatory" -- TZ
// BUY's own SL wipes this whole structure outright, requiring TZ BUY's
// own mandatory reactivation (above its own earlier reference high,
// unchanged Stage 1 behavior) before a brand new BAR/BAR ENTRY window
// can start. See PRIME_TREND_RULEBOOK.md for the full derivation.
//
// PRIME TREND now only confirms once BAR ENTRY (or REAR ENTRY / REAR
// RE-ENTER) is active -- a bare BAR (tier 1, pre-escalation) alone is
// never reported as a PRIME TREND entry, same filter rule as before, now
// applied one tier later.
//
// BAR ENTRY SL (entry-only scope -- REAR deferred for now): per the
// user's own correction, a CLEAN BAR ENTRY SL (BAR itself independently
// still valid) follows the exact SAME rule as a combined BAR SL + BAR
// ENTRY SL -- there is no direct, same-step BAR ENTRY reactivation
// anymore. Either way, BAR must reform first -- gated above the BAR
// ENTRY reference high this structure reached (quietly climbing while
// waiting, same as any other frozen-reference reform elsewhere in this
// file) -- then escalates to BAR ENTRY again the ordinary way, on its
// own later breakout.
export class BarRedGate {
  constructor(public refHigh: number, public refLow: number) {}
}
export function stepBarRed(red: BarRedGate, prev: Day, cur: Day): "confirmed" | "invalid" | "continuing" {
  if (cur.h > red.refHigh && cur.h - red.refHigh >= THRESH - EPS && cur.c >= red.refHigh) return "invalid";
  if (cur.h > red.refHigh) red.refHigh = cur.h;
  if (cur.l < red.refLow) {
    const red2Holds = cur.h <= prev.h && red.refLow - cur.l >= THRESH - EPS && cur.c <= red.refLow + EPS;
    if (red2Holds) return "confirmed";
    red.refLow = cur.l;
  }
  return "continuing";
}
export function isBarRed1Shape(prev: Day, cur: Day): boolean {
  return cur.h <= prev.h && cur.l < prev.l && prev.l - cur.l >= THRESH - EPS && cur.c <= prev.l;
}

type BarMode = "SEEK_LEVEL_ENTRY" | "SEEK_BAR" | "BAR_ACTIVE" | "BAR_ENTRY_ACTIVE" | "SEEK_REACTIVATION" | "SEEK_BAR_ENTRY_REACTIVATION" | "SEEK_NEW_BAR";

function sideForBarLevel(level: number): "BAR ENTRY" | "REAR ENTRY" | "REAR RE-ENTER" {
  return level === 0 ? "BAR ENTRY" : level === 1 ? "REAR ENTRY" : "REAR RE-ENTER";
}

class BarLevelState {
  mode: BarMode;
  level: number;
  entryGate = new ReentryGate();
  // DTF BAR formations (open: false -- an escalation, closes the door to
  // a new junior) and bare DTF BAR SLs (open: true -- reopens it), for
  // the main Stage 2 track only. See computeDtfBarDoorEvents.
  barLog: { date: string; open: boolean }[] | null = null;
  // Whether a FRESH RED1->RED2 has confirmed specifically while THIS BAR
  // ENTRY instance was already active -- the nested BAR1/BAR2 cascade
  // needs its own dedicated post-formation RED1-RED2. Same shape as the
  // WTF engine's own TZ BUY2 -> RED1-RED2 -> BAR1 cascade. Reset to false
  // every time a fresh BAR ENTRY forms.
  nestedDoorOpen = false;
  newBarReady = false;
  red: BarRedGate | null = null;
  everSawRed1 = false; // persists even after `red` resolves -- unlocks BAR-seeking permanently
  // Set true the first time a COMBINED BAR ENTRY SL (BAR's own SL also
  // breached, same candle or sequential) establishes `topRef` as a real
  // reactivation gate, never reset while this BarLevelState lives. A
  // CLEAN BAR ENTRY SL (BAR itself still active) never sets this -- per
  // the user's latest correction, that case reforms unrestricted via
  // SEEK_BAR instead (see stepBarLevel's own comments). From the moment
  // this IS set, topRef is a PERMANENT, monotonically non-decreasing
  // floor for the rest of this TZ BUY episode -- it must keep climbing on
  // every later High reached, in ANY mode, including while a bare,
  // pre-escalation BAR is itself seeking or re-seeking after its OWN SL
  // (same ratchet shape lib/primeTrendBarTheory.ts's own Bar1LevelState
  // already uses for its analogous gate). Without this flag, the bare-SL
  // branch below wrongly treated every post-gate bare BAR exactly like a
  // virgin, never-gated one.
  gateEstablished = false;
  topRef: number;

  barRefHigh = 0;
  barRefLow = 0;
  barActivationPrice: number | null = null; // fixed snapshot at BAR's own formation
  // The date BAR (tier 1) most recently (re)formed -- for the live
  // screener's own "BAR"/"PBAR" tab (distinct from rowEntryDate, which is
  // tier 2's own formation date). barRefHighDate tracks when barRefHigh
  // was last set, whether at formation or a later quiet climb -- so it
  // always equals "the date of the running Highest High since formation",
  // same convention as rowHH/rowHHDate for tier 2.
  barFormationDate: string | null = null;
  barRefHighDate: string | null = null;
  barEntryRefHigh = 0;
  barEntryRefLow = 0;

  rowEntryDate: string | null = null;
  rowEntryPrice: number | null = null;
  rowHH = 0;
  rowHHDate: string | null = null;

  nestedMode: "NONE" | "SEEK_BAR1" | "BAR1_ACTIVE" | "BAR2_ACTIVE" = "NONE";
  nestedRefHigh = 0;
  nestedRefLow = 0;
  nestedEntryDate: string | null = null;
  nestedEntryPrice: number | null = null;
  nestedHH = 0;
  nestedHHDate: string | null = null;

  constructor(level: number, topRefFloor: number | null) {
    this.level = level;
    this.topRef = topRefFloor ?? 0;
    this.mode = topRefFloor === null ? "SEEK_BAR" : "SEEK_LEVEL_ENTRY";
  }
}

/** Advances one BAR/BAR ENTRY level by one candle -- see lib/tarTbar.ts's
 * `stepLevel` for the closely-related mechanics this mirrors (that
 * file's own module docstring documents the shared derivation).
 * `opened`/`closed` are this level's own BAR ENTRY row lifecycle;
 * `nestedClosed` is the nested BAR1->BAR2 cycle's own row (gets its own
 * visible row, overlapping this level's own row).
 *
 * REAR is deferred for now (entry-only scope) -- a decisive BAR SL
 * (BAR's own SL, which always wipes BAR ENTRY with it) always reforms
 * directly, never escalates. Confirmed event chains, DTF-side only:
 *   TZ BUY -> TZ BUY SL -> TZ BUY (reactivates above TZ BUY's own
 *     highest reference high -- unchanged Stage 1 behavior).
 *   BAR -> BAR SL (pre-escalation, never reached BAR ENTRY) -> BAR
 *     (unrestricted -- a plain day-over-day breakout, no reference to
 *     clear first; "it can occur immediately").
 *   BAR -> BAR ENTRY -> BAR ENTRY SL, BAR itself still active (clean,
 *     BAR's own SL not also breached) -> BAR (unrestricted, same shape
 *     as the pre-escalation case above -- reforms immediately on the
 *     1st qualifying breakout candle, no reference to clear first) ->
 *     BAR ENTRY (ordinary escalation above *this new* BAR's own
 *     reference high, on a later candle). Per the user's latest
 *     correction -- reverses an earlier rule that gated this specific
 *     reform above the old BAR ENTRY reference high via
 *     SEEK_REACTIVATION.
 *   BAR -> BAR ENTRY -> BAR SL (combined: BAR's own SL also breached,
 *     always wipes BAR ENTRY with it) -> BAR (reforms above the *BAR
 *     ENTRY* reference high, gated via SEEK_REACTIVATION below, never
 *     unrestricted) -> BAR ENTRY (ordinary escalation above this new
 *     BAR's own reference high, on a later candle).
 * Every "reference high" above is the running highest high reached
 * since that tier's own formation/reactivation, continuously updated by
 * quiet-climb tracking -- never just the literal high on the day it
 * first formed. */
// Per the user's own rule (2026-12-11), the mirror of the gap-up entry
// rule: a day that OPENS below a position's exit price cannot fill there --
// the exit is that day's own open instead.
export function gapDownExit(exitPrice: number, cur: Day): number {
  return cur.o < exitPrice ? cur.o : exitPrice;
}

// Per the user's own rule (2026-12-11): an entry or reactivation day that
// OPENS above the entry price cannot fill there -- the entry is that day's
// open + THRESH instead. Only ever applied on a day the entry is already
// confirmed (every entry needs the close above its reference).
// Per the user's own rule (2026-12-11) for an ENTRY's own SL on a day that
// OPENS below the SL price: the SL needs the day to extend at least THRESH
// below its own open. A gap-down day that does not extend that far and does
// not close below the SL price is no SL at all -- just a new reference low.
export function gapHeld(cur: Day, slPrice: number): boolean {
  return cur.o < slPrice - EPS && cur.o - cur.l < THRESH - EPS && cur.c >= slPrice - EPS;
}

// Exit price of an ENTRY's own SL: the SL price itself, unless the day
// opened below it -- then the open if the day extended THRESH below that
// open, otherwise the close (which is below the SL price, or it would not
// be an SL at all -- see gapHeld).
export function entrySlExit(slPrice: number, cur: Day): number {
  if (cur.o >= slPrice - EPS) return slPrice;
  if (cur.o - cur.l >= THRESH - EPS) return cur.o;
  return Math.min(cur.c, slPrice);
}

//
// Refined (2026-12-11): the open + THRESH fill needs the day's High to
// extend at least THRESH above its open; if it doesn't, the entry is the
// close instead (the close is at or above the entry price -- otherwise
// gapUpHeld says there is no entry at all).
export function gapUpEntry(entryPrice: number, cur: Day): number {
  if (cur.o <= entryPrice) return entryPrice;
  if (cur.h - cur.o >= THRESH - EPS) return cur.o + THRESH;
  return Math.max(cur.c, entryPrice);
}

// Mirror of gapHeld for an ENTRY: a day that opens above the entry price,
// never extends THRESH above its open, and closes below the entry price is
// no entry at all -- the day's High just becomes the new reference high.
export function gapUpHeld(cur: Day, entryPrice: number): boolean {
  return cur.o > entryPrice + EPS && cur.h - cur.o < THRESH - EPS && cur.c < entryPrice - EPS;
}

function stepBarLevel(
  s: BarLevelState,
  prev: Day,
  cur: Day,
  barTheoryOpenNow: boolean
): ReturnType<typeof stepBarLevelRaw> {
  const r = stepBarLevelRaw(s, prev, cur, barTheoryOpenNow);
  if (r.opened) r.opened.price = gapUpEntry(r.opened.price, cur);
  if (r.closed) r.closed.exitPrice = entrySlExit(r.closed.exitPrice, cur);
  if (r.nestedClosed) r.nestedClosed.exitPrice = entrySlExit(r.nestedClosed.exitPrice, cur);
  return r;
}

function stepBarLevelRaw(
  s: BarLevelState,
  prev: Day,
  cur: Day,
  barTheoryOpenNow: boolean
): {
  opened: { price: number } | null;
  closed: { exitType: string; exitPrice: number } | null;
  nestedClosed: { entryDate: string; entryPrice: number; exitPrice: number; hh: number; hhDate: string } | null;
} {
  let opened: { price: number } | null = null;
  let closed: { exitType: string; exitPrice: number } | null = null;
  let nestedClosed: { entryDate: string; entryPrice: number; exitPrice: number; hh: number; hhDate: string } | null = null;

  if (s.mode === "SEEK_LEVEL_ENTRY") {
    if (breakoutShape(prev, cur, s.topRef)) {
      s.topRef = Math.max(s.topRef, cur.h);
      s.mode = "SEEK_BAR";
    }
    return { opened, closed, nestedClosed };
  }

  // --- the one continuous RED1->RED2 tracker, independent of BAR/BAR ENTRY state ---
  if (s.red === null) {
    if (isBarRed1Shape(prev, cur)) {
      s.red = new BarRedGate(cur.h, cur.l);
      s.everSawRed1 = true;
    }
  } else {
    const result = stepBarRed(s.red, prev, cur);
    if (result === "confirmed") {
      s.red = null;
      if (s.mode === "BAR_ENTRY_ACTIVE") s.nestedDoorOpen = true;
      if (s.mode === "SEEK_NEW_BAR") s.newBarReady = true;
    } else if (result === "invalid") {
      s.red = null;
    }
  }

  switch (s.mode) {
    case "SEEK_BAR": {
      if (!s.everSawRed1) break;
      if (breakoutShape(prev, cur, prev.h)) {
        s.barRefHigh = cur.h;
        s.barRefLow = cur.l;
        s.barActivationPrice = cur.h;
        s.barFormationDate = cur.date;
        s.barRefHighDate = cur.date;
        s.mode = "BAR_ACTIVE";
        s.barLog?.push({ date: cur.date, open: false });
      }
      break;
    }
    case "BAR_ACTIVE": {
      if (breakoutShape(prev, cur, s.barRefHigh) && !gapUpHeld(cur, s.barRefHigh + THRESH)) {
        // Per the user's own rule: "If BAR THEORY entry is in progress
        // and has occurred before the PRIME TREND BAR ENTRY then PRIME
        // TREND entry cannot overlap the BAR ENTRY." Hold the escalation
        // back -- quiet climb only, same as any other new high -- for as
        // long as BAR THEORY already holds an older, still-open position
        // for this same letter. Confirmed real-data (ICICIBANK.NS,
        // letter C): TAR ENTRY (BAR THEORY) opens 2004-09-21 and stays
        // open; PRIME TREND's own BAR would otherwise escalate
        // 2004-12-24 and again 2005-03-02/03 -- both must stay
        // suppressed until that BAR THEORY position itself closes.
        if (barTheoryOpenNow) {
          s.barRefHigh = cur.h;
          s.barRefHighDate = cur.date;
          break;
        }
        // Ladder entry price: barRefHigh as it stood before this candle, +
        // THRESH -- same convention as every other tier1->tier2 formation.
        const entryPrice = s.barRefHigh + THRESH;
        s.topRef = Math.max(s.topRef, cur.h);
        s.barEntryRefHigh = cur.h;
        s.barEntryRefLow = cur.l;
        s.rowHH = cur.h;
        s.rowHHDate = cur.date;
        s.mode = "BAR_ENTRY_ACTIVE";
        s.entryGate.startChain(cur);
        // Fresh BAR ENTRY instance -- the nested cascade needs its own
        // dedicated post-formation RED1-RED2, not a stale doorOpen from
        // possibly before BAR itself even formed.
        s.nestedDoorOpen = false;
        s.nestedMode = "NONE";
        opened = { price: entryPrice };
        break;
      }
      const slNow = slShape(cur, s.barRefLow);
      if (!slNow && cur.h > s.barRefHigh && cur.h - s.barRefHigh >= ANY) {
        s.barRefHigh = cur.h;
        s.barRefHighDate = cur.date;
      }
      if (!slNow && cur.l < s.barRefLow) s.barRefLow = cur.l;
      if (slNow) {
        s.topRef = Math.max(s.topRef, s.barRefHigh);
        // Pre-escalation SL: unrestricted ONLY while no reactivation gate
        // has ever been established yet (a virgin ladder's own first bare
        // cycle). Once a BAR ENTRY SL has established topRef as a real
        // gate, EVERY later reform -- bare or not -- stays gated above it
        // (see gateEstablished's own comment).
        s.mode = s.gateEstablished ? "SEEK_REACTIVATION" : "SEEK_BAR";
        s.barLog?.push({ date: cur.date, open: true });
      }
      break;
    }
    case "BAR_ENTRY_ACTIVE": {
      if (cur.h > s.rowHH) {
        s.rowHH = cur.h;
        s.rowHHDate = cur.date;
      }
      const barSlNow = slShape(cur, s.barRefLow);
      const entryPlainSlNow = slShape(cur, s.barEntryRefLow) && !gapHeld(cur, s.barEntryRefLow - THRESH);
      const entryDeepSlNow = !entryPlainSlNow && s.entryGate.deepSl(cur);
      const entrySlNow = entryPlainSlNow || entryDeepSlNow;
      if (!barSlNow && cur.h > s.barRefHigh && cur.h - s.barRefHigh >= ANY) {
        s.barRefHigh = cur.h;
        s.barRefHighDate = cur.date;
      }
      if (!barSlNow && cur.l < s.barRefLow) s.barRefLow = cur.l;
      if (!entrySlNow && cur.h > s.barEntryRefHigh && cur.h - s.barEntryRefHigh >= ANY) s.barEntryRefHigh = cur.h;
      if (!entrySlNow && cur.l < s.barEntryRefLow) s.barEntryRefLow = cur.l;
      if (!entrySlNow) s.entryGate.afterActiveDay(cur, s.barEntryRefLow);

      if (barSlNow) {
        // Decisive (combined): BAR's own SL always means BAR ENTRY is
        // gone too -- BAR ENTRY is an escalation of BAR, it cannot
        // outlive it. Per the user's own rule: "NEXT GREEN WILL BE BAR
        // FOLLOWED BY BAR ENTRY WHICH WILL BE ABOVE THE BAR reference
        // high... irrespective of whether RED1-RED2 has completed" --
        // BAR itself died too, so it reforms unrestricted (the 1st
        // qualifying breakout candle, same shape as a virgin SEEK_BAR
        // formation, no reference to clear first), then BAR ENTRY
        // escalates ordinarily above *this new* BAR's own reference
        // high, via the unchanged BAR_ACTIVE escalation path below.
        // `topRef` still accumulates (read by the outer TZ BUY-level
        // reactivation threshold) even though it no longer gates THIS
        // reform. Exit price is ALWAYS BAR ENTRY's own (tighter)
        // reference, same as the clean case below, not BAR's own wider
        // one -- whether both breach the same candle or not, the
        // trade's own exit is defined by its own entry-level stop; the
        // "BAR SL" half of a combined event is a structural signal for
        // how reformation proceeds, not a different exit price.
        // Modeled at the exact qualifying threshold distance below that
        // reference (same "ref +/- THRESH" convention entry price
        // already uses), not the literal Low of the SL day. Confirmed
        // exact match via KALYANKJIL (ref 117.70 -> exit 117.50) and
        // COCHINSHIP (ref 266.50 -> exit 266.30).
        // Per the user's own rule: BAR reactivates ABOVE THE HIGHEST
        // HIGH reached at any point between the original BAR ENTRY and
        // this BAR SL -- including every intermediate BAR ENTRY SL/
        // reactivation cycle in between, even one whose own high was
        // LOWER than an earlier cycle's (the earlier, higher one still
        // governs). `topRef` is exactly this accumulated max -- gated
        // reform via SEEK_REACTIVATION, never unrestricted.
        s.topRef = Math.max(s.topRef, s.barRefHigh, s.barEntryRefHigh);
        s.gateEstablished = true;
        const exitType = entrySlNow ? "DTF BAR SL + DTF BAR ENTRY SL" : "DTF BAR SL (wipes ENTRY)";
        closed = { exitType, exitPrice: s.barEntryRefLow - THRESH };
        s.mode = "SEEK_REACTIVATION";
        s.nestedMode = "NONE";
        break;
      }
      if (entrySlNow) {
        // Clean (BAR itself not also breached, still active): per the
        // user's own rule, BAR ENTRY reactivates directly, one step, on
        // the very next "green" (plain day-over-day breakout) candle --
        // no reference level to clear at all. BAR itself was never
        // touched, so no new "BAR" instance forms in this path --
        // irrespective of whether RED2 has confirmed, before or after
        // this SL: as long as BAR itself is intact, next green is BAR
        // ENTRY. `topRef` still accumulates this instance's own peak
        // (Math.max, never shrinks) so that IF a later BAR SL ever does
        // follow -- this cycle or a later reactivation's -- the correct,
        // highest-ever reference is still on record for that reform.
        s.topRef = Math.max(s.topRef, s.barRefHigh, s.barEntryRefHigh);
        closed = { exitType: "DTF BAR ENTRY SL", exitPrice: (entryDeepSlNow ? s.entryGate.origSl : s.barEntryRefLow) - THRESH };
        const wasReactivated = s.entryGate.reactivated;
        s.entryGate.onPlainSl(cur);
        // User's rule (LT review): after a REACTIVATED BAR ENTRY's SL, the
        // next entry needs RED1 -> RED2 (before, on or after the SL day),
        // then a fresh BAR, then BAR ENTRY above it.
        if (process.env.BAR_REENTRY_RULE === "1" && wasReactivated) {
          s.newBarReady = s.nestedDoorOpen;
          s.mode = "SEEK_NEW_BAR";
        } else s.mode = "SEEK_BAR_ENTRY_REACTIVATION";
        s.nestedMode = "NONE";
        break;
      }

      // --- nested BAR1/BAR2 "routine" phase, once THIS BAR ENTRY's own
      // fresh post-formation RED1-RED2 has confirmed (not just doorOpen,
      // which may have gone true earlier, even before BAR formed) ---
      if (s.nestedDoorOpen && s.nestedMode === "NONE") s.nestedMode = "SEEK_BAR1";
      if (s.nestedMode === "SEEK_BAR1") {
        if (breakoutShape(prev, cur, prev.h)) {
          s.nestedRefHigh = cur.h;
          s.nestedRefLow = cur.l;
          s.nestedMode = "BAR1_ACTIVE";
        }
      } else if (s.nestedMode === "BAR1_ACTIVE") {
        if (breakoutShape(prev, cur, s.nestedRefHigh) && !gapUpHeld(cur, s.nestedRefHigh + THRESH)) {
          const nestedEntryPrice = gapUpEntry(s.nestedRefHigh + THRESH, cur);
          s.nestedRefHigh = cur.h;
          s.nestedRefLow = cur.l;
          s.nestedEntryDate = cur.date;
          s.nestedEntryPrice = nestedEntryPrice;
          s.nestedHH = cur.h;
          s.nestedHHDate = cur.date;
          s.nestedMode = "BAR2_ACTIVE";
        } else {
          const nSlNow = slShape(cur, s.nestedRefLow);
          if (!nSlNow && cur.h > s.nestedRefHigh && cur.h - s.nestedRefHigh >= ANY) s.nestedRefHigh = cur.h;
          if (!nSlNow && cur.l < s.nestedRefLow) s.nestedRefLow = cur.l;
          if (nSlNow) s.nestedMode = "SEEK_BAR1";
        }
      } else if (s.nestedMode === "BAR2_ACTIVE") {
        if (cur.h > s.nestedHH) {
          s.nestedHH = cur.h;
          s.nestedHHDate = cur.date;
        }
        const nSlNow = slShape(cur, s.nestedRefLow) && !gapHeld(cur, s.nestedRefLow);
        if (!nSlNow && cur.h > s.nestedRefHigh && cur.h - s.nestedRefHigh >= ANY) s.nestedRefHigh = cur.h;
        if (!nSlNow && cur.l < s.nestedRefLow) s.nestedRefLow = cur.l;
        if (nSlNow) {
          // Door already open, unrestricted reform at the SAME level
          // (does not promote). Gets its own visible row, overlapping the
          // still-open outer BAR ENTRY/REAR ENTRY row.
          nestedClosed = {
            entryDate: s.nestedEntryDate as string,
            entryPrice: s.nestedEntryPrice as number,
            exitPrice: s.nestedRefLow,
            hh: s.nestedHH,
            hhDate: s.nestedHHDate as string,
          };
          s.nestedMode = "SEEK_BAR1";
        }
      }
      break;
    }
    case "SEEK_REACTIVATION": {
      // Per the user's own later removal of the one-time RED1->RED2
      // fast lane this case used to have here: "IF BAR SL also triggers
      // after or along with the BAR ENTRY, always clear the historical
      // high" -- no exceptions, regardless of birthTier/doorOpen. BAR
      // reforms ONLY by clearing the accumulated topRef (the running
      // highest-ever high), never on a bare unrestricted next-green.
      // Confirmed real-data (ICICIBANK.NS, letter E): without this
      // removal, a combined failure's own reactivation wrongly fired
      // 2014-12-18 on a plain next-green (315.45) instead of clearing
      // the real 332.77 high reached 2014-12-04.
      if (breakoutShape(prev, cur, s.topRef)) {
        s.topRef = Math.max(s.topRef, cur.h);
        s.barRefHigh = cur.h;
        s.barRefLow = cur.l;
        s.barActivationPrice = cur.h;
        s.barFormationDate = cur.date;
        s.barRefHighDate = cur.date;
        s.mode = "BAR_ACTIVE";
        s.barLog?.push({ date: cur.date, open: false });
      } else if (cur.h > s.topRef) {
        s.topRef = cur.h;
      }
      break;
    }
    case "SEEK_NEW_BAR": {
      if (slShape(cur, s.barRefLow)) {
        s.topRef = Math.max(s.topRef, s.barRefHigh);
        s.gateEstablished = true;
        s.mode = "SEEK_REACTIVATION";
        break;
      }
      s.topRef = Math.max(s.topRef, cur.h);
      if (cur.l < s.barRefLow) s.barRefLow = cur.l;
      if (s.newBarReady && breakoutShape(prev, cur, prev.h)) {
        s.barRefHigh = cur.h;
        s.barRefLow = cur.l;
        s.barActivationPrice = cur.h;
        s.barFormationDate = cur.date;
        s.barRefHighDate = cur.date;
        s.mode = "BAR_ACTIVE";
        s.barLog?.push({ date: cur.date, open: false });
      }
      break;
    }
    case "SEEK_BAR_ENTRY_REACTIVATION": {
      // BAR itself is still alive while waiting here -- its own SL can
      // still happen before BAR ENTRY ever reactivates. If it does, BAR
      // has now died too (a sequential combined failure, same as if
      // both had failed on the same candle) -- fall back to SEEK_BAR
      // (fresh, unrestricted BAR reform) instead of reactivating BAR
      // ENTRY directly. Confirmed real-data (ICICIBANK.NS): BAR ENTRY SL
      // 2015-02-02 (BAR itself still alive, barRefLow 315.86) -> BAR
      // itself SL's 2015-02-03 (Low 313.73, closes 315.09 below 315.86)
      // -- BAR ENTRY cannot simply reactivate after that; a fresh BAR
      // must reform first.
      const barSlNow = slShape(cur, s.barRefLow);
      if (!barSlNow && cur.h > s.barRefHigh && cur.h - s.barRefHigh >= ANY) s.barRefHigh = cur.h;
      if (!barSlNow && cur.l < s.barRefLow) s.barRefLow = cur.l;
      if (barSlNow) {
        // BAR reactivates above the accumulated highest-ever high
        // (topRef), gated via SEEK_REACTIVATION -- same rule as the
        // same-candle combined case above, not unrestricted.
        s.topRef = Math.max(s.topRef, s.barRefHigh);
        s.gateEstablished = true;
        s.mode = "SEEK_REACTIVATION";
        break;
      }
      // "Next green" -- plain day-over-day breakout, no reference level
      // to clear at all (same unrestricted shape a virgin BAR formation
      // uses, NOT TAR ENTRY's own frozen-reference reactivation -- that
      // was the wrong model to copy here). Confirmed real-data
      // (ICICIBANK.NS): BAR ENTRY SL 2003-11-19 (ratcheted high 48.78) ->
      // 2003-11-24 (High 44.55, clears 2003-11-21's own High 42.73 by
      // threshold, closes above it) reactivates BAR ENTRY directly, even
      // though 44.55 never comes close to the old 48.78. Same rule
      // before or after SAR -- per the user's own correction: "This will
      // have logic common before or after SAR."
      // Next green, or above the chain's ratchet high once ENTRY SL 2 or a
      // failed reactivation has happened -- see ReentryGate.
      const reEntryPrice = s.entryGate.waitingDay(prev, cur);
      if (reEntryPrice !== null) {
        const entryPrice = reEntryPrice;
        s.barEntryRefHigh = cur.h;
        s.barEntryRefLow = cur.l;
        s.rowHH = cur.h;
        s.rowHHDate = cur.date;
        s.mode = "BAR_ENTRY_ACTIVE";
        s.nestedDoorOpen = false;
        s.nestedMode = "NONE";
        opened = { price: entryPrice };
      }
      break;
    }
  }

  return { opened, closed, nestedClosed };
}

// Per the user's own display rule: the entire SAR/INVALID SAR/INVALID SAR
// ENTRY ladder's own occurrence/SL/reactivation mechanics are UNCHANGED
// regardless of display -- this governs display only, never what gets
// computed. Every real step of the ladder -- "SAR", "SAR SL",
// "INVALID SAR", "INVALID SAR SL", "INVALID SAR ENTRY" (a reactivation
// after SEEK_REACTIVATION uses this same plain label, not a separate
// "REACTIVATED" variant -- per the user's own later correction),
// "INVALID SAR ENTRY SL", "SAR 2" -- is shown; only the internal
// "... HH"/"... LL" reference-tracking labels (never real events, just
// bookkeeping for the next SAR/INVALID SAR breach's own reference high/
// low) stay backend-only.
export function isSarLadderLabelDisplayed(label: string): boolean {
  return !label.endsWith(" HH") && !label.endsWith(" LL");
}

// --------------------------------------------------------------------
// INVALID SAR / INVALID SAR ENTRY -- a modification to BAR THEORY's own
// DTF SAR, confirmed against real data (PAYTM) rather than derived from
// spec text. Once SAR fires, it is no longer necessarily a dead end:
//
//   SAR -> (SAR LL, quiet ratchet down) -> INVALID SAR -> (quiet climb) ->
//   INVALID SAR ENTRY
//
// INVALID SAR: same shape as INVALID RED1 -- a candle that clears SAR's
// own reference high (seeded at the SAR-firing candle's own High) by
// >=0.20 pts with Close confirming at/above it. SAR's own reference LOW
// ratchets down quietly in the meantime (SAR LL) on any new, non-decisive
// lower low -- confirmed, no decisive-breach/"fresh SAR" path has been
// exercised against real data yet, so none is implemented here.
//
// Once invalidated, a NEW reference starts at the invalidating candle's
// own High (same "tier-1 initializes at cur.h" shape as BAR1/TAR) and
// climbs quietly until a full breakoutShape confirms: that confirmation
// is INVALID SAR ENTRY, a real reportable entry (price = ref + THRESH).
//
// Confirmed, VERIFIED exactly against PAYTM (two full cycles):
//   SAR 2025-03-10 -> INVALID SAR 2025-03-11 (ref 694.95, the SAR day's
//   own High) -> INVALID SAR ENTRY 2025-03-18 @720.50 (ref climbed
//   718.95 -> 720.30, breakout 03-18).
//   SAR 2025-09-29 -> SAR LL 2025-09-30 @1097.40 -> INVALID SAR
//   2025-10-01 (ref 1145.00) -> INVALID SAR ENTRY 2025-10-03 @1152.10.
//
// Confirmed rules NOT yet exercised against real data (implemented here
// as literally as stated, flagged for correction once a worked example
// exercises them):
//   - While INVALID SAR ENTRY is active (or seeking invalidation/entry --
//     i.e. from the moment SAR fires), ordinary BAR THEORY (TAR ENTRY,
//     BAR 1 - BAR 2) produces NO reported rows at all -- their own state
//     machines keep running internally ("recording in the backend", for
//     continuity into any future RED1->RED2->BAR cascade) but nothing is
//     shown. Confirmed via PAYTM: the TAR ENTRY/BAR 1 - BAR 2 rows the
//     unmodified engine computes inside either INVALID SAR ENTRY window
//     are explicitly suppressed.
//   - INVALID SAR ENTRY's own SL ("SAR ENTRY SL") -- confirmed exact
//     match 2026-01-23 @1142.00 (the reference low, never ratcheted
//     since entry since no pullback ever undercut it until that candle).
//   - Reactivation after SAR ENTRY SL races three ways: above INVALID SAR
//     ENTRY's own frozen reference high, or TAR forming, or BAR 2 (the
//     nested cascade's own escalation) forming -- whichever occurs first.
//     TAR THEORY's own suppression lifts during this race (that's the
//     whole point of the race), and resumes if INVALID SAR ENTRY itself
//     wins it.
//   - SAR exits two ways: (1) INVALID SAR ENTRY's own SL, or (2) a fresh
//     WTF RED2 re-arming and firing the ordinary recurring SAR again.
//     Path (2), firing again, is "SAR 2" ONLY if NO invalidation occurred
//     since the previous SAR fired; if one did, it's just a fresh SAR,
//     and the whole INVALID-SAR cycle restarts from scratch. SAR 2 is
//     PRIME TREND's own terminal exit -- confirmed: "NO SAR 2" for the
//     2025-09-29 SAR specifically because 2025-03-11's INVALID SAR
//     already happened in between. Post SAR 2, it is plain BAR THEORY
//     for the rest of this instance -- no more of this layer.
type InvalidSarMode = "SEEK_INVALID" | "INVALID_SAR_ACTIVE" | "SEEK_REFORM" | "ENTRY_ACTIVE" | "SEEK_REACTIVATION";

export class InvalidSarState {
  mode: InvalidSarMode = "SEEK_INVALID";
  entryGate = new ReentryGate();
  // Highest ratchet high of this INVALID SAR's own INVALID SAR ENTRY chain
  // (every activation and every wait for reactivation) -- a later INVALID
  // SAR re-form must clear it. Per the user's own rule (2026-12-07):
  // "INVALID SAR occurs above the previous INVALID SAR ENTRY RATCHET HIGH".
  // Confirmed real-data (WOCKPHARMA): INVALID SAR ENTRY 22/06/2006, ratchet
  // high 367.59 on 29/06/2006, reactivated 13/07, both SLs 18/07/2006 --
  // the re-formed INVALID SAR is 07/09/2006, not 21/08 or 05/09/2006.
  entryChainHigh = 0;
  refHigh: number;
  refLow: number;
  frozenEntryRefHigh = 0;
  // Per the user's own rule: SAR 2 no longer ends the watch -- but the
  // ORIGINAL SAR's own reference high keeps ratcheting up exactly as it
  // always did (same quiet "SAR HH" mechanism, completely undisturbed by
  // SAR 2), and clearing IT is still the real, front-end "INVALID SAR".
  // SAR 2 additionally seeds its OWN, separate, lower shadow reference
  // (this day's own High/Low) that ratchets the same way ("SAR 2 HH"/
  // "SAR 2 LL", never displayed, same as the main ladder's own HH/LL)
  // -- clearing THIS one is "INVALID SAR 2", backend-only (never shown
  // on the front end; the real "INVALID SAR" against the main,
  // continuously-ratcheted refHigh is what matters there). Confirmed
  // real-data (ICICIBANK.NS): SAR 12/06/2006 (refHigh 91.82) -> SAR 2
  // 13/06/2006 (shadow seeded at 84.71) -> shadow ratchets to 87.27
  // 14/06/2006 -> INVALID SAR 2 15/06/2006 (clears 87.27, backend) ->
  // INVALID SAR 16/06/2006 (clears the ORIGINAL 91.82, front end) --
  // refHigh never left 91.82 the whole time. null until SAR 2 fires.
  sar2RefHigh: number | null = null;
  sar2RefLow: number | null = null;
  // Per the user's own rule: once SAR 2 has confirmed for this cycle, a
  // FURTHER decisive breach below it is not recorded again -- it stays
  // silent (no event at all, not even a quiet ratchet) until something
  // on the upside happens (INVALID SAR 2 or INVALID SAR). Cleared only
  // when a genuinely fresh SAR cycle begins (freshSarNow, or escalating
  // into INVALID_SAR_ACTIVE), never by SAR 2 itself recurring.
  sar2Confirmed = false;
  // This SAR life is a reactivated SAR (a fresh re-arm after the ladder's
  // INVALID SAR SL or SAR SL), and the ratchet high it re-armed under: the
  // last INVALID SAR / INVALID SAR ENTRY ratchet high, still climbing on
  // every new high while waiting.
  reactivatedSar = false;
  preReactivationRatchet = 0;
  // Seeded at the bare "INVALID SAR SL" day's own Low when entering
  // SEEK_REFORM -- see that case's own comment for why.
  reformFloor = 0;
  // True from a bare "SAR SL" (SEEK_INVALID's own near-miss) until the
  // next real SAR fire -- while true, a decisive breach of refLow is
  // just a FRESH "SAR" (the stopped-out watch restarting), not "SAR 2".
  // Confirmed real-data (DIXON.NS, the hidden RED2(B.3) 2025-05-26 SAR
  // cycle): 2025-06-04 SAR SL -> 2025-06-13's decisive breach of the
  // SAR-SL-ratcheted refLow (14381) is the user's own given "SAR", NOT
  // "SAR 2" -- SAR 2 only confirms later (2025-06-19) off THIS fresh
  // SAR's own fresh refLow (14127, itself climbed via the ordinary
  // 2025-06-16 "SAR LL"). Without this flag the mechanism wrongly
  // treats the SAR-SL-ratcheted low as if it were an un-stopped-out
  // SAR's own reference, ending the whole cycle 6 days early.
  sarSlSinceLastSar = false;

  // The lowest Low ever seen since this SAR first fired -- persists,
  // monotonically non-increasing, across EVERY later INVALID
  // SAR/reform/SL cycle, no matter how much the price rallies back up
  // in between. All the LOCAL, tactical ref/reformFloor reseeds in this
  // state machine stay exactly as they were (a fresh INVALID SAR/reform
  // still reseeds to that day's own Low, same as always) -- this value
  // is used only to GATE SEEK_REFORM's own terminal "fresh SAR" check:
  // a decisive breach of the LOCAL reformFloor is not yet a real "SAR"
  // unless it ALSO breaches this persisting historical floor. Per the
  // user's own rule: "if SAR SL or INVALID SAR occurs, the next SAR
  // occurs BELOW THE EARLIER SAR's OWN reference low" -- the ORIGINAL
  // one, not whatever a later, higher-seated local reform happened to
  // reseed reformFloor to. Confirmed real-data (DIXON.NS, RED2(A)
  // 2022-01-24): the original SAR ratchets refLow down to 3936.95 by
  // 2022-02-22; the INVALID SAR/reform/SL chain that follows (through
  // 2022-04-12's own INVALID SAR SL, reformFloor reseeded locally to
  // that day's own higher Low, 4315.55) never comes back down near
  // 3936.95 on its own -- so the OLD code treated 4315.55 as the
  // decisive floor, firing a (wrong) "SAR" the moment it was merely
  // LOCALLY breached, on 2022-04-18. The real floor is still 3936.95 --
  // not breached until 2022-05-04 (Low 3780.00), the user's own given
  // "SAR" there, with "SAR LL" on 2022-05-06 and the real "SAR 2" only
  // on 2022-05-10.
  historicalFloor: number;

  rowEntryDate: string | null = null;
  rowEntryPrice: number | null = null;
  rowHH = 0;
  rowHHDate: string | null = null;

  // INVALID SAR's own reference low, frozen at the moment INVALID SAR
  // escalates into INVALID SAR ENTRY (ENTRY_ACTIVE overwrites `refLow`
  // with the entry day's own low for its own SL/HH mechanics -- this
  // keeps INVALID SAR's own, separate reference alive underneath).
  // User's own rule: "INVALID SAR SL will occur below INVALID SAR
  // REFERENCE LOW and INVALID SAR ENTRY SL will occur below the INVALID
  // SAR ENTRY REFERENCE LOW... INVALID SAR SL CAN ONLY OCCUR BELOW
  // INVALID SAR REFERENCE LOW." Confirmed real-data (ICICIBANK.NS):
  // INVALID SAR 2005-11-14 seeds refLow 94.16 -> INVALID SAR ENTRY
  // 2005-11-16 overwrites refLow to 95.45 (its own entry-day low) ->
  // INVALID SAR ENTRY SL 2005-11-21 (exit 95.45) -> SEEK_REACTIVATION.
  // 2005-11-22's Close (94.54) sits BELOW 95.45 but ABOVE 94.16 -- not a
  // real "INVALID SAR SL" since it never breaches INVALID SAR's own
  // 94.16 reference; the old code wrongly fired SL here by comparing
  // against the ENTRY's frozen 95.45 instead.
  invalidSarOwnRefLow: number;

  // True from the moment this cycle FIRST reaches an open INVALID SAR
  // ENTRY position, forever after (through its own SL, reactivation,
  // anything) -- distinguishes an already-committed, live cycle from a
  // merely-armed/never-yet-opened watch. Used solely to protect an
  // already-open (or already-opened-at-least-once) cycle from the
  // fresh-BAR-2 kill-switch below, which is meant for a watch that never
  // got this far, not one already mid-position -- see that switch's own
  // comment. Confirmed real-data (ICICIBANK.NS): without this, BAR
  // 2(C.3) forming 2005-11-14 wipes out the INVALID SAR ENTRY that opened
  // 2005-11-16, erasing its own already-confirmed 2005-11-21 SL and
  // subsequent reactivation outright.
  everOpened = false;

  constructor(refHigh: number, refLow: number) {
    this.refHigh = refHigh;
    this.refLow = refLow;
    this.historicalFloor = refLow;
    this.invalidSarOwnRefLow = refLow;
  }
}

function stepInvalidSar(s: InvalidSarState, prev: Day, cur: Day): ReturnType<typeof stepInvalidSarRaw> {
  const r = stepInvalidSarRaw(s, prev, cur);
  if (r.opened) r.opened.price = gapUpEntry(r.opened.price, cur);
  if (r.closed) r.closed.exitPrice = entrySlExit(r.closed.exitPrice, cur);
  return r;
}

function stepInvalidSarRaw(
  s: InvalidSarState,
  prev: Day,
  cur: Day
): {
  invalidSarNow: boolean;
  sarSlNow: boolean;
  sar2Now: boolean;
  // SAR 2's own shadow reference clearing -- backend-only, never the
  // front-end "INVALID SAR" (see InvalidSarState.sar2RefHigh's own
  // comment). Real but never displayed, same convention as the "... HH"
  // bookkeeping labels elsewhere in this ladder.
  invalidSar2Now: boolean;
  // A decisive refLow breach that is just a FRESH "SAR" re-arm, not
  // terminal "SAR 2" -- fires only when a "SAR SL" happened since the
  // last real SAR (see InvalidSarState.sarSlSinceLastSar's own comment).
  freshSarNow: boolean;
  // The level a fresh SAR re-arm broke (see PostBarSl2Checkpoint.level).
  sarLevel: number | null;
  // The bare, pre-escalation "INVALID SAR SL" (INVALID_SAR_ACTIVE's own
  // decisive SL, reforming unrestricted via SEEK_REFORM) -- a real,
  // named event (see this case's own comment below), but one that
  // changes neither refHigh nor refLow, so a caller detecting
  // checkpoints purely by comparing before/after ref values (as
  // postBarSl2Race and simulateDtfAll's own sarCheckpoints both do)
  // would otherwise silently miss it entirely. Confirmed real-data
  // (DIXON.NS): this is exactly the transition between the already-
  // confirmed 24/02/22 and 07/03/22 "INVALID SAR SL" checkpoints.
  invalidSarSlNow: boolean;
  opened: { price: number } | null;
  closed: { exitType: string; exitPrice: number } | null;
} {
  let invalidSarNow = false;
  let sarSlNow = false;
  let sar2Now = false;
  let invalidSar2Now = false;
  let freshSarNow = false;
  let sarLevel: number | null = null;
  let invalidSarSlNow = false;
  let opened: { price: number } | null = null;
  let closed: { exitType: string; exitPrice: number } | null = null;

  switch (s.mode) {
    case "SEEK_INVALID": {
      // Must be the real breakoutShape (including cur.l >= prev.l), same
      // as every other breakout check in this file -- confirmed via
      // COCHINSHIP: 2024-12-27 (High 1539.05 clears the 1520 ref by far
      // more than THRESH, Close confirms at the high) looked like a
      // qualifying invalidation, but its Low (1445) undercut 2024-12-26's
      // own Low (1450) -- failing cur.l >= prev.l -- so it must NOT
      // count. The real first invalidation is 2024-12-30 (Low 1473.50 >=
      // 2024-12-27's Low 1445).
      // Per the user's own rule (2026-12-12): a reactivated SAR whose SAR 2
      // confirmed before any INVALID SAR reactivates INVALID SAR only above
      // the earlier INVALID SAR / INVALID SAR ENTRY ratchet high (whichever
      // occurred last) -- the same as if the SAR had never reactivated.
      const reactivatedAfterSar2 = s.reactivatedSar && s.sar2Confirmed;
      if (reactivatedAfterSar2) {
        if (breakoutShape(prev, cur, s.preReactivationRatchet)) {
          invalidSarNow = true;
          s.refHigh = cur.h;
          s.refLow = cur.l;
          s.mode = "INVALID_SAR_ACTIVE";
          s.sar2RefHigh = null;
          s.sar2RefLow = null;
          s.sar2Confirmed = false;
          s.reactivatedSar = false;
          break;
        }
        if (cur.h > s.preReactivationRatchet) s.preReactivationRatchet = cur.h;
        if (cur.h > s.refHigh) s.refHigh = cur.h;
        if (cur.l < s.refLow) s.refLow = cur.l;
        break;
      }
      if (cur.h > s.preReactivationRatchet) s.preReactivationRatchet = cur.h;
      if (breakoutShape(prev, cur, s.refHigh)) {
        invalidSarNow = true;
        s.reactivatedSar = false;
        s.refHigh = cur.h;
        s.refLow = cur.l;
        s.mode = "INVALID_SAR_ACTIVE";
        s.sar2RefHigh = null;
        s.sar2RefLow = null;
        s.sar2Confirmed = false;
        break;
      }
      // "INVALID SAR 2" -- SAR 2's own shadow reference (seeded at that
      // day's own High/Low, ratcheting the same quiet way as the main
      // ladder's own "SAR 2 HH"/"SAR 2 LL") gets cleared before the
      // ORIGINAL SAR's own, higher, continuously-ratcheting reference
      // does. Backend-only -- never the front-end "INVALID SAR", which
      // is reserved for clearing s.refHigh itself. Checked only once a
      // SAR 2 has actually seeded the shadow (sar2RefHigh !== null).
      if (
        s.sar2RefHigh !== null &&
        s.sar2RefLow !== null &&
        breakoutShape(prev, cur, s.sar2RefHigh)
      ) {
        invalidSar2Now = true;
        s.sar2RefHigh = cur.h;
        s.sar2RefLow = cur.l;
        break;
      }
      // "SAR SL" -- confirmed: the upside shape alone (High clears the
      // ref by >=THRESH, Close confirms at/above it) is satisfied, but
      // the Low undercuts the previous day's own Low, failing
      // breakoutShape's guard, so it must NOT be called "INVALID SAR".
      // Still a real, named event (not silently absorbed into the
      // ordinary quiet ratchet): it becomes the new reference high for
      // INVALID SAR, and the reference low becomes whichever is lower,
      // the earlier SAR low or this day's own lower low -- exactly the
      // same ratchet the ordinary path below performs, just under its
      // own label since the day's shape is otherwise a near-miss
      // invalidation, not an ordinary quiet day.
      if (cur.h > s.refHigh && cur.h - s.refHigh >= THRESH - EPS && cur.c >= s.refHigh) {
        sarSlNow = true;
        s.refHigh = cur.h;
        if (cur.l < s.refLow) s.refLow = cur.l;
        s.sarSlSinceLastSar = true;
        break;
      }
      if (slShape(cur, s.refLow)) {
        // A DECISIVE breach of SAR's own reference low, before any
        // invalidation (upside clearance) ever happened -- "SAR 2": the
        // downtrend re-confirms itself outright, terminating the whole
        // INVALID SAR mechanism for good, same terminal event the
        // recurring DTF SAR's own fresh-RED2 refiring produces (just a
        // different trigger). Confirmed via DIXON: 23/08/21 SAR seeds
        // refLow 3900.00 (that day's own Low) -> 24/08/21 decisively
        // breaks it (Low 3760.00, gap 140 >= THRESH, Close 3818.75
        // confirming below) -- SAR 2, straight back to plain BAR THEORY.
        // A merely non-decisive lower low (no close confirmation, or too
        // small a gap) stays the ordinary quiet "SAR LL" ratchet below.
        //
        // UNLESS a "SAR SL" happened since the last real SAR fired --
        // then this watch was already stopped out once, and a decisive
        // breach of its SL-ratcheted reference is just a FRESH "SAR"
        // (the mechanism restarting), not "SAR 2". Confirmed via DIXON
        // (hidden RED2(B.3), 2025-05-26): 2025-06-04 SAR SL ratchets
        // refLow to 14381 -> 2025-06-13 decisively breaches 14381, but
        // this is the user's own given "SAR" (fresh re-arm, refLow then
        // reseeded at 2025-06-13's own Low 14203) -- real "SAR 2" only
        // confirms 2025-06-19, off that fresh SAR's own further-ratcheted
        // refLow (14127, via 2025-06-16's ordinary "SAR LL").
        if (s.sarSlSinceLastSar) {
          freshSarNow = true;
          s.reactivatedSar = true;
          s.preReactivationRatchet = s.refHigh;
          sarLevel = s.refLow;
          s.refHigh = cur.h;
          s.refLow = cur.l;
          s.sarSlSinceLastSar = false;
          s.sar2RefHigh = null;
          s.sar2RefLow = null;
          s.sar2Confirmed = false;
          break;
        }
        // Per the user's own rule: "once DTF SAR 2 is coded then next
        // candle below 1st SAR 2 need not be recorded as SAR 2 again...
        // SAR 2 cannot be recorded again below the active SAR 2." Once
        // SAR 2 has already confirmed for this cycle, a further decisive
        // breach of refLow is simply not an event at all -- no update,
        // no ratchet, nothing -- until an upside clearance (INVALID SAR
        // 2 or INVALID SAR) happens instead. Confirmed real-data
        // (ICICIBANK.NS): SAR 2 30/06/2008 -> 01/07/2008 decisively
        // breaches the same refLow again -- genuinely no event that day.
        if (s.sar2Confirmed) break;
        // Per the user's own rule: INVALID SAR -> INVALID SAR ENTRY
        // keeps running after SAR 2 confirms -- but the ORIGINAL SAR's
        // own refHigh must NOT reset here; it keeps ratcheting exactly
        // as it always did (see InvalidSarState.sar2RefHigh's own
        // comment), and clearing IT is still the real "INVALID SAR".
        // Only refLow resets (to this day's own Low) -- otherwise it
        // stays frozen at its stale pre-SAR-2 value and, in a genuine
        // continuing downtrend, the SAME already-decisive breach
        // re-satisfies slShape again on every later day, firing "SAR 2"
        // over and over (confirmed real-data, ICICIBANK.NS: ~20 repeat
        // "SAR 2" firings through Nov-Dec 2021 with nothing re-arming
        // the watch in between). sar2RefHigh/sar2RefLow seed the NEW
        // shadow ladder this SAR 2 opens, at this day's own High/Low.
        sar2Now = true;
        s.refLow = cur.l;
        s.sar2RefHigh = cur.h;
        s.sar2RefLow = cur.l;
        s.sar2Confirmed = true;
        break;
      }
      if (cur.h > s.refHigh) s.refHigh = cur.h;
      if (cur.l < s.refLow) s.refLow = cur.l; // "SAR LL"
      if (s.sar2RefHigh !== null && cur.h > s.sar2RefHigh) s.sar2RefHigh = cur.h; // "SAR 2 HH"
      if (s.sar2RefLow !== null && cur.l < s.sar2RefLow) s.sar2RefLow = cur.l; // "SAR 2 LL"
      break;
    }
    case "INVALID_SAR_ACTIVE": {
      // Same shape as BAR1_ACTIVE: escalation checked first, then a
      // decisive SL against the running reference low -- a bare,
      // pre-escalation SL ("INVALID SAR SL") produces no row (Filter
      // rule, nothing ever escalated) and reforms UNRESTRICTED, directly
      // back into this same tier via SEEK_REFORM, never back to
      // SEEK_INVALID. Confirmed via DIXON: 23/02/22 INVALID SAR ->
      // 24/02/22 INVALID SAR SL -> 25/02/22 INVALID SAR (reform) ->
      // 07/03/22 INVALID SAR SL.
      if (breakoutShape(prev, cur, s.refHigh) && !gapUpHeld(cur, s.refHigh + THRESH)) {
        const entryPrice = s.refHigh + THRESH;
        s.invalidSarOwnRefLow = s.refLow;
        s.refHigh = cur.h;
        s.refLow = cur.l;
        s.rowHH = cur.h;
        s.rowHHDate = cur.date;
        s.mode = "ENTRY_ACTIVE";
        s.entryGate.startChain(cur);
        s.entryChainHigh = cur.h;
        opened = { price: entryPrice };
        break;
      }
      const slNow = slShape(cur, s.refLow);
      // Real-data bug (ICICIBANK.NS hypothetical, confirmed): the SL
      // day's own High can still be a genuine new extreme even though
      // its Low is what triggers the SL -- the ordinary quiet-ratchet
      // High update must NOT be skipped just because slNow is also
      // true, or SEEK_REFORM's own gated reform check (just below, which
      // reads this frozen s.refHigh) is left comparing against a STALE,
      // too-low reference and reforms a day early. Confirmed: SL day
      // (103,99,99.50) against refHigh 102 -- without this, refHigh
      // stays frozen at 102 and the very next day's High (102.90) wrongly
      // looks like a reform; with it, refHigh ratchets to 103 and the
      // real reform only confirms two days later, once price actually
      // clears 103. The Low side is deliberately left untouched here --
      // refLow's own story on an SL day is reformFloor, not this field.
      if (cur.h > s.refHigh && cur.h - s.refHigh >= ANY) s.refHigh = cur.h;
      if (!slNow && cur.l < s.refLow) s.refLow = cur.l;
      if (slNow) {
        s.reformFloor = cur.l;
        s.mode = "SEEK_REFORM";
        invalidSarSlNow = true;
        // Per the user's own rule (2026-12-15): the INVALID SAR SL candle
        // can itself reactivate the SAR, when it also closes below the
        // lowest low seen since this SAR first fired -- the same breach
        // SEEK_REFORM checks on a later day. Confirmed real-data
        // (BHARTIARTL, RED2(A) 30/08/2004): INVALID SAR SL and SAR
        // (reactivated) both 09/09/2004.
        if (cur.l <= s.historicalFloor && cur.c <= s.historicalFloor + EPS) {
          freshSarNow = true;
          s.reactivatedSar = true;
          s.preReactivationRatchet = s.refHigh;
          sarLevel = s.historicalFloor;
          s.refHigh = cur.h;
          s.refLow = cur.l;
          s.mode = "SEEK_INVALID";
          s.sarSlSinceLastSar = false;
        }
      }
      break;
    }
    case "SEEK_REFORM": {
      // Gated reform, above the FROZEN reference high from this cycle's
      // own most recent INVALID SAR life (`s.refHigh`, carried over
      // unchanged from INVALID_SAR_ACTIVE's own last value when the bare
      // SL fired) -- NOT an unrestricted breakout against yesterday's
      // own High. Confirmed real-data bug (DIXON.NS): with the
      // unrestricted check, a breakout on 2022-03-14 (which clears only
      // prev.h, not the still-live 4454.55 reference) wrongly reformed
      // INVALID SAR right there -- the correct read is that 14/03, 16/03
      // and 17/03/22 are just this same reference's own quiet climb
      // ("SAR HH"), with the real reform only confirming on 2022-04-05
      // once price finally clears it (by which point it has climbed to
      // 4690). Getting this ordering wrong is what let 2022-04-05's real
      // reform be misread as an ENTRY escalation instead (the erroneous
      // 14/03 reform had already put the state in INVALID_SAR_ACTIVE,
      // so 05/04's breakout landed as an escalation of an
      // already-active cycle rather than the reform itself).
      if (breakoutShape(prev, cur, s.refHigh)) {
        s.refHigh = cur.h;
        s.refLow = cur.l;
        s.mode = "INVALID_SAR_ACTIVE";
        break;
      }
      // A decisive breach of the bare SL day's own (LOCAL) Low is a
      // FRESH "SAR" reactivation -- NOT "SAR 2" directly -- but ONLY
      // once it ALSO breaches the historical floor (the lowest Low ever
      // seen since this SAR first fired, persisting across every
      // reform in between). A local reformFloor reseeded by an
      // intervening INVALID SAR SL can sit well ABOVE that historical
      // floor after a big rally-then-pullback; breaching merely that
      // local value is not yet a real "SAR" -- it's still just this
      // same reform-floor's own quiet climb downward, same "SAR LL"
      // ratchet as any other non-decisive day. Confirmed real-data
      // (DIXON.NS, RED2(A) 2022-01-24): 2022-04-12's own INVALID SAR SL
      // reseeds reformFloor to that day's Low (4315.55); 2022-04-18
      // locally breaches it, but the user's own given rule -- "SAR 2
      // cannot occur below the previous RED2['s SAR reference] ... new
      // SAR will occur BELOW the earlier SAR ref low" -- means nothing
      // real happens there: the historical floor (3936.95, set
      // 2022-02-22) isn't breached until 2022-05-04 (Low 3780.00),
      // which is the real "SAR"; "SAR LL" on 2022-05-06, "SAR 2" on
      // 2022-05-10. Per the user's own rule: post SAR, once INVALID SAR
      // or SAR SL has triggered, SAR must reactivate (below the
      // breached reference low) before SAR 2 can occur at all; SAR 2 is
      // reserved for a decisive breach of THAT reactivated watch's own
      // reference, not this one.
      //
      // The historical-floor breach needs its OWN close confirmation
      // (cur.c <= historicalFloor + EPS), not just the Low -- confirmed
      // real-data (BSE.NS, RED2(A) 2022-04-18/25-anchored cycle):
      // 2022-05-06's Low (268.52) clears the local reformFloor (276.83)
      // AND the historical floor (270.67, set 2022-04-25) alike, but its
      // Close (274.45) does NOT confirm below 270.67 -- so this is NOT
      // yet a real "SAR" either, just reformFloor's own further climb
      // down to 268.52. The real reactivation is 2022-05-09 (Low 257.03,
      // Close 259.25, both clearing 270.67), with "SAR 2" on 2022-05-10.
      if (slShape(cur, s.reformFloor)) {
        if (cur.l <= s.historicalFloor && cur.c <= s.historicalFloor + EPS) {
          freshSarNow = true;
          s.reactivatedSar = true;
          s.preReactivationRatchet = s.refHigh;
          sarLevel = Math.min(s.reformFloor, s.historicalFloor);
          s.refHigh = cur.h;
          // The re-formed SAR's own reference low is THIS day's own Low,
          // same as every other SAR (the first SAR and SEEK_INVALID's own
          // fresh re-arm both seed refLow = cur.l) -- not the older
          // historical floor it just broke. Per the user's own rule, SAR 2
          // needs a close below the SAR's own low. Confirmed real-data
          // (ICICIBANK.NS, BAR SL2(F.9)): SAR 21/01/2025 Low 1192.70;
          // 22/01/2025 Low 1191.80 but Close 1200.45 -- no SAR 2 (it was
          // wrongly measured against the 1215.25 floor).
          s.refLow = cur.l;
          s.mode = "SEEK_INVALID";
          s.sarSlSinceLastSar = false;
          break;
        }
        // Locally decisive, but not yet below the historical floor --
        // just the reform-floor's own quiet climb down, no event.
        s.reformFloor = cur.l;
        if (cur.h > s.refHigh) s.refHigh = cur.h;
        break;
      }
      if (cur.l < s.reformFloor) s.reformFloor = cur.l; // quiet ratchet, same as SEEK_INVALID's own "SAR LL"
      if (cur.h > s.refHigh) s.refHigh = cur.h; // quiet climb of the frozen reform reference ("SAR HH")
      break;
    }
    case "ENTRY_ACTIVE": {
      if (cur.h > s.rowHH) {
        s.rowHH = cur.h;
        s.rowHHDate = cur.date;
      }
      const plainSlNow = slShape(cur, s.refLow) && !gapHeld(cur, s.refLow - THRESH);
      const deepSlNow = !plainSlNow && s.entryGate.deepSl(cur);
      const slNow = plainSlNow || deepSlNow;
      if (!slNow && cur.h > s.refHigh && cur.h - s.refHigh >= ANY) s.refHigh = cur.h;
      if (!slNow && cur.l < s.refLow) s.refLow = cur.l;
      if (!slNow) s.entryGate.afterActiveDay(cur, s.refLow);
      if (s.refHigh > s.entryChainHigh) s.entryChainHigh = s.refHigh;
      // Per the user's own rule: INVALID SAR's OWN reference low keeps
      // ratcheting to every new lower low that closes back above it, while
      // ENTRY is active too -- not frozen at ENTRY's escalation. Confirmed
      // real-data (ICICIBANK.NS): 15/02/2022 Low 743.20 Close 776.05
      // ratchets it, so 16/02/2022 (Low 760.40) is no INVALID SAR SL.
      if (!slShape(cur, s.invalidSarOwnRefLow) && cur.l < s.invalidSarOwnRefLow) s.invalidSarOwnRefLow = cur.l;
      if (slNow) {
        // Real-data bug (ICICIBANK.NS hypothetical, confirmed): matches
        // the same "ENTRY SL" exit-price convention already used for
        // "DTF BAR ENTRY SL" elsewhere in this file (exitPrice = refLow
        // - THRESH, the decisive breakout point, not the raw reference
        // itself) -- confirmed: ref low 102.50 -> exit 102.30.
        closed = { exitType: "SAR ENTRY SL", exitPrice: (deepSlNow ? s.entryGate.origSl : s.refLow) - THRESH };
        s.frozenEntryRefHigh = s.refHigh;
        s.entryGate.onPlainSl(cur);
        s.mode = "SEEK_REACTIVATION";
        // Per the user's own rule (2026-12-04): when the same day also
        // breaks INVALID SAR's OWN reference low decisively, INVALID SAR
        // SL happens that same day too -- not one day later, after the
        // state machine has moved to SEEK_REACTIVATION. Confirmed
        // real-data (ICICIBANK.NS, RED2(F) 27/01/2026): 08/07/2026 (Low
        // 1375.90, Close 1380.60) breaks both INVALID SAR ENTRY's 1410 and
        // INVALID SAR's 1405.90; 13/08/2026 (Low 1406.40, Close 1406.80)
        // breaks both 1412.20 references -- no reactivation may follow.
        if (slShape(cur, s.invalidSarOwnRefLow)) {
          s.reformFloor = cur.l;
          s.refHigh = Math.max(s.refHigh, s.entryChainHigh);
          s.mode = "SEEK_REFORM";
          invalidSarSlNow = true;
        }
      }
      break;
    }
    case "SEEK_REACTIVATION": {
      // "Next green" -- plain day-over-day breakout, no reference level
      // to clear at all: same shape BarLevelState's own
      // SEEK_BAR_ENTRY_REACTIVATION uses (that case's own comment
      // explicitly warns against copying a frozen-reference model here
      // instead -- this case had made exactly that mistake). Per the
      // user's own rule: "PLAIN INVALID SAR ENTRY SL occurs and INVALID
      // SAR is still active, then INVALID SAR ENTRY can reactivate in
      // next green" -- the same Stage-1/Stage-2 shape used everywhere
      // else in this codebase (Stage 1 alive, next green reactivates
      // Stage 2), not a climb back to the old frozen high. Confirmed
      // real-data (ICICIBANK.NS): INVALID SAR ENTRY SL 2005-11-21
      // (frozenEntryRefHigh had ratcheted to 100.18) -> 2005-11-24
      // reactivates (High 98.85 clears 2005-11-23's own High 96.15 by
      // threshold, Close 97.97 confirms above it) -- nowhere near 100.18.
      // Next green, or above the chain's ratchet high once ENTRY SL 2 or a
      // failed reactivation has happened -- see ReentryGate (user's rules,
      // 2026-12-03; supersedes plain next-green-always).
      const reEntryPrice = s.entryGate.waitingDay(prev, cur);
      if (reEntryPrice !== null) {
        const entryPrice = reEntryPrice;
        s.refHigh = cur.h;
        s.refLow = cur.l;
        s.rowHH = cur.h;
        s.rowHHDate = cur.date;
        s.mode = "ENTRY_ACTIVE";
        opened = { price: entryPrice };
        break;
      }
      // Symmetric downside watch, same shape BarLevelState's own
      // SEEK_BAR_ENTRY_REACTIVATION uses (BAR's own wider reference kept
      // alive in the background while waiting for ENTRY to reactivate):
      // a decisive breach of INVALID SAR's OWN reference low (frozen in
      // `s.invalidSarOwnRefLow` at the moment ENTRY first escalated --
      // NOT the ENTRY's own frozen low, `s.refLow`), before reactivation
      // ever happens, is "INVALID SAR SL" (reusing the existing label),
      // dropping down into SEEK_REFORM exactly like INVALID_SAR_ACTIVE's
      // own bare SL does. Per the user's own rule: "INVALID SAR SL will
      // occur below INVALID SAR REFERENCE LOW and INVALID SAR ENTRY SL
      // will occur below the INVALID SAR ENTRY REFERENCE LOW" -- these
      // are two independent references, and INVALID SAR SL must never be
      // measured against INVALID SAR ENTRY's own reference. Confirmed
      // real-data (ICICIBANK.NS): INVALID SAR 2005-11-14 (refLow 94.16)
      // -> INVALID SAR ENTRY 2005-11-16 (refLow reset to 95.45) -> INVALID
      // SAR ENTRY SL 2005-11-21 (exit 95.45) -> 2005-11-22's Close (94.54)
      // sits below 95.45 but ABOVE 94.16 -- not a real breach of INVALID
      // SAR's own 94.16 reference, so no "INVALID SAR SL" here; the old
      // code wrongly fired it by comparing against 95.45 instead.
      const slNow = slShape(cur, s.invalidSarOwnRefLow);
      // Same ratchet while waiting to reactivate (see ENTRY_ACTIVE above).
      // Confirmed real-data (ICICIBANK.NS): 06/05/2022 Low 710.30 Close
      // 719.25 ratchets it to 710.30, so 09/05/2022 (Low 704.45, Close
      // 710.35) is no INVALID SAR SL.
      if (!slNow && cur.l < s.invalidSarOwnRefLow) s.invalidSarOwnRefLow = cur.l;
      // Real-data bug (PAYTM.NS, post-BAR-SL2 DTF SAR, 2026): a High that
      // clears frozenEntryRefHigh without the Close confirming back above
      // it (02/07/26 High 1227.70 Close 1213.40; 03/07/26 High 1231.90
      // Close 1221.40, against frozenEntryRefHigh=1223.00) was silently
      // dropped instead of raising the reactivation reference -- every
      // other mode in this state machine ratchets its own refHigh the
      // same way on a plain ANY-threshold new high (SEEK_INVALID,
      // INVALID_SAR_ACTIVE, ENTRY_ACTIVE); SEEK_REACTIVATION was the one
      // mode with no such ratchet at all. Confirmed: the real
      // reactivation two days later (07/07/26, High 1251.00 Close
      // 1246.00) must breakout above the ratcheted 1231.90, not the
      // stale pre-SL 1223.00.
      if (!slNow && cur.h > s.frozenEntryRefHigh && cur.h - s.frozenEntryRefHigh >= ANY) {
        s.frozenEntryRefHigh = cur.h;
      }
      if (s.frozenEntryRefHigh > s.entryChainHigh) s.entryChainHigh = s.frozenEntryRefHigh;
      if (slNow) {
        s.reformFloor = cur.l;
        s.refHigh = Math.max(s.refHigh, s.entryChainHigh);
        s.mode = "SEEK_REFORM";
        invalidSarSlNow = true;
      }
      break;
    }
  }

  // Unconditional, mode-independent, and -- critically -- AFTER the
  // SEEK_REFORM case above has already used historicalFloor's own PRIOR
  // value: updating it first would make that case's own breach check
  // self-referential (today's own new low trivially satisfies "cur.l <=
  // historicalFloor" against itself) and silently defeat the Close
  // confirmation it's paired with on whichever day happens to set a
  // fresh all-time low. Confirmed real-data (BSE.NS, RED2(A) 2022-04-18):
  // 2022-05-09 (Low 257.03, a fresh all-time low for this race) must
  // compare against 268.52 -- the floor as it stood going INTO today,
  // set 2022-05-06 -- not against itself; Close 259.25 confirms below
  // 268.52 (the user's own given "SAR" reactivation) but would wrongly
  // fail to confirm below its own same-day 257.03. See
  // InvalidSarState.historicalFloor's own comment.
  if (cur.l < s.historicalFloor) s.historicalFloor = cur.l;

  return { invalidSarNow, sarSlNow, sar2Now, invalidSar2Now, freshSarNow, sarLevel, invalidSarSlNow, opened, closed };
}

/** The single, shared checkpoint-recording rule for one stepInvalidSar
 * call -- used identically by postBarSl2Race (its own standalone
 * re-simulation) and simulateDtfAll (the live, already-correct state),
 * so the two can never again drift apart on which transitions are
 * checkpoint-worthy (confirmed real-data, DIXON.NS: both independently
 * missed the bare "INVALID SAR SL" and the "reform" transitions before
 * this was unified -- each caught by comparing refHigh/refLow, which
 * neither of those two transitions actually changes/signals on its own).
 * `modeBefore`/`refHighBefore`/`refLowBefore`/`frozenBefore` must be
 * snapshotted from `s` BEFORE calling stepInvalidSar; `s` and `result`
 * are its state and return value AFTER. Returns [] when the step was a
 * pure no-op (no real transition, no ratchet). Returns an array, not a
 * single nullable checkpoint, because a single wide-range day can
 * ratchet refHigh up AND refLow down at once -- both are real,
 * independent events (confirmed real-data, DIXON.NS, hidden RED2(B.3)
 * 2025-06-16: High 14435 clears the live refHigh 14389 while Low 14127
 * simultaneously undercuts refLow 14203 -- the user's own given trace
 * has BOTH "SAR HH" and "SAR LL" that same day; returning only the
 * first would silently drop one of them). */
function checkpointForInvalidSarStep(
  modeBefore: InvalidSarMode,
  refHighBefore: number,
  refLowBefore: number,
  frozenBefore: number,
  s: InvalidSarState,
  result: ReturnType<typeof stepInvalidSar>,
  cur: Day
): PostBarSl2Checkpoint[] {
  if (result.sar2Now) return [{ date: cur.date, label: "SAR 2", price: cur.l }];
  // Backend-only -- per the user's own rule, clearing SAR 2's own
  // shadow reference is never shown on the front end (only clearing the
  // ORIGINAL SAR's own, continuously-ratcheting reference is the real,
  // displayed "INVALID SAR", handled by the next line).
  if (result.invalidSar2Now) return [];
  if (result.invalidSarNow) return [{ date: cur.date, label: "INVALID SAR", price: cur.h }];
  if (result.invalidSarSlNow && result.closed)
    return [
      { date: cur.date, label: "INVALID SAR ENTRY SL", price: result.closed.exitPrice },
      { date: cur.date, label: "INVALID SAR SL", price: cur.l },
    ];
  if (result.invalidSarSlNow && result.freshSarNow)
    return [
      { date: cur.date, label: "INVALID SAR SL", price: cur.l },
      { date: cur.date, label: "SAR", price: cur.l, level: result.sarLevel ?? undefined },
    ];
  if (result.invalidSarSlNow) return [{ date: cur.date, label: "INVALID SAR SL", price: cur.l }];
  if (result.sarSlNow) return [{ date: cur.date, label: "SAR SL", price: cur.h }];
  if (result.freshSarNow) return [{ date: cur.date, label: "SAR", price: cur.l, level: result.sarLevel ?? undefined }];
  if (result.opened) {
    // Per the user's own later correction (reversing the earlier explicit
    // "bring back the full ladder" decision above): a reactivation after
    // SEEK_REACTIVATION is displayed as plain "INVALID SAR ENTRY" too, not
    // a separate "INVALID SAR ENTRY REACTIVATED" label.
    return [{ date: cur.date, label: "INVALID SAR ENTRY", price: result.opened.price }];
  }
  if (result.closed) return [{ date: cur.date, label: "INVALID SAR ENTRY SL", price: result.closed.exitPrice }];
  const out: PostBarSl2Checkpoint[] = [];
  if (modeBefore === "SEEK_INVALID") {
    if (s.refHigh > refHighBefore) out.push({ date: cur.date, label: "SAR HH", price: s.refHigh });
    if (s.refLow < refLowBefore) out.push({ date: cur.date, label: "SAR LL", price: s.refLow });
  } else if (modeBefore === "INVALID_SAR_ACTIVE") {
    if (s.refHigh > refHighBefore) out.push({ date: cur.date, label: "INVALID SAR HH", price: s.refHigh });
    if (s.refLow < refLowBefore) out.push({ date: cur.date, label: "INVALID SAR LL", price: s.refLow });
  } else if (modeBefore === "SEEK_REFORM") {
    // The reform itself (SEEK_REFORM -> INVALID_SAR_ACTIVE) sets neither
    // invalidSarNow nor any other flag -- detected here by the mode
    // change itself, labeled the same as any other INVALID SAR
    // (re-)confirmation. Otherwise, the frozen reform reference's own
    // quiet climb is "SAR HH" (same label the code's own comment at
    // stepInvalidSar's SEEK_REFORM case already uses).
    if (s.mode === "INVALID_SAR_ACTIVE") return [{ date: cur.date, label: "INVALID SAR", price: s.refHigh }];
    if (s.refHigh > refHighBefore) out.push({ date: cur.date, label: "SAR HH", price: s.refHigh });
  } else if (modeBefore === "ENTRY_ACTIVE") {
    if (cur.h === s.rowHH && s.rowHH > refHighBefore) out.push({ date: cur.date, label: "INVALID SAR ENTRY HH", price: s.rowHH });
    if (s.refLow < refLowBefore) out.push({ date: cur.date, label: "INVALID SAR ENTRY LL", price: s.refLow });
  } else if (modeBefore === "SEEK_REACTIVATION") {
    if (s.frozenEntryRefHigh > frozenBefore) out.push({ date: cur.date, label: "INVALID SAR ENTRY HH", price: s.frozenEntryRefHigh });
  }
  return out;
}

// --------------------------------------------------------------------
// Step 1: run TZEngine once over the WTF series. Alongside the ordinary
// event trace, snapshot every branch's own "2"-tier ref_low BEFORE each
// candle is processed, for EACH of the three anchor families, plus which
// pid currently holds that tier -- used both to resolve a formation event
// to its pid and to detect when an instance's own tier has vanished with
// no explicit exit event (collateral termination).
// --------------------------------------------------------------------

interface FamilySpec {
  form: string;
  hh: string;
  exits: string[];
  barPrefix: string;
}

const FAMILIES: Record<PrimeTrendFamily, FamilySpec> = {
  "TZ BUY 2": { form: "TZ BUY 2(", hh: "TZ BUY 2 HH(", exits: ["TZ BUY 2 SL(", "TZ BUY SL("], barPrefix: "BAR SL2(" },
  "REAR 2": { form: "REAR 2(", hh: "REAR 2 HH(", exits: ["REAR 2 SL(", "REAR SL("], barPrefix: "BAR SL2(" },
  "REAR RE-ENTER 2": {
    form: "REAR RE-ENTER 2(",
    hh: "REAR RE-ENTER 2 HH(",
    exits: ["REAR RE-ENTER 2 SL(", "REAR RE-ENTER SL("],
    barPrefix: "BAR SL2(",
  },
};

const FAMILY_NAMES: PrimeTrendFamily[] = ["TZ BUY 2", "REAR 2", "REAR RE-ENTER 2"];

/** The live Bar2-shaped object for this family on this branch's buy right
 * now, or null if that tier doesn't currently exist for it. */
function tierObject(pc: ParentCycle, family: PrimeTrendFamily): { refLow: number } | null {
  if (pc.buy === null) return null;
  if (family === "TZ BUY 2") return pc.buy.tzBuy2;
  if (family === "REAR 2") return pc.buy.rear !== null ? pc.buy.rear.rear2 : null;
  return pc.buy.rearReenter !== null ? pc.buy.rearReenter.rre2 : null;
}

export interface WtfTraceEntry {
  day: Day;
  events: string[];
  preRefLow: Record<PrimeTrendFamily, Map<number, number>>;
  preBarSlRefLow: Map<string, number>;
  aliveAfter: Map<number, string>;
  hasTierAfter: Record<PrimeTrendFamily, Set<number>>;
  // Letters whose RED2 confirmed on this candle in the engine's own
  // backend log -- including a RED2 withheld from `events` (e.g. while its
  // branch is dormant). PRIME TREND's own SAR watch arms on these too.
  red2Letters?: string[];
}

/** Per the user's own rule: "ALL the junior cycle has to follow the same
 * rule. If senior has higher event then junior cycle will be terminated.
 * It cannot wait for getting SL'd." Builds a (letter, date, bornDate) =>
 * boolean gate -- true from the exact date a SENIOR letter (born earlier
 * or the same date) first reaches a higher tier than this (letter,
 * bornDate) branch currently holds, where tier is: 1 TZ GREEN (spawn), 2
 * RED, 3 TZ BUY, 4 TZ BUY 2, 5 DTF TZ BUY confirm, 6 DTF BAR ENTRY
 * confirm. Fed into TZEngine's own `seniorEscalatedAt` so the branch
 * ACTUALLY deactivates at that point, not merely gets hidden afterward
 * by a downstream display filter (see TZEngine's own constructor
 * comment on `seniorEscalatedAt` for the confirmed real-data bug this
 * closes). Mirrors lib/tarTbar.ts's own wtfJuniorTerminations logic
 * (same tier numbering, same same-WTF-week-different-day exception for
 * DTF-anchored tiers 5/6), ported here rather than imported -- tarTbar.ts
 * itself calls this module's runWtfTrace, so the reverse import would be
 * circular -- and takes the CURRENT round's `trace` directly (via
 * computeStage1Checkpoints/computePrimeTrend's own wtfTraceOverride) so
 * it fits the same fixed-point bootstrap this function's caller already
 * uses for barEntryActiveAt. */
function computeSeniorEscalationGate(
  wtfRows: OhlcRow[],
  dtfRows: OhlcRow[],
  trace: WtfTraceEntry[]
): (letter: string, date: string, bornDate: string) => boolean {
  type Span = { letter: string; bornDate: string; tier: number; diedAt: string | null; tierDates: { tier: number; date: string; endDate?: string | null }[] };
  const spans: Span[] = [];
  const spansByLetter = new Map<string, Span[]>();
  for (const entry of trace) {
    for (const e of entry.events) {
      const spawnMatch = /^TZ GREEN\(([A-Za-z0-9]+)\)$/.exec(e);
      if (spawnMatch) {
        const letter = spawnMatch[1];
        const span: Span = { letter, bornDate: entry.day.date, tier: 1, diedAt: null, tierDates: [{ tier: 1, date: entry.day.date }] };
        spans.push(span);
        if (!spansByLetter.has(letter)) spansByLetter.set(letter, []);
        spansByLetter.get(letter)!.push(span);
        continue;
      }
      // Per the user's own level order (2026-11-29): TZ GREEN < RED < TZ
      // BUY < REAR < TZ BUY 2 < REAR 2 < DTF TZ BUY < DTF BAR < DTF BAR
      // ENTRY. REAR / REAR 2 include the engine's REAR RE-ENTER / REAR
      // RE-ENTER 2 (shown as REAR / REAR 2).
      const m = /^(RED|TZ BUY|TZ BUY 2|REAR|REAR 2|REAR RE-ENTER|REAR RE-ENTER 2)\(([A-Za-z0-9]+)\)$/.exec(e);
      if (m) {
        const [, kind, letter] = m;
        const list = spansByLetter.get(letter);
        const span = list && list.length > 0 ? list[list.length - 1] : undefined;
        if (span === undefined) continue;
        if (kind !== "RED" && span.diedAt !== null) span.diedAt = null;
        const tier =
          kind === "RED" ? 2 : kind === "TZ BUY" ? 3 : kind === "REAR" || kind === "REAR RE-ENTER" ? 3.5 : kind === "TZ BUY 2" ? 4 : 4.5;
        span.tierDates.push({ tier, date: entry.day.date });
        continue;
      }
      const dm = /^(?:TZ GREEN SL|TZ BUY SL|TZ BUY 2 SL)\(([A-Za-z0-9]+)\)$/.exec(e);
      if (dm) {
        const list = spansByLetter.get(dm[1]);
        const span = list && list.length > 0 ? list[list.length - 1] : undefined;
        if (span !== undefined && span.diedAt === null) span.diedAt = entry.day.date;
      }
    }
  }
  for (const inst of computeStage1Checkpoints(wtfRows, dtfRows, trace)) {
    const owner = (spansByLetter.get(inst.letter) ?? []).find((s) => s.tierDates.some((td) => (td.tier === 4 || td.tier === 4.5) && td.date === inst.formationDate));
    if (owner === undefined) continue;
    inst.checkpoints.forEach((c, i) => {
      if (c.label === "TZ BUY") owner.tierDates.push({ tier: 5, date: c.date, endDate: stage1TzBuyEndDate(inst.checkpoints, i) });
    });
  }
  // DTF BAR (tier 5.5): Stage 2's own BAR, ended by its own bare SL.
    for (const inst of computeDtfBarEvents(wtfRows, dtfRows, trace)) {
      const owner = (spansByLetter.get(inst.letter) ?? []).find((sp) => sp.tierDates.some((td) => (td.tier === 4 || td.tier === 4.5) && td.date === inst.formationDate));
      if (owner === undefined) continue;
      inst.events.forEach((e, i) => {
        if (e.open) return;
        const end = inst.events.slice(i + 1).find((x) => x.open);
        owner.tierDates.push({ tier: 5.5, date: e.date, endDate: end !== undefined ? end.date : null });
      });
    }
    for (const r of computePrimeTrend(wtfRows, dtfRows, undefined, trace)) {
    if (r.side !== "BAR ENTRY" || r.level !== 0) continue;
    const owner = (spansByLetter.get(r.letter) ?? []).find((s) => s.tierDates.some((td) => (td.tier === 4 || td.tier === 4.5) && td.date === r.wtfFormationDate));
    if (owner === undefined) continue;
    owner.tierDates.push({ tier: 6, date: r.entryDate, endDate: r.exitType !== "still open" ? r.exitDate : null });
  }
  // ...and PRIME TREND's own BAR / BAR ENTRY that re-forms after its SAR.
  // Confirmed real-data (LT, E): BAR 15/07/2021, BAR ENTRY 22/07/2021 end
  // junior F (TZ BUY 12/07/2021).
  for (const inst of computePrimeTrendCheckpoints(wtfRows, dtfRows, trace)) {
    const owner = (spansByLetter.get(inst.letter) ?? []).find((sp) => sp.tierDates.some((td) => (td.tier === 4 || td.tier === 4.5) && td.date === inst.formationDate));
    if (owner === undefined) continue;
    inst.checkpoints.forEach((c, i) => {
      if (c.label !== "BAR" && c.label !== "BAR ENTRY") return;
      const later = inst.checkpoints.slice(i + 1);
      const end = later.find((x) => x.label === "BAR SL" || (c.label === "BAR ENTRY" && x.label === "BAR ENTRY SL"));
      owner.tierDates.push({ tier: c.label === "BAR" ? 5.5 : 6, date: c.date, endDate: end !== undefined ? end.date : null });
    });
  }
  for (const s of spans) s.tierDates.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const terminated = new Set<Span>();
  const terminations: { letter: string; bornDate: string; terminatedAt: string }[] = [];
  const allTierEvents: { span: Span; tier: number; date: string; endDate: string | null }[] = [];
  for (const s of spans) for (const td of s.tierDates) allTierEvents.push({ span: s, tier: td.tier, date: td.date, endDate: td.endDate ?? null });
  allTierEvents.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.tier - b.tier));

  const wtfDatesForWeekCheck = wtfRows.map((r) => r.date);
  for (const ev of allTierEvents) {
    if (terminated.has(ev.span)) continue;
    if (ev.span.diedAt !== null && ev.span.diedAt <= ev.date) continue;
    if (ev.tier > ev.span.tier) ev.span.tier = ev.tier;
    const dtfWeekStart = ev.tier >= 5 ? containingWeekStart(wtfDatesForWeekCheck, ev.date) : null;
    for (const other of spans) {
      if (other === ev.span || terminated.has(other)) continue;
      if (other.bornDate <= ev.span.bornDate) continue;
      if (other.bornDate > ev.date) continue;
      if (other.diedAt !== null && other.diedAt <= ev.date) continue;
      if (juniorEndedBySenior(ev, other, dtfWeekStart, wtfDatesForWeekCheck)) {
        terminated.add(other);
        terminations.push({ letter: other.letter, bornDate: other.bornDate, terminatedAt: ev.date });
      }
    }
  }

  return (letter: string, date: string, bornDate: string): boolean =>
    terminations.some((t) => t.letter === letter && t.bornDate === bornDate && date >= t.terminatedAt);
}

/** End date of the DTF TZ BUY at checkpoints[i]: its own "TZ BUY SL"
 * (the next one before any later re-confirmation), or null if still open. */
export function stage1TzBuyEndDate(checkpoints: { label: string; date: string }[], i: number): string | null {
  for (let j = i + 1; j < checkpoints.length; j++) {
    if (checkpoints[j].label === "TZ BUY") return null;
    if (checkpoints[j].label === "TZ BUY SL") return checkpoints[j].date;
  }
  return null;
}

/** Senior-over-junior termination rule, shared by the engine's gate
 * (computeSeniorEscalationGate) and the display's termination record
 * (tarTbar.ts's wtfJuniorTerminations), so both always agree.
 *
 * Per the user's own rules:
 * - "If a Junior TZ GREEN cycle confirms and senior cycle trades with an
 *   escalated event then Junior should terminate on the same day/week.
 *   Junior cycle's TZ GREEN SL should not be awaited." A senior event
 *   ABOVE the level the junior has reached ends it at once, on any date.
 *   A junior already at or above the senior's new level ends only when
 *   both escalate on the SAME day.
 * - "Code should count by the end of the week" / "Same week BAR ENTRY SL
 *   triggers then JUNIOR CAN OCCUR": a senior DTF escalation (DTF TZ BUY
 *   = tier 5, DTF BAR ENTRY = tier 6) inside the junior's own birth week
 *   ends the junior only if it is still standing at that week's close --
 *   one that is SL'd within the same week does not.
 * Confirmed real-data (ICICIBANK.NS): D's DTF TZ BUY 04/12/2012 ends TZ
 * GREEN(E) 26/11/2012. */
export function juniorEndedBySenior(
  ev: { tier: number; date: string; endDate: string | null },
  other: { bornDate: string; tier: number; tierDates: { tier: number; date: string }[] },
  dtfWeekStart: string | null,
  wtfDates: string[]
): boolean {
  if (ev.tier >= 5 && dtfWeekStart !== null && other.bornDate === dtfWeekStart) {
    const nextWeek = wtfDates.find((d) => d > dtfWeekStart);
    const standingAtWeekEnd = ev.endDate === null || nextWeek === undefined || ev.endDate >= nextWeek;
    return standingAtWeekEnd && other.tier < ev.tier;
  }
  const otherToday = other.tierDates.find((td) => td.date === ev.date);
  return other.tier < ev.tier || (otherToday !== undefined && otherToday.tier <= ev.tier);
}

/** Branch LETTERS get recycled -- once a branch dies (whether via an
 * explicit SL or via collateral termination from the multi-branch
 * leadership rules, which emits no SL-type event at all), its id frees up
 * and a later, wholly unrelated branch can reuse the same letter. So every
 * snapshot here is keyed by pid (stable for one branch's whole life),
 * never by letter alone -- letter is only resolved from pid at the point
 * of use. */
// Whether the last DTF-aware runWtfTrace settled (two rounds in a row gave
// the same weekly trace). Read by scripts/ruleChecks.ts, which fails loudly
// when it did not -- an unsettled run is where letter-keyed lookups drift.
export let lastWtfSettleConverged = true;

export function runWtfTrace(
  wtfDays: Day[],
  barSl2LogOut?: { label: string; date: string; low: number }[],
  hiddenEventLogOut?: HiddenEventLogEntry[],
  // DTF days, PASSED ONLY by computePrimeTrend's own call path -- when
  // given, runs the DTF-aware race (see the user's own rule: "unless
  // DTF BAR ENTRY is achieved, a new WTF cycle can spawn any time the
  // original cycle is trying to reach it, given a fresh RED1"). Every
  // other caller (lib/tarTbar.ts's own findWindows/misclassified-letter
  // detection, raceFreshLineage's own re-slicing) omits this and keeps
  // getting the exact same DTF-unaware trace as before -- this feature
  // is scoped to PRIME TREND's own computation only, not BAR THEORY's.
  //
  // Iterated to a FIXED POINT, not a fixed two-round bootstrap: the
  // very first round has no DTF-awareness at all (nothing exists yet
  // to seed it with), so by itself it can assign branches/letters on a
  // different schedule than a DTF-aware round does -- the same letter
  // can then mean two DIFFERENT branches between that round and the
  // next. Looked up by letter, that silently answers "has PRIME TREND
  // ever died" about the WRONG branch. Confirmed real-data
  // (ICICIBANK.NS, letter E, 2014): a perfectly live TZ BUY 2 kept
  // climbing right through a window its OWN PRIME TREND had genuinely
  // died in, because the DTF-unaware round's own "E" was an unrelated,
  // much later branch nowhere near this date. Each round here feeds
  // its own resulting trace into the NEXT round's DTF-awareness,
  // repeating until the trace stops changing -- at that point every
  // letter's own PRIME TREND history is self-consistent with the trace
  // that produced it, not frozen on the first, DTF-unaware round's own
  // guess. Capped so a pathological oscillation (never observed) could
  // not hang the computation; every real case converges in 2-3 rounds.
  dtfDays?: Day[]
): WtfTraceEntry[] {
  if (dtfDays !== undefined) {
    const wtfRowsForGate: OhlcRow[] = wtfDays.map((d) => ({ date: d.date, o: d.o, h: d.h, l: d.l, c: d.c }));
    const dtfRowsForGate: OhlcRow[] = dtfDays.map((d) => ({ date: d.date, o: d.o, h: d.h, l: d.l, c: d.c }));
    type GateFn = (letter: string, date: string, bornDate: string) => boolean;
    let trace = runWtfTraceCore(wtfDays, new TZEngine(true));
    let activeAt: GateFn | undefined;
    let everActiveBefore: GateFn | undefined;
    let sar2ConfirmedBefore: GateFn | undefined;
    let seniorEscalatedAt: GateFn | undefined;
    let activeInWeek: GateFn | undefined;
    let dtfDoor: ((letter: string, weekDate: string, bornDate: string) => boolean | undefined) | undefined;
    let sar2ByBarSl2Date: ((barSl2Date: string) => string | null) | undefined;
    // Kept across every settling round: a BAR SL2's week and its SAR 2 are
    // the same whichever round (or letter) found it -- the rounds can
    // alternate without settling (FILATEX 2023).
    const sar2ByBarSl2Week = new Map<string, string>();
    const withHaltHook = (e: TZEngine) => {
      e.sar2DateForBarSl2 = sar2ByBarSl2Date;
      return e;
    };
    const dtfDatesByWeek = new Map<string, string[]>();
    {
      let wi = 0;
      for (const dd of dtfDays) {
        while (wi + 1 < wtfDays.length && wtfDays[wi + 1].date <= dd.date) wi++;
        if (dd.date < wtfDays[0].date) continue;
        const wk = wtfDays[wi].date;
        const arr = dtfDatesByWeek.get(wk) ?? [];
        arr.push(dd.date);
        dtfDatesByWeek.set(wk, arr);
      }
    }
    const MAX_ROUNDS = 20;
    lastWtfSettleConverged = false;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const intervals = barEntryActiveIntervals(wtfRowsForGate, dtfRowsForGate, trace);
      // "BAR SL 2 - SAR - SAR 2 is mandatory for REAR" -- see
      // TZEngine's own sar2EverConfirmedBefore constructor comment.
      // Recomputed each round from the CURRENT round's trace, same as
      // `intervals` above.
      //
      // Per the user's own direct answer: ONLY the BAR SL 2's own SAR ->
      // SAR 2 ladder allows REAR -- a RED 2 ladder's SAR 2 does not. The
      // latest BAR SL2 of this letter (since its bornDate) must have its
      // own SAR 2 confirmed by this date. Same rule the display already
      // applies (tarTbar.ts's invalidRearWindows). Confirmed real-data
      // (ICICIBANK.NS, letter F): BAR SL2(F.2) 07/03/2022 never gets its
      // own SAR 2, so REAR(F) 01/08/2022 / REAR 2(F) 08/08/2022 must not
      // form (RED 2's SAR 2 on 04/03/2022 and 13/05/2022 does not count).
      // barSl2Sar2 is filled just below, in the same pass as pauseDates.
      const barSl2Sar2 = new Map<string, { barSl2Date: string; sar2Date: string | null }[]>();
      // Letter-agnostic: the SAR 2 of a BAR SL2, keyed by the BAR SL2's own
      // week (the same week whatever letter a round's trace gave it).
      sar2ByBarSl2Date = (barSl2Date) => sar2ByBarSl2Week.get(barSl2Date) ?? null;
      sar2ConfirmedBefore = (letter, date, bornDate) => {
        let latest: { barSl2Date: string; sar2Date: string | null } | undefined;
        for (const e of barSl2Sar2.get(letter) ?? []) {
          if (e.barSl2Date < bornDate || e.barSl2Date > date) continue;
          if (latest === undefined || e.barSl2Date > latest.barSl2Date) latest = e;
        }
        return latest !== undefined && latest.sar2Date !== null && date >= latest.sar2Date;
      };
      // `bornDate` excludes any interval that started before this
      // branch itself was even spawned -- letters get recycled across
      // completely unrelated branches over a long enough history, so
      // an interval under this same letter from before `bornDate`
      // necessarily belongs to an earlier, unrelated branch, not this
      // one. See TZEngine's own constructor/ParentCycle.bornDate
      // comments. Confirmed real-data (ICICIBANK.NS): without this, a
      // fresh TZ BUY(D) forming 2012-09-10 wrongly inherited the
      // unrelated 2010-2011 D's own PRIME TREND history.
      const pauseDates = new Map<string, string[]>();
      for (const { day, events } of trace) {
        for (const e of events) {
          const m = /^BAR SL2\(([^)]+)\)$/.exec(e);
          if (!m) continue;
          const letter = m[1].split(".")[0];
          const r = postBarSl2Race(dtfDays, trace, { family: "TZ BUY 2", letter, formationDate: wtfDays[0].date, endDate: day.date, endEvent: e, endPrice: day.l });
          const sl2List = barSl2Sar2.get(letter) ?? [];
          sl2List.push({ barSl2Date: day.date, sar2Date: r !== null ? r.raceTriggeredDate : null });
          if (r !== null && r.raceTriggeredDate !== null && !sar2ByBarSl2Week.has(day.date)) sar2ByBarSl2Week.set(day.date, r.raceTriggeredDate);
          barSl2Sar2.set(letter, sl2List);
          if (r !== null && r.raceTriggeredDate !== null) {
            const list = pauseDates.get(letter) ?? [];
            list.push(r.raceTriggeredDate);
            pauseDates.set(letter, list);
          }
        }
      }
      activeAt = (letter, date, bornDate) => {
        const ivs = (intervals.get(letter) ?? []).filter((iv) => iv.sinceDate >= bornDate);
        const pauses = pauseDates.get(letter) ?? [];
        return ivs.some(
          (iv) =>
            date >= iv.sinceDate &&
            (iv.untilDate === null || date < iv.untilDate) &&
            !pauses.some((p) => p >= iv.sinceDate && p <= date)
        );
      };
      // "Has PRIME TREND ever activated for this letter strictly before
      // this date" -- see TZEngine's own constructor comment. Any
      // interval starting before `date` means it activated at some
      // point already (whether that interval has since closed or is
      // still open).
      everActiveBefore = (letter, date, bornDate) => {
        const ivs = (intervals.get(letter) ?? []).filter((iv) => iv.sinceDate >= bornDate);
        return ivs.some((iv) => iv.sinceDate < date);
      };
      seniorEscalatedAt = computeSeniorEscalationGate(wtfRowsForGate, dtfRowsForGate, trace);
      // "Count by the end of the week": PRIME TREND state at this weekly
      // candle's close (its last daily date) -- a BAR ENTRY that
      // confirms AND gets SL'd inside the same week leaves the week
      // closing with no PRIME TREND, so a junior can still form.
      const roundActiveAt = activeAt;
      activeInWeek = (letter, weekDate, bornDate) => {
        const days = dtfDatesByWeek.get(weekDate) ?? [weekDate];
        return roundActiveAt(letter, days[days.length - 1], bornDate);
      };
      // DTF escalations (close the door to a new junior) and their SLs
      // (reopen it), per letter -- see TZEngine's dtfDoorAtWeekEnd.
      const doorEvents = new Map<string, { date: string; formationDate: string; open: boolean }[]>();
      const addDoor = (letter: string, date: string, formationDate: string, open: boolean) => {
        const list = doorEvents.get(letter) ?? [];
        list.push({ date, formationDate, open });
        doorEvents.set(letter, list);
      };
      for (const inst of computeStage1Checkpoints(wtfRowsForGate, dtfRowsForGate, trace)) {
        for (const c of inst.checkpoints) {
          if (c.label === "TZ BUY") addDoor(inst.letter, c.date, inst.formationDate, false);
          else if (c.label === "TZ BUY SL") addDoor(inst.letter, c.date, inst.formationDate, true);
        }
      }
      // DTF BAR (Stage 2's own BAR) is an escalation too -- per the
      // user's own instruction ("Wire DTF BAR escalation"): it closes the
      // door; its own bare SL reopens it.
      for (const inst of computeDtfBarEvents(wtfRowsForGate, dtfRowsForGate, trace)) {
        for (const e of inst.events) addDoor(inst.letter, e.date, inst.formationDate, e.open);
      }
      for (const r of computePrimeTrend(wtfRowsForGate, dtfRowsForGate, undefined, trace)) {
        if (r.side !== "BAR ENTRY" || r.level !== 0) continue;
        addDoor(r.letter, r.entryDate, r.wtfFormationDate, false);
        if (r.exitType !== "still open") addDoor(r.letter, r.exitDate, r.wtfFormationDate, true);
      }
      dtfDoor = (letter, weekDate, bornDate) => {
        const days = dtfDatesByWeek.get(weekDate);
        if (days === undefined) return undefined;
        const first = days[0];
        const last = days[days.length - 1];
        let pick: { date: string; open: boolean } | undefined;
        for (const e of doorEvents.get(letter) ?? []) {
          if (e.formationDate < bornDate || e.date < first || e.date > last) continue;
          // Latest event of the week wins; on the same day an SL counts
          // after the escalation it ends.
          if (pick === undefined || e.date > pick.date || (e.date === pick.date && e.open)) pick = e;
        }
        return pick?.open;
      };
      const nextTrace = runWtfTraceCore(wtfDays, withHaltHook(new TZEngine(true, activeAt, everActiveBefore, sar2ConfirmedBefore, seniorEscalatedAt, activeInWeek, dtfDoor)));
      const stable = wtfTraceEventsEqual(trace, nextTrace);
      trace = nextTrace;
      if (stable) {
        lastWtfSettleConverged = true;
        break;
      }
    }
    return runWtfTraceCore(
      wtfDays,
      withHaltHook(new TZEngine(true, activeAt, everActiveBefore, sar2ConfirmedBefore, seniorEscalatedAt, activeInWeek, dtfDoor)),
      barSl2LogOut,
      hiddenEventLogOut
    );
  }
  // `true`: this always runs on WEEKLY candles (PRIME TREND's fixed
  // WTF=weekly rule; lib/tarTbar.ts's own findWindows, this function's
  // other caller, is weekly-only too) -- enables the weekly-only bare-
  // BAR-SL-opens-REAR revision (see TZEngine's own constructor comment).
  return runWtfTraceCore(wtfDays, new TZEngine(true), barSl2LogOut, hiddenEventLogOut);
}

function wtfTraceEventsEqual(a: WtfTraceEntry[], b: WtfTraceEntry[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ea = a[i].events;
    const eb = b[i].events;
    if (ea.length !== eb.length) return false;
    for (let j = 0; j < ea.length; j++) {
      if (ea[j] !== eb[j]) return false;
    }
  }
  return true;
}

function runWtfTraceCore(
  wtfDays: Day[],
  engine: TZEngine,
  barSl2LogOut?: { label: string; date: string; low: number }[],
  hiddenEventLogOut?: HiddenEventLogEntry[]
): WtfTraceEntry[] {
  const trace: WtfTraceEntry[] = [];
  for (let i = 1; i < wtfDays.length; i++) {
    const prev = wtfDays[i - 1];
    const cur = wtfDays[i];
    const preRefLow: Record<PrimeTrendFamily, Map<number, number>> = {
      "TZ BUY 2": new Map(),
      "REAR 2": new Map(),
      "REAR RE-ENTER 2": new Map(),
    };
    // BAR SL2's own exit price needs that SPECIFIC BAR lineage's own SL
    // reference low, as it stood before this candle -- not any of the
    // three per-family snapshots above (which only ever track the single
    // top-level "2" tier), since a branch can hold several BAR lineages
    // racing in parallel at once, each with its own separate SL object.
    // Keyed by the lineage's own full label ("B.2"), which is already
    // unique per pid for that pid's whole life (see the branch-letter-
    // recycling note above -- the numeric suffix is never reused within
    // one buy's own bar_sub_counter).
    const preBarSlRefLow = new Map<string, number>();
    for (const [, pc] of engine.branches) {
      if (pc.buy === null) continue;
      for (const lin of pc.buy.barLineages) {
        if (lin.sl !== null) preBarSlRefLow.set(lin.label, lin.sl.refLow);
      }
    }
    for (const [pid, pc] of engine.branches) {
      for (const family of FAMILY_NAMES) {
        const tier = tierObject(pc, family);
        if (tier !== null) preRefLow[family].set(pid, tier.refLow);
      }
    }
    const hiddenBefore = engine.hiddenEventLog.length;
    const events = engine.process(prev, cur);
    const red2Letters = engine.hiddenEventLog
      .slice(hiddenBefore)
      .filter((h) => h.event === "RED2" && h.date === cur.date)
      .map((h) => h.letter);
    const aliveAfter = new Map<number, string>();
    const hasTierAfter: Record<PrimeTrendFamily, Set<number>> = {
      "TZ BUY 2": new Set(),
      "REAR 2": new Set(),
      "REAR RE-ENTER 2": new Set(),
    };
    for (const [pid, pc] of engine.branches) {
      aliveAfter.set(pid, branchLabel(pid));
      for (const family of FAMILY_NAMES) {
        if (tierObject(pc, family) !== null) hasTierAfter[family].add(pid);
      }
    }
    trace.push({ day: cur, events, preRefLow, preBarSlRefLow, aliveAfter, hasTierAfter, red2Letters });
  }
  if (barSl2LogOut) barSl2LogOut.push(...engine.barSl2Log);
  if (hiddenEventLogOut) hiddenEventLogOut.push(...engine.hiddenEventLog);
  return trace;
}

// --------------------------------------------------------------------
// Step 2: every anchor instance and its own window (formation -> that
// instance's own failure), with the exact WTF-side exit price resolved.
// Tracked by pid, not by letter.
// --------------------------------------------------------------------

export interface WtfInstance {
  family: PrimeTrendFamily;
  letter: string;
  formationDate: string;
  endDate: string; // this instance's own failure date, or the last WTF date if it never fails
  endEvent: string | null; // null if it never fails (or fails with no explicit SL-type event) within the data
  endPrice: number | null; // BAR SL2 -> the actual Low of the WTF candle that confirmed BAR SL2 (NOT the pre-break SL reference it broke through -- confirmed PAYTM.NS 09/03/26: BAR SL2's own candle Low 966.70, not the 1023.00 reference it decisively broke); own "2" SL / parent-tier SL -> this tier's own ref_low
}

// Safety valve, not a real-world expectation: a normal stock's history
// produces at most a few dozen formations per family even over decades.
// This exists purely to turn a pathological case (a stock whose price
// data makes this O(trace^2) search -- or the O(dtfDays) DTF simulation
// computePrimeTrendLive later runs per open instance -- blow up) into a
// fast, clean, per-stock failure instead of a serverless invocation that
// hangs long enough to take the whole request down with it. A caught
// exception here is a scanned-stock failure (see the try/catch around
// scanStock() in app/api/screener/route.ts), not a broken feature.
const MAX_INSTANCES_PER_FAMILY = 300;

function wtfInstancesForFamily(
  wtfTrace: WtfTraceEntry[],
  family: PrimeTrendFamily,
  lastDtfDate: string | null
): WtfInstance[] {
  const spec = FAMILIES[family];
  const instances: WtfInstance[] = [];
  // A still-open instance's window must extend through the actual last
  // available DTF trading day, NOT the last WTF trace entry's own date.
  // The WTF trace has one row per week labeled by that week's FIRST
  // trading day (see resampleWeekly's own fix note) -- so once >=2 trading
  // days have elapsed in the current, still-forming week, the WTF trace's
  // last date is EARLIER than today. Falling back to it here used to
  // silently cut the DTF simulation off right at that label, discarding
  // every later real trading day for any currently-open instance: Highest
  // High froze at the entry candle's own high (or, if formation happened
  // on that same label day, never got captured at all and fell back to
  // showing Activation Price), and any Stage 1/2 formation or SL that
  // would only trigger on day 2-5 of the current week was never even
  // evaluated. (Confirmed live, ACMESOLAR.NS/INDORAMA.NS, 2026-09-24.)
  const lastDate = lastDtfDate ?? (wtfTrace.length > 0 ? wtfTrace[wtfTrace.length - 1].day.date : null);
  for (let i = 0; i < wtfTrace.length; i++) {
    const { day, events, aliveAfter } = wtfTrace[i];
    for (const e of events) {
      if (!e.startsWith(spec.form)) continue;
      if (instances.length >= MAX_INSTANCES_PER_FAMILY) {
        throw new Error(
          `PRIME TREND: ${family} formation count exceeded safety cap (${MAX_INSTANCES_PER_FAMILY}) -- likely pathological price data`
        );
      }
      const letter = e.slice(spec.form.length, -1);
      // Which pid does this formation belong to? Whichever pid holds this
      // exact letter right after this candle -- unambiguous.
      let pid: number | null = null;
      for (const [p, l] of aliveAfter) {
        if (l === letter) {
          pid = p;
          break;
        }
      }
      if (pid === null) continue; // shouldn't happen, but don't fabricate an instance if it does

      let endDate = lastDate as string;
      let endEvent: string | null = null;
      let endPrice: number | null = null;

      for (let j = i + 1; j < wtfTrace.length; j++) {
        const {
          day: day2,
          events: evs2,
          preRefLow: pre2,
          preBarSlRefLow: preBarSl2,
          aliveAfter: alive2,
          hasTierAfter: has2,
        } = wtfTrace[j];
        let hit: string | null = null;
        for (const e2 of evs2) {
          for (const exitPrefix of spec.exits) {
            if (e2 === `${exitPrefix}${letter})`) {
              hit = e2;
              endPrice = pre2[family].get(pid) ?? null;
              break;
            }
          }
          if (hit !== null) break;
          if (e2.startsWith(`${spec.barPrefix}${letter}.`)) {
            hit = e2;
            // Real-data bug (PAYTM.NS 09/03/26): this used to report the
            // pre-break SL reference (preBarSl2, 1023.00) that BAR SL2
            // decisively broke THROUGH, not the actual confirming
            // candle's own Low (966.70) -- confirmed by the user against
            // real data ("Reference low is WTF BAR SL2 low 966.70").
            endPrice = day2.l;
            break;
          }
        }
        if (hit !== null) {
          endDate = day2.date;
          endEvent = hit;
          break;
        }
        // Ceiling: this specific pid's own tier has genuinely ended (wiped
        // to None, or the whole branch died) with no explicit SL-type
        // event ever firing -- never search past this.
        if (!alive2.has(pid) || !has2[family].has(pid)) {
          endDate = day2.date;
          endEvent = "collaterally terminated (no explicit SL event)";
          break;
        }
      }
      instances.push({ family, letter, formationDate: day.date, endDate, endEvent, endPrice });
    }
  }
  return instances;
}

function allInstances(wtfTrace: WtfTraceEntry[], lastDtfDate: string | null): WtfInstance[] {
  const instances: WtfInstance[] = [];
  for (const family of FAMILY_NAMES) {
    instances.push(...wtfInstancesForFamily(wtfTrace, family, lastDtfDate));
  }
  instances.sort((a, b) => (a.formationDate < b.formationDate ? -1 : a.formationDate > b.formationDate ? 1 : 0));
  return instances;
}

/** Per the user's own correction: the raw WTF engine's own sibling-spawn
 * rule (`canSpawn`/`eligibleAnchor` in tzEngineWtf.ts) only lets a fresh
 * "TZ GREEN" spawn once the senior branch's own TZ BUY 2 has genuinely
 * failed -- never while it is still alive. But Prime Trend's own DTF-side
 * concern is different: if TZ BUY 2 is alive yet its own DTF TZ BUY
 * (Stage 1) has NOT YET confirmed, and in that gap a wholly independent
 * fresh WTF cycle (TZ GREEN -> RED -> TZ BUY -> TZ BUY 2) would reach ITS
 * OWN DTF TZ BUY first, THAT lineage is the one Prime Trend tracks from
 * there on -- the original is not terminated, just left dormant (simply
 * excluded from Prime Trend's own instance list from here on; nothing
 * else in this module distinguishes "dormant" from "never tracked").
 *
 * Deliberately NOT a change to tzEngineWtf.ts itself -- that engine has
 * no notion of DTF state at all, and is the single most heavily
 * real-data-validated piece of this codebase. Instead this reruns the
 * SAME already-validated engine on an independent, freshly-seeded slice
 * of the SAME weekly candles (starting right at the original's own
 * formation date, so that fresh engine's own `tip === null` lets a brand
 * new branch spawn immediately on the next qualifying breakout) -- the
 * engine's own existing TZ GREEN/RED/TZ BUY/TZ BUY 2 cascade does the
 * actual work, completely unchanged.
 *
 * Scoped to the "TZ BUY 2" family only, per the user's own worked
 * example -- REAR 2 / REAR RE-ENTER 2 are not addressed by this yet. */
function raceFreshLineage(
  wtfDays: Day[],
  dtfDays: Day[],
  wtfTrace: WtfTraceEntry[],
  wtfDates: string[],
  inst: WtfInstance
): WtfInstance {
  if (inst.family !== "TZ BUY 2") return inst;
  // Only an instance that is GENUINELY STILL OPEN (never explicitly
  // failed in the real trace) is eligible to be raced at all -- per this
  // feature's own documented scope, "an existing WTF TZ BUY 2 instance is
  // alive but its own DTF TZ BUY hasn't confirmed." An instance the real
  // trace already shows ending via a real "TZ BUY 2 SL(letter)" (or any
  // other explicit end event) is a closed, historical fact -- re-slicing
  // from ITS OWN formation date and comparing against some unrelated
  // fresh candidate's own Stage 1 speed answers a question that was never
  // asked, and when that original instance's own Stage 1 happened to
  // never confirm within its own short lifespan (origStage1Date stays
  // null below), the `candidateStage1Date >= origStage1Date` guard is
  // skipped entirely, UNCONDITIONALLY handing the slot to whatever
  // candidate the re-sliced simulation invents. Confirmed real-data bug
  // (MAZDOCK.NS): letter "A" is reused three times (2021-06-07 and
  // 2021-11-01, both real, already SL'd via "TZ BUY 2 SL(A)" in the
  // actual trace; 2022-08-29, genuinely still open) -- without this
  // guard, the two already-dead 2021 instances were each wrongly
  // overwritten by the SAME fictitious candidate (re-sliced from their
  // own formation dates, missing all prior context the real engine had),
  // producing an invented years-long "TZ BUY 2" that escalates all the
  // way to a "BAR SL2(A.5)" on 2026-01-19 -- an event that never actually
  // happens anywhere in the real WTF trace at all.
  if (inst.endEvent !== null) return inst;

  // Original's own Stage 1 (DTF TZ BUY) confirm date, if any, within its
  // own lifespan -- the race's own finish line for the original side.
  const [, , , origStage1] = simulateDtfAll(dtfDays, wtfTrace, wtfDates, inst);
  const origStage1Date = origStage1.find((c) => c.label === "TZ BUY")?.date ?? null;

  const sliceStart = wtfDays.findIndex((d) => d.date === inst.formationDate);
  if (sliceStart === -1) return inst;
  const freshWtfDays = wtfDays.slice(sliceStart);
  const freshWtfDates = freshWtfDays.map((d) => d.date);
  const lastDtfDate = dtfDays.length > 0 ? dtfDays[dtfDays.length - 1].date : null;
  const freshTrace = runWtfTrace(freshWtfDays);
  const candidates = wtfInstancesForFamily(freshTrace, "TZ BUY 2", lastDtfDate);
  if (candidates.length === 0) return inst;
  const candidate = candidates[0];
  if (candidate.formationDate <= inst.formationDate) return inst; // defensive; should never happen structurally

  const [, , , candidateStage1] = simulateDtfAll(dtfDays, freshTrace, freshWtfDates, candidate);
  const candidateStage1Date = candidateStage1.find((c) => c.label === "TZ BUY")?.date ?? null;
  if (candidateStage1Date === null) return inst;
  if (origStage1Date !== null && candidateStage1Date >= origStage1Date) return inst;

  // The fresh lineage reaches its own DTF TZ BUY first (or the original
  // never reaches it at all within its own lifespan) -- it wins.
  return candidate;
}

// --------------------------------------------------------------------
// Step 3: live (week-lagged) WTF reference lookup for a given instance
// --------------------------------------------------------------------

export function wtfCheckpoints(
  wtfTrace: WtfTraceEntry[],
  family: PrimeTrendFamily,
  letter: string,
  startDate: string,
  endDate: string
): [string, number][] {
  const spec = FAMILIES[family];
  const checkpoints: [string, number][] = [];
  for (const { day, events } of wtfTrace) {
    if (day.date < startDate || day.date > endDate) continue;
    for (const e of events) {
      if (e === `${spec.form}${letter})` || e === `${spec.hh}${letter})`) {
        checkpoints.push([day.date, day.h]);
      }
    }
  }
  return checkpoints;
}

/** Largest wtf_date <= d -- the WTF week that contains this DTF day. */
export function containingWeekStart(wtfDates: string[], d: string): string | null {
  let start: string | null = null;
  for (const wd of wtfDates) {
    if (wd <= d) start = wd;
    else break;
  }
  return start;
}

// --------------------------------------------------------------------
// Step 4: the Stage 1 / Stage 2 DTF simulation within one WTF instance's
// window. Returns EVERY closed entry/exit cycle as its own row -- not
// just the last one -- plus a still-open final entry (if any) as one
// more row.
// --------------------------------------------------------------------

interface Red2Event {
  date: string;
  refLow: number;
}

/** Every WTF-native "RED2(letter)" confirmation for this instance's own
 * letter -- the recurring SAR anchor. Each fresh RED2 re-arms a brand
 * new SAR watch, seeded at that confirming candle's own Low, superseding
 * any earlier watch that never fired (confirmed: SAR is recurring, not
 * one-time -- re-armed by every fresh WTF RED1->RED2 cycle). */
function red2EventsForLetter(wtfTrace: WtfTraceEntry[], letter: string, formationDate: string, endDate: string): Red2Event[] {
  const label = `RED2(${letter})`;
  const events: Red2Event[] = [];
  for (const { day, events: evs, red2Letters } of wtfTrace) {
    if (day.date <= formationDate || day.date > endDate) continue;
    // Per the user's own rule (2026-12-12): a PRIME TREND BAR ENTRY exits
    // at RED 2 -> SAR even when that RED2 is backend-only (withheld from
    // the visible trace). Confirmed real-data (NAUKRI, letter B): RED2(B)
    // 03/03/2025 is hidden (B dormant) but its SAR 10/03/2025 must exit
    // BAR ENTRY(B) of 01/04/2024.
    if (evs.includes(label) || (red2Letters ?? []).includes(letter)) events.push({ date: day.date, refLow: day.l });
  }
  return events;
}

// --------------------------------------------------------------------
// POST-BAR-SL2 SAR -- user's own extension (session of 2026-10-21), NOT
// yet verified against any real data (no real BAR SL2 -> SAR2/INVALID
// SAR ENTRY instance has been traced yet; this is the rule as stated,
// typechecked, nothing more). Does NOT modify TZEngine
// (lib/tzEngineWtf.ts) or any existing Prime Trend output above -- the
// WTF engine's own REAR/TZ BUY display, and every already-verified
// instance/row this file already produces, are untouched. Purely an
// additive, independent cross-timeframe computation layered on top of
// an existing BAR-SL2-ended instance.
//
// THE RULE, as given: until now, the WTF-side TZ BUY-vs-REAR leadership
// race (the engine's own existing contest-loop hierarchy, already fully
// coded and verified in tzEngineWtf.ts -- TZ BUY 2 outranks REAR, etc.)
// started being relevant immediately at WTF BAR SL2. That is no longer
// the trigger. Instead, BAR SL2 arms a FRESH DTF SAR watch, seeded at
// that BAR lineage's own SL reference low (`inst.endPrice`) -- same
// decisive-breach/quiet-ratchet shape as the ordinary RED2-anchored SAR
// above, just a different seed and no "something must be open" gate
// (nothing is left open once the instance has already ended). Once that
// SAR actually fires, it hands off to the SAME, unmodified
// InvalidSarState/stepInvalidSar machinery used everywhere else in this
// file:
//   - If that ladder reaches INVALID SAR ENTRY (the user's own name for
//     this, in this specific context: "INVALID SAR 2") -- report it as
//     this instance's own continuation entry. The TZ BUY-vs-REAR race
//     never triggers in this branch.
//   - If that ladder instead ends in a decisive SAR 2 (no invalidation
//     ever happened) -- the TZ BUY-vs-REAR race finally starts, dated
//     to that SAR 2 candle, not to the original BAR SL2 candle. Which
//     side actually wins is decided by the engine's own existing,
//     already-verified hierarchy -- this function only reports WHEN
//     that race became live, not who wins it (read the WTF trace from
//     `raceTriggeredDate` onward for the already-correct outcome).
//   - Otherwise (SAR itself never fires within the available data, or
//     fires and is still mid-ladder) -- reported as "still watching",
//     same honest "nothing more to report yet" posture used everywhere
//     else in this file for an in-progress structure.
//
// SECOND ADDITION, same session: while this watch is pending (SAR 2 has
// NOT yet occurred -- whether SAR hasn't fired at all yet, or has fired
// and is mid-INVALID-SAR-ladder), if a FRESH WTF "BAR(" reforms for this
// SAME top-level lineage (a new sub-lineage generation under the same
// letter, e.g. "A.5" after "A.4" SL2'd), that fresh BAR's own future
// path is governed by BAR THEORY (TAR/TBAR, lib/tarTbar.ts) only.
//
// IMPORTANT, user-flagged distinction -- these are TWO DIFFERENT rules
// for two different contexts, not one rule reused:
//   (a) Ordinary BAR THEORY (the RED2-anchored SAR, elsewhere in this
//       file): AFTER its own SAR 2 fires, a fresh BAR can still occur --
//       it just goes through TAR/TBAR instead of ordinary BAR/PBAR.
//   (b) THIS BAR-SL2-anchored context: once SAR 2 fires HERE, BAR CANNOT
//       OCCUR ANY MORE at all for this lineage -- not even via TAR/TBAR.
//       A fresh BAR only follows BAR Theory if it forms BEFORE this SAR
//       2; one formed on or after this SAR 2 is not flagged at all (see
//       `finish()` below -- the date comparison against
//       `raceTriggeredDate` is exactly this (b) boundary, not (a)'s).
// This function does NOT duplicate tarTbar.ts's own state machine
// (`computeTarTbar` already processes every WTF "BAR(" occurrence
// completely independently, with no awareness of Prime Trend/SAR state
// at all) -- it only DETECTS that case (b)'s pre-SAR-2 window applies
// and reports which WTF BAR label to look up in that module's own
// output; it does not compute the TAR/TBAR structure itself.
// WIDENED (same session): the first version of this function stopped
// reporting at the FIRST checkpoint (either INVALID SAR ENTRY forming
// once, or a decisive SAR 2) -- confirmed, against real PAYTM.NS data,
// that the ladder keeps going well past that: INVALID SAR ENTRY can SL
// and reactivate (same SEEK_REACTIVATION cycle already used by the
// ordinary RED2-anchored mechanism elsewhere in this file), each step
// with its own HH/LL/SL text. This now runs the full InvalidSarState
// lifecycle across the whole available window and reports every
// checkpoint, not just the first.
export type PostBarSl2CheckpointLabel =
  | "SAR"
  | "SAR HH"
  | "SAR LL"
  | "SAR SL"
  | "INVALID SAR"
  | "INVALID SAR HH"
  | "INVALID SAR LL"
  | "INVALID SAR SL"
  | "INVALID SAR ENTRY"
  | "INVALID SAR ENTRY HH"
  | "INVALID SAR ENTRY LL"
  | "INVALID SAR ENTRY SL"
  | "SAR 2"
  | "TZ BUY"
  | "TZ BUY SL"
  | "BAR ENTRY SL"
  | "BAR SL"
  | "BAR ENTRY"
  | "BAR";

export interface PostBarSl2Checkpoint {
  date: string;
  label: PostBarSl2CheckpointLabel;
  price: number;
  // "SAR" only: the reference level the day decisively broke to fire
  // this SAR (price is that day's own Low). A position closed by this
  // SAR exits at the higher of this level and its own SL level -- per the
  // user's own rule (2026-12-11): "Use the higher of the SL and SAR level".
  level?: number;
}

export interface PostBarSl2Result {
  letter: string;
  barSl2Date: string;
  barSl2RefLow: number;
  // The full dated ladder, in order -- SAR/SAR HH/SAR LL/SAR SL, then
  // (once SAR fires) INVALID SAR's own HH/LL/SL, then (once it opens)
  // INVALID SAR ENTRY's own HH/LL/SL/reactivation cycle, or SAR 2 if a
  // decisive breach happens before any invalidation ever occurred.
  checkpoints: PostBarSl2Checkpoint[];
  // "RACE_TRIGGERED": a decisive SAR 2 fired -- the TZ BUY-vs-REAR race
  // starts at raceTriggeredDate (who wins is the engine's own existing,
  // unmodified hierarchy -- read the WTF trace from there). "OPEN": an
  // INVALID SAR ENTRY is currently active at the end of the window.
  // "CLOSED_SEEKING_REACTIVATION": INVALID SAR ENTRY SL'd and is
  // watching for reactivation. "STILL_WATCHING": SAR itself hasn't
  // fired yet (still ratcheting toward the BAR SL2 reference low).
  // "NONE": no DTF data exists after the BAR SL2 date at all.
  outcome: "RACE_TRIGGERED" | "OPEN" | "CLOSED_SEEKING_REACTIVATION" | "STILL_WATCHING" | "NONE";
  raceTriggeredDate: string | null;
  raceTriggeredPrice: number | null;
  // Set when a fresh WTF BAR reformed for this same lineage before SAR 2
  // occurred (regardless of whether SAR 2 eventually occurs later) --
  // look up `freshBarLabel` in computeTarTbar's own `windows`/`results`
  // for the actual TAR/TBAR structure; this field only flags that it
  // applies and names which WTF BAR window to use.
  freshBarDate: string | null;
  freshBarLabel: string | null;
}

/** Only applicable when `inst` ended via a WTF BAR SL2, OR is seeded off
 * a WTF RED2's own confirming-candle Low (the identical "watch for SAR
 * off a reference low" primitive, just a different anchor event) --
 * null otherwise (a TZ BUY 2/REAR 2 SL ending, or an instance still
 * open, has no reference low to seed this watch from). `dtfDays` is the
 * full DTF series; only days strictly after `inst.endDate` are watched.
 * `wtfTrace` is only used to detect a fresh same-letter WTF BAR
 * reforming (the second addition above) -- it does not affect the SAR
 * watch itself. Generalized to RED2 anchors (confirmed real-data,
 * DIXON.NS: the hidden RED2(B.3) 2025-05-26, with no visible WtfInstance
 * of its own for `computePrimeTrendCheckpoints` to anchor against, needs
 * this exact same mechanism to expose its own 2025-06-03..2025-06-19 SAR
 * cycle at all). */
// Per the user's own rules (2026-12-03) for a BAR-SL2-anchored ladder
// (a RED2-anchored ladder is left exactly as postBarSl2RaceRaw gives it):
//  - "Once BAR SL 2 is confirmed and RED 1 - RED 2 has completed in WTF
//    then if SAR 2 after SAR does not confirm and BAR 1 - BAR 2 confirms
//    in WTF than SAR - SAR 2 cannot occur below the earlier BAR SL 2" --
//    after the first fresh WTF BAR 2 of this letter, this ladder's next
//    SAR or SAR 2 is cut (with everything after it), and a SAR 2 dated
//    after that BAR 2 no longer ends the cycle (raceTriggeredDate null):
//    a new BAR SL 2 -> SAR -> SAR 2 is needed for that.
//  - "If RED 2 - SAR or BAR SL 2 - SAR occurs than later INVALID SAR
//    ENTRY SL should not occur" -- the first SAR of any NEWER anchor of
//    this letter (a later RED2 or BAR SL2) ends this ladder quietly from
//    that date on (an identical same-day SAR of this ladder itself is
//    the same event, not a newer one).
// Confirmed real-data (ICICIBANK.NS, letter F): BAR SL2(F.11) 03/11/2025,
// BAR 2(F.12) 05/01/2026 -- the SAR 06/03/2026 / SAR 2 09/03/2026 belong
// to RED2(F) 27/01/2026, not to F.11, and do not start the race; BAR
// SL2(F.9) 06/01/2025's open INVALID SAR ENTRY (11/04/2025) ends at
// RED2(F) 11/08/2025's first SAR 28/08/2025 instead of SL'ing 09/03/2026.
export function postBarSl2Race(
  dtfDays: Day[],
  wtfTrace: WtfTraceEntry[],
  inst: WtfInstance,
  stage1ActiveAt?: (date: string) => boolean
): PostBarSl2Result | null {
  const raw = postBarSl2RaceRaw(dtfDays, wtfTrace, inst, stage1ActiveAt);
  if (raw === null || inst.endEvent === null || !inst.endEvent.startsWith("BAR SL2(")) return raw;
  const letter = inst.letter;
  const esc = letter.replace(/[^A-Za-z0-9_]/g, "");
  if (esc !== letter) return raw;
  const bar2Pattern = new RegExp(`^BAR 2\\(${letter}(?:\\.\\d+)?\\)$`);
  const red2Pattern = new RegExp(`^RED2\\(${letter}\\)$`);
  const barSl2Pattern = new RegExp(`^BAR SL2\\(${letter}\\.\\d+\\)$`);
  let killDate: string | null = null;
  const newerAnchors: { date: string; low: number }[] = [];
  for (const { day, events } of wtfTrace) {
    if (day.date <= inst.endDate) continue;
    if (killDate === null && events.some((e) => bar2Pattern.test(e))) killDate = day.date;
    if (events.some((e) => red2Pattern.test(e) || barSl2Pattern.test(e))) newerAnchors.push({ date: day.date, low: day.l });
  }
  const ownSarDates = new Set(raw.checkpoints.filter((c) => c.label === "SAR").map((c) => c.date));
  let supersedeDate: string | null = null;
  for (const a of newerAnchors) {
    const sar = firstSarAfterAnchor(dtfDays, a.date, a.low);
    if (sar === null || ownSarDates.has(sar)) continue;
    if (supersedeDate === null || sar < supersedeDate) supersedeDate = sar;
  }
  if (killDate === null && supersedeDate === null) return raw;
  const cutIdx = raw.checkpoints.findIndex(
    (c) =>
      // This ladder's own SAR 2 on the very day the newer anchor's first SAR
      // fires still counts and halts the cycle. Confirmed real-data (LT,
      // letter A): BAR SL2(A.2) 13/10/2008, SAR 24/10, SAR 2 27/10/2008 --
      // the same day as RED2(A) 20/10/2008's own first SAR.
      (supersedeDate !== null && c.date >= supersedeDate && !(c.label === "SAR 2" && c.date === supersedeDate && c.date === raw.raceTriggeredDate)) ||
      (killDate !== null && c.date > killDate && (c.label === "SAR" || c.label === "SAR 2"))
  );
  const checkpoints = cutIdx === -1 ? raw.checkpoints : raw.checkpoints.slice(0, cutIdx);
  const rtd = raw.raceTriggeredDate;
  const rtdValid = rtd !== null && (killDate === null || rtd <= killDate) && (supersedeDate === null || rtd <= supersedeDate);
  if (rtdValid || rtd === null) return { ...raw, checkpoints };
  // The SAR 2 no longer counts: no race from this BAR SL2 -- the fresh
  // BAR reform (if any) is reported the same way finish() reports it
  // when no SAR 2 confirmed.
  const freshBarPattern = new RegExp(`^BAR\\(${letter}\\.\\d+\\)$`);
  let freshBarDate: string | null = null;
  let freshBarLabel: string | null = null;
  for (const { day, events } of wtfTrace) {
    if (day.date <= inst.endDate) continue;
    const hit = events.find((e) => freshBarPattern.test(e));
    if (hit) {
      freshBarDate = day.date;
      freshBarLabel = hit.slice(4, -1);
      break;
    }
  }
  return {
    ...raw,
    checkpoints,
    outcome: raw.outcome === "RACE_TRIGGERED" ? "STILL_WATCHING" : raw.outcome,
    raceTriggeredDate: null,
    raceTriggeredPrice: null,
    freshBarDate,
    freshBarLabel,
  };
}

// The first plain SAR of an anchor's own ladder (same seek/ratchet shape
// as postBarSl2RaceRaw's own first-SAR search, no Stage-1 display gate --
// a SAR is a real price event either way).
function firstSarAfterAnchor(dtfDays: Day[], anchorDate: string, anchorLow: number): string | null {
  let ref = anchorLow;
  for (const cur of dtfDays) {
    if (cur.date <= anchorDate) continue;
    if (slShape(cur, ref)) return cur.date;
    if (cur.l < ref) ref = cur.l;
  }
  return null;
}

function postBarSl2RaceRaw(
  dtfDays: Day[],
  wtfTrace: WtfTraceEntry[],
  inst: WtfInstance,
  stage1ActiveAt?: (date: string) => boolean
): PostBarSl2Result | null {
  if (inst.endEvent === null || inst.endPrice === null) return null;
  if (!inst.endEvent.startsWith("BAR SL2(") && !inst.endEvent.startsWith("RED2(")) return null;

  // Per the user's own rule: SAR 2 staying non-terminal (INVALID SAR ->
  // INVALID SAR ENTRY kept running past it) is specific to the ordinary
  // RED2-anchored watch. A SAR 2 confirming under a BAR-SL2-anchored
  // watch instead stays terminal exactly as before -- INVALID SAR/
  // INVALID SAR ENTRY do not apply to it at all; the race shifts back
  // to WTF (toward BAR ENTRY, for a new lineage or after REAR 2).
  const isBarSl2Anchored = inst.endEvent.startsWith("BAR SL2(");

  const result: PostBarSl2Result = {
    letter: inst.letter,
    barSl2Date: inst.endDate,
    barSl2RefLow: inst.endPrice,
    checkpoints: [],
    outcome: "STILL_WATCHING",
    raceTriggeredDate: null,
    raceTriggeredPrice: null,
    freshBarDate: null,
    freshBarLabel: null,
  };

  // Earliest fresh "BAR(<letter>.N)" reform for this same top-level
  // lineage, strictly after the BAR SL2 that ended this instance.
  const freshBarPattern = new RegExp(`^BAR\\(${inst.letter}\\.\\d+\\)$`);
  let freshBarEvent: { date: string; label: string } | null = null;
  for (const { day, events } of wtfTrace) {
    if (day.date <= inst.endDate) continue;
    const hit = events.find((e) => freshBarPattern.test(e));
    if (hit) {
      freshBarEvent = { date: day.date, label: hit.slice(4, -1) };
      break;
    }
  }

  let startIdx: number | null = null;
  for (let i = 0; i < dtfDays.length; i++) {
    if (dtfDays[i].date > inst.endDate) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === null || startIdx === 0) {
    result.outcome = "NONE";
    if (freshBarEvent !== null) {
      result.freshBarDate = freshBarEvent.date;
      result.freshBarLabel = freshBarEvent.label;
    }
    return result;
  }

  const finish = () => {
    // "SAR 2 has not occurred" -- true unless the race was triggered
    // (a real SAR 2) strictly before this fresh BAR formed. Checking
    // raceTriggeredDate alone, not outcome === "RACE_TRIGGERED" -- SAR 2
    // no longer ends this function's own loop, so outcome reflects
    // whatever state the mechanism is in by the time finish() runs
    // (OPEN/CLOSED_SEEKING_REACTIVATION/STILL_WATCHING/NONE), never
    // "RACE_TRIGGERED" itself; raceTriggeredDate is the only field that
    // still correctly records the FIRST SAR 2's own date regardless.
    if (freshBarEvent !== null && (result.raceTriggeredDate === null || freshBarEvent.date < result.raceTriggeredDate)) {
      result.freshBarDate = freshBarEvent.date;
      result.freshBarLabel = freshBarEvent.label;
    }
    return result;
  };

  let sarRefLow = inst.endPrice;
  let invalidSarState: InvalidSarState | null = null;
  // True once this episode's own ORIGIN "SAR" checkpoint was itself
  // suppressed (TZ BUY inactive at that exact moment) -- per the user's
  // own rule, "if TZ BUY is not active no BAR THEORY can occur, including
  // SAR and other events related to it": TZ BUY merely reactivating LATER
  // does not retroactively validate an episode that was never eligible to
  // begin with, so every later checkpoint belonging to THIS SAME episode
  // (its own INVALID SAR/INVALID SAR ENTRY/SAR 2 progression) stays
  // suppressed too, even once TZ BUY is active again -- never just the
  // origin alone. Confirmed real-data (ICICIBANK.NS, RED2(F) 2019-07-15):
  // without this, SAR itself fires while TZ BUY sits inactive (suppressed,
  // no checkpoint), but TZ BUY happens to reactivate by the exact date
  // this same episode's INVALID SAR confirms (2019-09-23) -- showing
  // "INVALID SAR" with no "SAR" ever having appeared, an orphaned,
  // self-contradicting checkpoint (caught by validate_dtf.ts's own
  // ordering check). A FRESH SAR re-arm gets its own independent episode
  // and its own independent eligibility check -- but see `finish()`'s own
  // single-episode-per-call shape: this function returns the moment SAR 2
  // confirms, so there is only ever one episode to track per call.
  let originSuppressed = false;

  for (let i = startIdx; i < dtfDays.length; i++) {
    const prev = dtfDays[i - 1];
    const cur = dtfDays[i];

    // Per the user's own rule: "if TZ BUY is not active no BAR THEORY
    // can occur, including SAR and other events related to it." This
    // suppresses this mechanism's own DISPLAY (no checkpoint recorded)
    // while DTF TZ BUY (Stage 1) is inactive for this anchor's own
    // governing letter -- but deliberately does NOT freeze the
    // underlying race mechanics themselves: `outcome`/`raceTriggeredDate`
    // are read downstream by findReinterpretedWindows for a completely
    // different, unrelated question (is a later same-letter spawn a
    // genuine new lineage or noise), which must stay independent of
    // Prime Trend's own Stage-1 status. Confirmed real-data regression
    // (IRCTC.NS): freezing the mechanics outright delayed this RED2's
    // own SAR 2 confirmation, which wrongly flipped a genuine later "TZ
    // GREEN(E)" spawn (2025-12-22 onward) into a misclassified
    // continuation of this earlier lineage instead.
    const activeNow = stage1ActiveAt === undefined || stage1ActiveAt(cur.date);

    if (invalidSarState === null) {
      // Seeking the first SAR fire off the BAR SL2 reference low --
      // same decisive-breach/quiet-ratchet-down shape as the ordinary
      // RED2-anchored SAR watch above, no "something open" gate.
      if (slShape(cur, sarRefLow)) {
        if (activeNow) result.checkpoints.push({ date: cur.date, label: "SAR", price: cur.l, level: sarRefLow });
        else originSuppressed = true;
        invalidSarState = new InvalidSarState(cur.h, cur.l);
      } else if (cur.l < sarRefLow) {
        sarRefLow = cur.l;
        if (activeNow) result.checkpoints.push({ date: cur.date, label: "SAR LL", price: cur.l });
      } else if (cur.h > sarRefLow) {
        if (activeNow) result.checkpoints.push({ date: cur.date, label: "SAR HH", price: cur.h });
      }
      continue;
    }

    const modeBefore = invalidSarState.mode;
    const refHighBefore = invalidSarState.refHigh;
    const refLowBefore = invalidSarState.refLow;
    const frozenBefore = invalidSarState.frozenEntryRefHigh;

    const stepResult = stepInvalidSar(invalidSarState, prev, cur);
    const stepCheckpoints = checkpointForInvalidSarStep(modeBefore, refHighBefore, refLowBefore, frozenBefore, invalidSarState, stepResult, cur);
    if (activeNow && !originSuppressed) result.checkpoints.push(...stepCheckpoints);

    // Per the user's own rule: INVALID SAR -> INVALID SAR ENTRY keeps
    // running even after SAR 2 confirms -- SAR 2 is no longer terminal,
    // so this loop no longer returns here. Only the FIRST sar2Now's own
    // date/price get recorded (read downstream, via raceTriggeredDate
    // alone -- see its own comment at those call sites -- for an
    // unrelated question, genuine-new-lineage-vs-noise, which must stay
    // pinned to the real, original race-trigger date even if this
    // mechanism keeps going afterward). `outcome` itself is finalized
    // below from the state machine's own mode once the loop ends, same
    // as any other case -- it can no longer be "RACE_TRIGGERED" by the
    // time this function returns. The state machine itself needs no
    // other change here -- stepInvalidSar's own existing
    // historicalFloor/SEEK_REFORM gate already enforces "a fresh SAR
    // must breach below the earlier SAR 2's own low" (historicalFloor
    // ratchets on every candle's low, unconditionally, regardless of
    // mode), and ENTRY_ACTIVE's own SL -> SEEK_REACTIVATION ->
    // (reactivate, or SEEK_REFORM once INVALID SAR's own reference also
    // breaks) already enforces "INVALID SAR can only reactivate once
    // both INVALID SAR SL and INVALID SAR ENTRY SL have fired" -- both
    // pre-existing, confirmed-correct mechanics that were simply never
    // given the chance to run past SAR 2 before.
    if (stepResult.sar2Now) {
      if (result.raceTriggeredDate === null) {
        result.raceTriggeredDate = cur.date;
        result.raceTriggeredPrice = cur.l;
      }
      // BAR-SL2-anchored: SAR 2 stays terminal, per the user's own
      // rule above -- return here exactly as the original, pre-Rule-1
      // code did, instead of letting INVALID SAR/INVALID SAR ENTRY run.
      if (isBarSl2Anchored) {
        result.outcome = "RACE_TRIGGERED";
        return finish();
      }
    }
  }

  if (invalidSarState !== null && invalidSarState.mode === "ENTRY_ACTIVE") {
    result.outcome = "OPEN";
  } else if (invalidSarState !== null && invalidSarState.mode === "SEEK_REACTIVATION") {
    result.outcome = "CLOSED_SEEKING_REACTIVATION";
  } else {
    // null (SAR never fired), or still SEEK_INVALID/INVALID_SAR_ACTIVE/
    // SEEK_REFORM -- nothing has opened yet in any of these.
    result.outcome = "STILL_WATCHING";
  }
  return finish();
}

// --------------------------------------------------------------------
// POST-BAR-SL2 NEW-LINEAGE REINTERPRETATION -- user's own extension
// (session of 2026-10-22), NOT yet verified beyond PAYTM.NS, and NOT
// wired into anything live. Purely read-only: never touches TZEngine
// or its output. The raw WTF trace still literally prints a fresh
// "TZ GREEN(<newLetter>)" sibling the instant BAR SL2 opens sibling-
// spawn eligibility (TZEngine has no DTF awareness and never will --
// this is deliberately a separate layer, not a live-engine change, per
// the user's own instruction).
//
// THE RULE, as given: that unconditional spawn is only CORRECT if the
// DTF SAR watch armed off this same BAR SL2 has already decisively
// confirmed SAR 2 by that point. If it has not -- whether SAR itself
// hasn't fired yet, or has fired and gone SAR -> INVALID SAR -> INVALID
// SAR ENTRY instead -- AND the parent-tier RED1->RED2 cycle has
// completed (either before this BAR SL2, like PAYTM's own 19/01/26, OR
// a fresh RED1->RED2 completing AFTER BAR SL2 -- either counts), then
// the raw trace's "TZ GREEN(<newLetter>)" is a MISCLASSIFICATION: it
// should have been read as a fresh BAR continuing the SAME lineage,
// not a new sibling. This function only DETECTS and reports that --
// same "flag, don't duplicate the state machine" posture as
// freshBarLabel above -- it does not re-simulate the alternate BAR/
// BAR 2/BAR SL cascade that would have followed (that's a materially
// different, much larger computation: every subsequent week the raw
// trace attributes to the new sibling branch would need its own
// re-derivation under the BAR/BAR 2/BAR SL ladder instead).
//
// Scoped to the FIRST such sibling spawn after this instance's own BAR
// SL2 only -- that one is unambiguously attributable to THIS BAR SL2
// (nothing else could have opened sibling-spawn eligibility before it).
// A LATER sibling spawn (e.g. off that first sibling's own later deep
// failure) is a separate instance of the same general rule and needs
// its own analysis against ITS OWN DTF SAR watch, not this one.
export interface ReinterpretedPostBarSl2Spawn {
  letter: string; // the lineage that hit BAR SL2, e.g. "A"
  barSl2Date: string;
  spawnedAsLetter: string; // the sibling letter the raw WTF trace actually used, e.g. "B"
  spawnedAsDate: string; // that TZ GREEN(<spawnedAsLetter>) formation date
  red2CompletedDate: string; // the RED2(<letter>) date satisfying "RED1-RED2 has completed"
  sar2: { date: string; price: number } | null; // null if SAR 2 had not confirmed by spawnedAsDate
  // true: this spawn is a misclassification -- per the rule, it should
  // have been a fresh BAR on `letter`'s own lineage, not a new sibling.
  shouldBeBar: boolean;
}

/** Only applicable when `inst` ended via a WTF BAR SL2 -- null if it
 * didn't, or if no new sibling "TZ GREEN(" ever spawned after it in the
 * trace at all (nothing to reinterpret). `sarResult` must be the SAME
 * instance's own `postBarSl2Race` result -- this function does not
 * recompute the DTF SAR watch itself. */
export function reinterpretPostBarSl2Spawn(
  wtfTrace: WtfTraceEntry[],
  inst: WtfInstance,
  sarResult: PostBarSl2Result
): ReinterpretedPostBarSl2Spawn | null {
  if (inst.endEvent === null || !inst.endEvent.startsWith("BAR SL2(")) {
    return null;
  }

  // First new-sibling "TZ GREEN(<newLetter>)" formation strictly after
  // this BAR SL2 -- the raw trace's own unconditional spawn.
  let spawn: { date: string; letter: string } | null = null;
  for (const { day, events } of wtfTrace) {
    if (day.date <= inst.endDate) continue;
    for (const e of events) {
      const m = /^TZ GREEN\(([A-Z]+)\)$/.exec(e);
      if (m && m[1] !== inst.letter) {
        spawn = { date: day.date, letter: m[1] };
        break;
      }
    }
    if (spawn !== null) break;
  }
  if (spawn === null) return null;

  // RED2(<letter>) at or before the spawn date, anywhere in the trace --
  // before BAR SL2 (PAYTM's own 19/01/26) or a fresh one completing
  // AFTER it both satisfy "RED1-RED2 has completed" per the rule as
  // given.
  let red2Date: string | null = null;
  const red2Pattern = new RegExp(`^RED2\\(${inst.letter}\\)$`);
  for (const { day, events } of wtfTrace) {
    if (day.date > spawn.date) break;
    if (events.some((e) => red2Pattern.test(e))) red2Date = day.date;
  }
  if (red2Date === null) return null; // RED1-RED2 never completed -- the ordinary spawn stands as-is.

  // Checking raceTriggeredDate alone, not outcome === "RACE_TRIGGERED" --
  // per the user's own rule, SAR 2 no longer ends postBarSl2Race's own
  // loop, so `outcome` now reflects whatever this mechanism's own state
  // is at the END of the available data (OPEN/CLOSED_SEEKING_REACTIVATION/
  // STILL_WATCHING), never "RACE_TRIGGERED" itself once the loop keeps
  // running past it -- raceTriggeredDate/raceTriggeredPrice are the only
  // fields that still correctly record the FIRST SAR 2's own date/price.
  const sar2 =
    sarResult.raceTriggeredDate !== null
      ? { date: sarResult.raceTriggeredDate, price: sarResult.raceTriggeredPrice as number }
      : null;

  return {
    letter: inst.letter,
    barSl2Date: inst.endDate,
    spawnedAsLetter: spawn.letter,
    spawnedAsDate: spawn.date,
    red2CompletedDate: red2Date,
    sar2,
    // SAR 2 never confirmed at all, or confirmed only AFTER this spawn --
    // either way, this spawn preceded a real SAR 2, so it should have
    // been BAR, not a new sibling.
    shouldBeBar: sar2 === null || sar2.date > spawn.date,
  };
}

/** A BAR ENTRY still open when its WTF instance ends at BAR SL2: walks the
 * days after it until the entry really closes -- its own SL (DTF TZ BUY SL
 * or BAR ENTRY SL) or the SAR below the BAR SL2 low (ratcheting; dropped by
 * a fresh BAR 2, re-armed by a later RED2/BAR SL2 of the same letter).
 * After a SAR, `watch` carries the frozen BAR ENTRY's own SL/reactivations
 * up to the SAR 2, same as postSarWatch in simulateDtfAll. */
function runOpenEntryPastBarSl2(
  dtfDays: Day[],
  wtfTrace: WtfTraceEntry[],
  inst: WtfInstance,
  startIdx: number,
  s1: Stage | null,
  barState: BarLevelState
): { row: { exitType: string; exitDate: string; exitPrice: number }; watch: PostBarSl2Checkpoint[] } {
  const bar2 = new RegExp(`^BAR 2\\(${inst.letter}(?:\\.\\d+)?\\)$`);
  const anchor = new RegExp(`^(?:RED2\\(${inst.letter}\\)|BAR SL2\\(${inst.letter}\\.\\d+\\))$`);
  const cycleOver = new RegExp(`^TZ (?:GREEN|BUY|BUY 2) SL\\((?:[A-Z]+/)*${inst.letter}(?:/[A-Z]+)*\\)$`);
  const later = wtfTrace.filter((t) => t.day.date > inst.endDate);
  const race = postBarSl2Race(dtfDays, wtfTrace, inst);
  const sar2Date = race !== null ? race.raceTriggeredDate : null;
  const watch: PostBarSl2Checkpoint[] = [];
  let row: { exitType: string; exitDate: string; exitPrice: number } | null = null;
  let sarRef: number | null = inst.endPrice;
  let w = 0;
  for (let i = startIdx; i < dtfDays.length; i++) {
    const prev = dtfDays[i - 1];
    const cur = dtfDays[i];
    // A weekly event counts from the first day after its own week.
    while (w + 1 < later.length && later[w + 1].day.date <= cur.date) {
      const { day, events } = later[w];
      w += 1;
      const over = events.find((e) => cycleOver.test(e));
      if (over !== undefined) return { row: row ?? { exitType: over, exitDate: day.date, exitPrice: day.l }, watch };
      if (events.some((e) => bar2.test(e))) sarRef = null;
      if (events.some((e) => anchor.test(e))) sarRef = day.l;
    }
    if (s1 !== null && s1.active) {
      if (slShape(cur, s1.refLow)) {
        if (row === null) row = { exitType: "DTF TZ BUY SL (wipes ENTRY)", exitDate: cur.date, exitPrice: s1.refLow };
        else watch.push({ date: cur.date, label: "BAR ENTRY SL", price: s1.refLow });
        return { row, watch };
      }
      if (cur.l < s1.refLow) s1.refLow = cur.l;
      if (cur.h > s1.refHigh) s1.refHigh = cur.h;
    }
    const before = barState.mode;
    const { opened, closed } = stepBarLevel(barState, prev, cur, false);
    if (closed) {
      if (row === null) return { row: { exitType: closed.exitType, exitDate: cur.date, exitPrice: closed.exitPrice }, watch };
      watch.push({ date: cur.date, label: closed.exitType.includes("BAR SL") ? "BAR SL" : "BAR ENTRY SL", price: closed.exitPrice });
    }
    if (opened) watch.push({ date: cur.date, label: "BAR ENTRY", price: opened.price });
    else if (before !== "BAR_ACTIVE" && barState.mode === "BAR_ACTIVE") watch.push({ date: cur.date, label: "BAR", price: barState.barActivationPrice as number });
    if (row === null && sarRef !== null) {
      if (slShape(cur, sarRef)) {
        row = { exitType: "DTF SAR", exitDate: cur.date, exitPrice: gapDownExit(Math.max(sarRef, barState.barEntryRefLow - THRESH), cur) };
      } else if (cur.l < sarRef) {
        sarRef = cur.l;
      }
    }
    if (row !== null && sar2Date !== null && cur.date >= sar2Date) return { row, watch };
  }
  const last = dtfDays[dtfDays.length - 1];
  return { row: row ?? { exitType: "still open", exitDate: last.date, exitPrice: last.c }, watch };
}

function simulateDtfAll(
  dtfDays: Day[],
  wtfTrace: WtfTraceEntry[],
  wtfDates: string[],
  inst: WtfInstance,
  barTheoryOpenAt?: (date: string) => boolean,
  barLogOut?: { date: string; open: boolean }[]
): [PrimeTrendResult[], PrimeTrendLiveStatus | null, PostBarSl2Checkpoint[], PostBarSl2Checkpoint[]] {
  const checkpoints = wtfCheckpoints(wtfTrace, inst.family, inst.letter, inst.formationDate, inst.endDate);

  let startIdx: number | null = null;
  for (let i = 0; i < dtfDays.length; i++) {
    if (dtfDays[i].date > inst.formationDate) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === null) return [[], null, [], []];

  let s1: Stage | null = null;
  // The BAR/BAR ENTRY ladder running under the current Stage 1 (TZ BUY)
  // episode -- null whenever Stage 1 isn't active. Freshly recreated
  // every time Stage 1 (re)forms (see "active TZ BUY is mandatory"
  // above), discarded outright on Stage 1's own SL.
  let barState: BarLevelState | null = null;
  // A SEPARATE BAR/BAR ENTRY ladder that keeps running past a SAR exit,
  // seeded from barState's own BAR/BAR ENTRY reference high/low at the
  // exact moment SAR fires -- per the user's own rule: "SAR after PRIME
  // TREND DOES NOT FORGET BAR ENTRY. PERIOD." SAR still closes the real
  // open position (barState itself is still nulled below, permanently --
  // BAR THEORY, INVALID SAR ENTRY/TAR/the nested route, takes over the
  // visible entry/exit ladder from there), but the reference BAR ENTRY
  // (and BAR, underneath it) was tracking at that exact moment is not
  // thrown away -- it keeps being watched, and can keep reactivating and
  // SL'ing, for as long as this instance lives, using the exact same
  // reactivation mechanics the live ladder itself uses -- IDENTICAL
  // rules before or after SAR, per the user's own correction ("This will
  // have logic common before or after SAR"): a clean BAR ENTRY SL (BAR
  // itself intact) still reactivates on the very next unrestricted
  // "next green," and a combined failure (BAR's own reference also
  // breaches) still reforms BAR first, gated above the accumulated
  // highest-ever high, before BAR ENTRY can escalate above that new
  // BAR's own reference high. Seeded ONCE, at the FIRST SAR fire for
  // this instance that finds barState in BAR_ENTRY_ACTIVE mode (nothing
  // of this kind exists
  // to seed from a bare tier-1 BAR); from there it runs on its own,
  // independent of any later SAR/SAR 2/INVALID SAR event, until Stage 1
  // itself SLs (which wipes it for good, same as it wipes everything
  // else -- "Prime trend can become inactive b[y] BAR ENTRY SL, BAR SL
  // AND TZ BUY SL," the user's own words). Every SL/reactivation this
  // produces is recorded into sarCheckpoints (labels "BAR ENTRY SL",
  // "BAR SL", "BAR ENTRY", "BAR") so it's visible in the same ladder as
  // SAR/INVALID SAR, and read by barEntryActiveIntervals to decide when
  // this anchor's own PRIME TREND foundation is truly active again vs.
  // truly ended. Confirmed real-data (ICICIBANK.NS, letter D,
  // 2010-2011): without this, that distinction didn't exist at all.
  let postSarWatch: BarLevelState | null = null;
  const rows: PrimeTrendResult[] = [];
  // Full dated SAR/INVALID SAR/SAR 2 checkpoint ladder for the RECURRING,
  // RED2-anchored SAR mechanism below -- same shape and same labels as
  // postBarSl2Race's own checkpoint list, just recorded alongside this
  // function's own already-correct state instead of a second, separately
  // re-derived simulation (avoids any risk of the two diverging). Purely
  // additive: every push below happens at a point this function's
  // existing control flow already decided on its own, nothing here
  // changes when or whether anything fires. Confirmed real-data
  // (DIXON.NS): this is what makes 2021-08-24's "SAR 2" visible at all --
  // it fires with nothing open (the BAR ENTRY position already closed
  // the day before, via 2021-08-23's own SAR), so `rows` alone never
  // carries it.
  const sarCheckpoints: PostBarSl2Checkpoint[] = [];
  // Stage 1 (DTF TZ BUY) is purely an internal gate for the BAR/BAR
  // ENTRY and PBAR ladders -- it never produces a `rows` entry of its
  // own (no "TZ BUY" PrimeTrendResult["side"] exists at all), so a bare
  // TZ BUY -> TZ BUY SL cycle with nothing escalating underneath it was
  // never visible anywhere, even when computePrimeTrend's own
  // Stage-2-confirmed filter doesn't apply. Confirmed real-data (BSE):
  // 2017-06-05 TZ BUY -> 2017-06-06 TZ BUY SL, under the 29/05/17 TZ BUY
  // 2 instance, never shown. Every activation/SL is recorded here
  // regardless of what else happens, same backend-truth-exposure
  // posture as hiddenEventLog/barSl2Log at the WTF level.
  const stage1Checkpoints: PostBarSl2Checkpoint[] = [];

  // DTF SAR -- a recurring kill-switch on BAR ENTRY, independent of the
  // WTF anchor's own life (inst.endEvent/BAR SL2 below is a separate,
  // WTF-side exit). Each fresh WTF RED1->RED2 (red2EventsForLetter)
  // re-arms sarRefLow at that RED2's own confirming Low, which then
  // ratchets further down on later DTF days' own new lows ("RED2 LL")
  // until a decisive breach (gap>=THRESH, close<=ref) fires SAR -- closing
  // whatever is open and permanently freezing BAR tracking for the rest of
  // this instance: per spec, reactivation past a SAR exit is only through
  // BAR theory, which is currently dormant (see this module's header) --
  // so this instance simply goes dormant from here.
  const red2Events = red2EventsForLetter(wtfTrace, inst.letter, inst.formationDate, inst.endDate);
  let red2EventIdx = 0;
  let sarRefLow: number | null = null;
  let sarFired = false;
  // The RED2 date currently anchoring sarRefLow/invalidSarState -- used
  // by the kill-switch below. Null whenever nothing has armed yet.
  let sarArmedFromRed2Date: string | null = null;
  // Every "BAR 2(<letter>...)" formation for this lineage, in order --
  // the kill-switch below fires on BAR 2 (tier 2, the escalation), NOT
  // bare BAR (tier 1) alone. Confirmed real-data (DIXON.NS): RED2(A)
  // 2022-01-24's BAR(A) formed 2022-03-14 but NEVER escalated to BAR 2
  // before SL'ing (2022-05-02) -- that lineage's SAR watch (through its
  // own SAR 2 on 2022-04-19) was never killed at all; a bare BAR alone
  // does not retire the earlier RED2's SAR eligibility, only a genuine
  // BAR 2 does.
  const bar2FormationDates: string[] = [];
  {
    const bar2Re = new RegExp(`^BAR 2\\(${inst.letter}(?:\\.\\d+)?\\)$`);
    for (const { day, events } of wtfTrace) {
      if (events.some((e) => bar2Re.test(e))) bar2FormationDates.push(day.date);
    }
  }
  let sarKillBarIdx = 0;

  // INVALID SAR / INVALID SAR ENTRY -- see the module section comment
  // above stepInvalidSar. invalidSarState is non-null from the moment
  // SAR fires until SAR 2 ends it. anyInvalidationSinceLastSar decides,
  // the next time SAR fires again, whether that firing is just a fresh
  // SAR (an invalidation happened since the last one) or SAR 2 (none
  // did).
  //
  // SAR 2 is NOT a terminal exit for the whole instance -- confirmed:
  // "SAR 2 is kind of PAUSE which can get reactivated if BAR - TAR - TAR
  // ENTRY (or BAR 1 - BAR 2) stays active until new SAR occurs... it
  // terminates the idea of INVALID SAR ENTRY for THAT BAR" only. It just
  // sets invalidSarState back to null, and the NEXT genuine SAR fire (a
  // fresh RED2 re-arming and decisively breaching again) gets its own fresh, independent
  // fresh-SAR-vs-SAR-2 classification, same as any other SAR fire --
  // there is no permanent flag blocking that. The real terminal exit
  // from PRIME TREND is the WTF-level BAR SL2 event, which is already
  // handled separately (it's this instance's own endDate/endEvent, see
  // runWtfTrace/instances) -- "unless REAR 2 occurs" is likewise already
  // handled as its own separate WTF instance, not by anything here.
  let invalidSarState: InvalidSarState | null = null;
  let anyInvalidationSinceLastSar = false;

  // Stage 1's own "since it last (re)formed" tracking, purely for
  // PrimeTrendLiveStatus (computePrimeTrend's own historical trade log
  // has no use for this, per the Filter rule: a Stage-1-only window is
  // never a reported trade).
  let s1Since: string | null = null;
  let s1ActivationPrice: number | null = null;
  let hh1 = 0;
  let hh1Date: string | null = null;

  // The anchor Stage 1 breaks out against, BEFORE Stage 1 first forms.
  // Seeded from the WTF instance's own formation-week High (checkpoints[0]
  // is always that formation event), then climbs quietly on any later DAY's
  // own High once the formation week is over -- it does NOT wait for a
  // whole further WTF week to close first. WTF is only a derived resample
  // of these same daily bars, so a week's cumulative high is real,
  // already-known information the moment the day that set it has closed,
  // not a look-ahead risk to any later day in that same still-forming
  // week. (Confirmed live, INDORAMA.NS 2026-09-24: 15/09 printed a High of
  // 96.50 with a weak Close, quietly raising the anchor from 90.00 that
  // same week -- the old week-boundary-only lookup kept using the stale
  // 90.00 through 18/09, wrongly confirming Stage 1 there instead of the
  // genuine breakout on 21/09.)
  let preS1Ref: number | null = checkpoints.length > 0 ? checkpoints[0][1] : null;

  const pushRow = (
    level: number,
    side: PrimeTrendResult["side"],
    entryDate: string,
    entryPrice: number,
    exitType: string,
    exitDate: string,
    exitPrice: number,
    hh: number,
    hhDate: string | null
  ) => {
    rows.push({
      family: inst.family,
      letter: inst.letter,
      wtfFormationDate: inst.formationDate,
      level,
      side,
      entryDate,
      entryPrice,
      exitType,
      exitDate,
      exitPrice,
      highestHigh: hhDate ? hh : null,
      highestHighDate: hhDate,
    });
  };

  let i = startIdx;
  while (i < dtfDays.length && dtfDays[i].date <= inst.endDate) {
    const prev = dtfDays[i - 1];
    const cur = dtfDays[i];

    if (s1 !== null && s1.active && cur.h > hh1) {
      hh1 = cur.h;
      hh1Date = cur.date;
    }

    // --- Stage 1: DTF TZ BUY (unchanged) ---
    const wasS1Active = s1 !== null && s1.active;
    if (s1 === null) {
      if (preS1Ref !== null && containingWeekStart(wtfDates, cur.date) !== inst.formationDate) {
        if (breakoutShape(prev, cur, preS1Ref)) {
          s1 = new Stage(cur.h, cur.l);
          s1Since = cur.date;
          s1ActivationPrice = cur.h;
          // Highest High includes the entry candle's own High, not just
          // days after it -- see the Highest High comment on
          // PrimeTrendLiveStatus above.
          hh1 = cur.h;
          hh1Date = cur.date;
        } else if (cur.h > preS1Ref && cur.h - preS1Ref >= ANY) {
          preS1Ref = cur.h;
        }
      }
    } else if (s1.active) {
      if (slShape(cur, s1.refLow)) {
        s1.frozenRef = s1.refHigh;
        s1.active = false;
      } else {
        if (cur.l < s1.refLow) s1.refLow = cur.l;
        if (cur.h > s1.refHigh && cur.h - s1.refHigh >= ANY) s1.refHigh = cur.h;
      }
    } else {
      const frozenRef = s1.frozenRef as number;
      // PBAR is saved/stored but deliberately NOT executed right now
      // (per the user's own instruction) -- its internal state must
      // never again reach into Stage 1's own reactivation, which this
      // gate used to do. Confirmed real-data bug (IRCTC.NS, letter D):
      // a WTF BAR formed 2021-04-26 left PBAR's own internal state
      // active, silently blocking TZ BUY's otherwise-decisive
      // reactivation on 2021-06-07 (High 422.77 clears the frozen
      // reference 414.6 by far more than THRESH, Close 418.96 confirms
      // above it) -- cascading into every later BAR THEORY/SAR event
      // this letter should have shown from there on.
      if (breakoutShape(prev, cur, frozenRef)) {
        s1 = new Stage(cur.h, cur.l);
        s1Since = cur.date;
        s1ActivationPrice = cur.h;
        hh1 = cur.h;
        hh1Date = cur.date;
      } else if (cur.h > frozenRef && cur.h - frozenRef >= ANY) {
        s1.frozenRef = cur.h;
      }
    }
    const isS1Active = s1 !== null && s1.active;

    // Backend-true Stage 1 (DTF TZ BUY) activation/SL ladder -- recorded
    // regardless of whether anything ever escalates underneath it (see
    // stage1Checkpoints' own comment above).
    if (!wasS1Active && isS1Active) {
      stage1Checkpoints.push({ date: cur.date, label: "TZ BUY", price: (s1 as Stage).refHigh });
    }
    if (wasS1Active && !isS1Active) {
      stage1Checkpoints.push({ date: cur.date, label: "TZ BUY SL", price: (s1 as Stage).refLow });
    }

    // --- TZ BUY's own SL wipes the whole BAR/BAR ENTRY structure outright ---
    if (wasS1Active && !isS1Active) {
      if (barState !== null && barState.mode === "BAR_ENTRY_ACTIVE" && barState.rowEntryDate !== null) {
        pushRow(
          barState.level,
          sideForBarLevel(barState.level),
          barState.rowEntryDate,
          barState.rowEntryPrice as number,
          "DTF TZ BUY SL (wipes ENTRY)",
          cur.date,
          (s1 as Stage).refLow,
          barState.rowHH,
          barState.rowHHDate
        );
      }
      barState = null;
      // TZ BUY's own SL wipes the post-SAR watch too, for good -- per
      // the user's own words: "Prime trend can become inactive b[y] BAR
      // ENTRY SL, BAR SL AND TZ BUY SL." It never comes back once Stage
      // 1 itself has SL'd, even if Stage 1 later reforms (a fresh
      // postSarWatch only ever seeds off a real SAR fire again, not off
      // Stage 1 reforming).
      if (postSarWatch !== null) {
        // Per the user's own rule: "BAR ENTRY SL should occur only if
        // low and close is below the BAR ENTRY REF. LOW less the
        // threshold of .20 pts" -- a real, price-triggered event, never
        // synthesized here just because Stage 1's own TZ BUY SL'd and
        // wiped this watch out. Involving a synthetic/unrelated event
        // is never acceptable, even to keep some other letter-keyed
        // consumer's own bookkeeping tidy -- that consumer must instead
        // track the real flow of events for this specific occurrence,
        // not rely on an artificial close here.
        postSarWatch = null;
      }
    }
    // --- TZ BUY's own (re)formation starts a brand new BAR/BAR ENTRY window ---
    if (!wasS1Active && isS1Active && !sarFired) {
      barState = new BarLevelState(0, null);
      if (barLogOut !== undefined) barState.barLog = barLogOut;
    }

    // --- BAR / BAR ENTRY ladder, only while TZ BUY is active ---
    if (isS1Active && barState !== null && !sarFired) {
      const { opened, closed, nestedClosed } = stepBarLevel(barState, prev, cur, barTheoryOpenAt !== undefined && barTheoryOpenAt(cur.date));
      if (opened) {
        barState.rowEntryDate = cur.date;
        barState.rowEntryPrice = opened.price;
      }
      if (closed) {
        pushRow(
          barState.level,
          sideForBarLevel(barState.level),
          barState.rowEntryDate as string,
          barState.rowEntryPrice as number,
          closed.exitType,
          cur.date,
          closed.exitPrice,
          barState.rowHH,
          barState.rowHHDate
        );
      }
      // Nested daily BAR1->BAR2 (inside an already-active BAR ENTRY) is
      // kept running internally but deliberately not surfaced as its own
      // row right now -- confirmed: suppress it everywhere it could
      // occur (BAR ENTRY today; TAR ENTRY, BAR 1 - BAR 2, PBAR ENTRY if
      // any of them ever gain the same nested mechanism later), not just
      // here.
      void nestedClosed;
    }

    // Same gate the outer recurring SAR mechanism uses below -- SAR,
    // SAR 2, INVALID SAR and INVALID SAR ENTRY are all part of BAR
    // THEORY from the first SAR onward, so none of it can continue
    // while BAR ENTRY (PRIME TREND) is not active. Computed here,
    // ahead of the outer SAR block below, so both can share it.
    const primeTrendActiveNow =
      (barState !== null && barState.mode === "BAR_ENTRY_ACTIVE") ||
      (postSarWatch !== null && postSarWatch.mode === "BAR_ENTRY_ACTIVE");

    // --- INVALID SAR / INVALID SAR ENTRY -- see stepInvalidSar's own
    // comment above. Only steps once SAR has fired and a cycle is
    // currently live (invalidSarState non-null) -- SAR 2 ends the
    // CURRENT cycle (sets it to null) but not the mechanism itself; see
    // the module-level comment above for why there's no permanent gate.
    // Frozen (not stepped at all) while PRIME TREND is confirmed dead --
    // UNLESS a position is already genuinely open (ENTRY_ACTIVE), same
    // "already open stays open" protection every other supersession
    // rule in this file gives a committed position. Confirmed real-data
    // (ICICIBANK.NS, letter D): without this, 2011-01-11 wrongly fired a
    // fresh "SAR 2" the very day after BAR SL had already confirmed
    // PRIME TREND dead on 2011-01-10.
    if (invalidSarState !== null && (primeTrendActiveNow || invalidSarState.mode === "ENTRY_ACTIVE")) {
      const checkpointModeBefore = invalidSarState.mode;
      const checkpointRefHighBefore = invalidSarState.refHigh;
      const checkpointRefLowBefore = invalidSarState.refLow;
      const checkpointFrozenBefore = invalidSarState.frozenEntryRefHigh;
      const invalidSarResult = stepInvalidSar(invalidSarState, prev, cur);
      if (invalidSarResult.invalidSarNow) anyInvalidationSinceLastSar = true;
      if (invalidSarResult.opened) {
        invalidSarState.rowEntryDate = cur.date;
        invalidSarState.rowEntryPrice = invalidSarResult.opened.price;
        invalidSarState.everOpened = true;
      }
      if (invalidSarResult.closed) {
        pushRow(
          0,
          "INVALID SAR ENTRY",
          invalidSarState.rowEntryDate as string,
          invalidSarState.rowEntryPrice as number,
          invalidSarResult.closed.exitType,
          cur.date,
          invalidSarResult.closed.exitPrice,
          invalidSarState.rowHH,
          invalidSarState.rowHHDate
        );
      }
      // Same checkpoint rule postBarSl2Race's own standalone simulation
      // of this identical state machine uses -- see checkpointForInvalidSarStep's
      // own comment above.
      const sarStepCheckpoints = checkpointForInvalidSarStep(
        checkpointModeBefore,
        checkpointRefHighBefore,
        checkpointRefLowBefore,
        checkpointFrozenBefore,
        invalidSarState,
        invalidSarResult,
        cur
      );
      sarCheckpoints.push(...sarStepCheckpoints);
      // "SAR 2" via a decisive breach within SEEK_INVALID itself (no
      // fresh RED2 needed) -- ends THIS cycle (back to plain BAR
      // THEORY, unsuppressed), not the mechanism permanently -- the
      // next fresh SAR fire still gets its own independent
      // classification. Per the user's own later reversion, PRIME
      // TREND's own exit is back to the FIRST SAR (not SAR 2) -- that
      // exit already happens on the recurring SAR block below, the
      // moment the first real SAR fires, so `barState` is already null
      // by the time this inner cycle could ever end; this block is
      // purely about the INVALID SAR progression's own cycle boundary.
      if (invalidSarResult.sar2Now) {
        invalidSarState = null;
      }
    }

    // --- DTF SAR -- recurring kill-switch, independent of BAR state ---
    // Re-arm on every fresh WTF RED2, superseding any earlier, never-fired
    // watch. RED2's own refLow is that WHOLE WTF week's own Low -- not
    // knowable in full until the week closes -- so arming must wait until
    // we're into the NEXT WTF week, not merely the day after RED2's own
    // week-start date (which would seed the real, eventual low days before
    // it actually happened, a look-ahead bug of the same shape preS1Ref's
    // own seeding is built to avoid).
    while (
      red2EventIdx < red2Events.length &&
      cur.date > red2Events[red2EventIdx].date &&
      containingWeekStart(wtfDates, cur.date) !== red2Events[red2EventIdx].date
    ) {
      sarRefLow = red2Events[red2EventIdx].refLow;
      sarArmedFromRed2Date = red2Events[red2EventIdx].date;
      red2EventIdx += 1;
    }
    // KILL-SWITCH: once a fresh BAR 2 forms for this lineage strictly
    // after the RED2 currently anchoring the SAR watch, that RED2's own
    // SAR mechanism is DEAD -- not dormant, not merely paused --
    // regardless of what state it's in (even mid-INVALID-SAR-ENTRY or
    // waiting to reactivate). Only a FRESH RED1->RED2 (the ordinary
    // re-arm above) can open SAR eligibility again; a bare BAR (tier 1,
    // never escalating) is NOT enough on its own -- confirmed real-data
    // (DIXON.NS): RED2(A) 2022-01-24's own BAR(A) formed 2022-03-14 but
    // never escalated to BAR 2 before SL'ing (2022-05-02) -- that SAR
    // watch's own later SAR (2022-05-04) is genuine, nothing kills it.
    // Strictly BEFORE cur.date (not <=): the BAR 2's own formation date
    // is the first day of its WTF week, and that same day's own daily
    // breakout can simultaneously confirm a real SAR-mechanism event
    // (e.g. an INVALID SAR ENTRY escalation) -- killing before THIS
    // day's own stepInvalidSar call ever runs would erase that same-day
    // event. Confirmed real-data (DIXON.NS, hidden RED2(B) 2024-01-15,
    // tarTbar.ts's own hiddenRed2SarCheckpoints): BAR 2(B.2) is dated
    // 2024-02-19, the SAME day INVALID SAR ENTRY decisively confirms.
    while (sarKillBarIdx < bar2FormationDates.length && bar2FormationDates[sarKillBarIdx] < cur.date) {
      // Once this cycle has ever reached an open INVALID SAR ENTRY
      // position, the kill-switch leaves it alone entirely -- it is a
      // live, committed structure by then, same "already-open stays
      // untouched" protection every other supersession rule in this
      // codebase gives an open position; only a watch that never got
      // that far is fair game. See InvalidSarState.everOpened's own
      // comment -- confirmed real-data (ICICIBANK.NS): without this
      // guard, BAR 2(C.3) forming 2005-11-14 wiped out the INVALID SAR
      // ENTRY that opened 2005-11-16 before it could ever reach its own
      // already-confirmed 2005-11-21 SL.
      const committed = invalidSarState !== null && invalidSarState.everOpened;
      if (sarArmedFromRed2Date !== null && bar2FormationDates[sarKillBarIdx] > sarArmedFromRed2Date && !committed) {
        sarRefLow = null;
        invalidSarState = null;
        sarArmedFromRed2Date = null;
      }
      sarKillBarIdx += 1;
    }
    // SAR itself is recurring: it must keep re-arming and firing on EVERY
    // qualifying RED2, not just the first ever -- `sarFired` below is a
    // SEPARATE, permanent flag (gates the ordinary BAR/PBAR ladder from
    // ever resuming once SAR has fired at all, per "reactivation past a
    // SAR exit is only through BAR theory"); it must never also gate
    // whether SAR itself can fire again.
    //
    // SAR is purely an EXIT -- confirmed: "If and only if BAR ENTRY for
    // PRIME TREND is active, SAR is considered." Per the user's own
    // correction, this is NOT a one-time gate spent after the first SAR
    // -- SAR, SAR 2, INVALID SAR and INVALID SAR ENTRY are part of BAR
    // THEORY from the first time, same as TAR/REAR, and BAR THEORY
    // cannot occur while BAR ENTRY (PRIME TREND) is not active: "once
    // BAR ENTRY SL is confirmed, SAR AND SAR 2 is not possible since
    // PRIME TREND IS NOT ACTIVE." So EVERY SAR fire, first or recurring,
    // requires BAR ENTRY to be genuinely active right now -- via the real
    // ladder (barState) before the first SAR, or the post-SAR watch
    // (postSarWatch) from then on. A decisive breach while neither is
    // active does not fire (does not spend the watch -- the reference
    // low still ratchets quietly in the background on the new low either
    // way, same as any ordinary non-breach lower low, so the watch stays
    // live until a breach coincides with BAR ENTRY being active again).
    // Confirmed via COCHINSHIP: the 2023-01-10 breach of
    // sarRefLow=245.90 (armed off RED2(B) 2022-12-19) landed with BAR
    // ENTRY already SL'd (2022-12-23) -- nothing open -- so it must NOT
    // fire.
    const shouldEvaluateSarFire = primeTrendActiveNow;
    if (sarRefLow !== null) {
      if (shouldEvaluateSarFire && slShape(cur, sarRefLow)) {
        sarCheckpoints.push({ date: cur.date, label: "SAR", price: cur.l, level: sarRefLow });
        // Captured BEFORE sarFired is overwritten below -- distinguishes
        // the very first SAR ever (never "SAR 2") from a later one.
        const sarFiredAlready = sarFired;
        sarFired = true;

        // Per the user's own later reversion back to the original rule:
        // "EXIT FOR PRIME TREND ENTRY AND BAR THEORY ENTRY AT SAR AND
        // NOT SAR 2" -- PRIME TREND's own open BAR ENTRY force-closes on
        // ANY real SAR fire (first or recurring), unconditionally, same
        // as BAR THEORY's own SAR-exit mechanism in tarTbar.ts. SAR 2's
        // own classification (below) still governs the INVALID SAR
        // progression's own cycle boundary and display label, just no
        // longer gates this force-close.
        if (barState !== null && barState.mode === "BAR_ENTRY_ACTIVE" && barState.rowEntryDate !== null) {
          pushRow(
            barState.level,
            sideForBarLevel(barState.level),
            barState.rowEntryDate,
            barState.rowEntryPrice as number,
            "DTF SAR",
            cur.date,
            // Higher of the SAR level and BAR ENTRY's own SL level (user's
            // rule, 2026-12-11) -- price falls through the higher one first.
            gapDownExit(Math.max(sarRefLow, barState.barEntryRefLow - THRESH), cur),
            barState.rowHH,
            barState.rowHHDate
          );
        }
        // Seed the post-SAR watch here, ONCE, before discarding barState
        // itself -- see postSarWatch's own comment above. Only when an
        // actual open entry existed to seed from (a bare tier-1 BAR with
        // no BAR ENTRY ever reached has nothing of this kind to carry
        // forward).
        if (postSarWatch === null && barState !== null && barState.mode === "BAR_ENTRY_ACTIVE") {
          postSarWatch = new BarLevelState(0, null);
          postSarWatch.mode = "BAR_ENTRY_ACTIVE";
          postSarWatch.barRefHigh = barState.barRefHigh;
          postSarWatch.barRefLow = barState.barRefLow;
          postSarWatch.barEntryRefHigh = barState.barEntryRefHigh;
          postSarWatch.barEntryRefLow = barState.barEntryRefLow;
          postSarWatch.topRef = Math.max(barState.topRef, barState.barRefHigh, barState.barEntryRefHigh);
          postSarWatch.gateEstablished = true;
        }
        barState = null;

        // "SAR 2" only applies when there's a currently LIVE cycle that
        // never invalidated -- if the mechanism is currently dormant
        // (invalidSarState already null, e.g. a previous SAR 2 already
        // paused it, or this is the very first SAR ever), THIS fire is
        // always just a fresh SAR that opens a brand new cycle, never a
        // repeat SAR 2 -- anyInvalidationSinceLastSar is stale leftover
        // bookkeeping from a dead cycle, not a reason to stay paused.
        // Confirmed via COCHINSHIP: 2024-08-06's SAR 2 (immediate
        // breach the day after the first-ever SAR) must not keep
        // re-firing as SAR 2 forever after -- 2024-12-23's fresh RED2-
        // armed SAR must open a real INVALID SAR cycle.
        const hasLiveCycleWithoutInvalidation = invalidSarState !== null && !anyInvalidationSinceLastSar;
        const isSar2 = sarFiredAlready && hasLiveCycleWithoutInvalidation;

        // INVALID SAR ENTRY itself -- close any open row. Its own
        // occurrence/SL/reactivation mechanics are unchanged -- it
        // always closes on any SAR fire, same as before.
        if (invalidSarState !== null && invalidSarState.mode === "ENTRY_ACTIVE" && invalidSarState.rowEntryDate !== null) {
          pushRow(
            0,
            "INVALID SAR ENTRY",
            invalidSarState.rowEntryDate,
            invalidSarState.rowEntryPrice as number,
            "DTF SAR",
            cur.date,
            gapDownExit(Math.max(sarRefLow, invalidSarState.refLow - THRESH), cur),
            invalidSarState.rowHH,
            invalidSarState.rowHHDate
          );
        }
        // Every fresh SAR fire opens a new INVALID SAR cycle, whatever
        // BAR THEORY's own state is (even fully dormant, nothing open or
        // seeking) -- confirmed via DIXON: the 2022-02-18 recurring SAR
        // refire, with TAR and BAR 1 - BAR 2 both fully dormant (TAR SL
        // 2022-01-27, BAR 2 SL 2022-02-11, no WTF BAR reform yet), opens
        // exactly the INVALID SAR cycle already independently confirmed
        // by this file's own header comment above (23/02/22 INVALID SAR
        // -> 24/02/22 INVALID SAR SL -> 25/02/22 INVALID SAR (reform) ->
        // 07/03/22 INVALID SAR SL), which continues on to the real
        // 2022-04-05 INVALID SAR ENTRY. An earlier attempt to gate this
        // on BAR THEORY being "alive" broke that already-confirmed
        // chain -- removed.
        if (isSar2) {
          // SAR 2 -- ends THIS cycle only (invalidSarState back to
          // null, BAR THEORY unsuppressed from here); the next fresh
          // SAR fire gets its own independent classification.
          sarCheckpoints.push({ date: cur.date, label: "SAR 2", price: cur.l });
          invalidSarState = null;
        } else {
          invalidSarState = new InvalidSarState(cur.h, cur.l);
          anyInvalidationSinceLastSar = false;
        }
        // Spent -- must re-arm from a FRESH RED2 before firing again.
        sarRefLow = null;
      } else if (cur.l < sarRefLow) {
        sarRefLow = cur.l;
        sarCheckpoints.push({ date: cur.date, label: "SAR LL", price: cur.l });
      }
    }

    // The post-SAR watch keeps running, completely independently of
    // whatever BAR THEORY (INVALID SAR ENTRY/TAR/the nested route) is
    // doing in parallel -- see postSarWatch's own comment above. Every
    // SL/reactivation it produces is this anchor's own PRIME TREND
    // foundation going inactive/active again.
    if (postSarWatch !== null) {
      const modeBefore = postSarWatch.mode;
      const { opened, closed } = stepBarLevel(postSarWatch, prev, cur, false);
      if (closed) {
        // "DTF BAR SL (wipes ENTRY)"/"DTF BAR SL + DTF BAR ENTRY SL" --
        // BAR's own (wider) reference breached, taking BAR ENTRY with it
        // either way -- vs. the clean "DTF BAR ENTRY SL" alone.
        const label = closed.exitType.includes("BAR SL") ? "BAR SL" : "BAR ENTRY SL";
        sarCheckpoints.push({ date: cur.date, label, price: closed.exitPrice });
      }
      if (opened) {
        sarCheckpoints.push({ date: cur.date, label: "BAR ENTRY", price: opened.price });
      } else if (modeBefore !== "BAR_ACTIVE" && postSarWatch.mode === "BAR_ACTIVE") {
        sarCheckpoints.push({ date: cur.date, label: "BAR", price: postSarWatch.barActivationPrice as number });
      }
    }

    i += 1;
  }

  // Per the user's own rule: "BAR ENTRY SL should occur only if low and
  // close is below the BAR ENTRY REF. LOW less the threshold of .20
  // pts" -- never synthesized at this instance's own scope boundary.
  // SAR itself does not mean BAR ENTRY SL triggered ("I will judge that
  // I have to exit" -- the user's own words); PRIME TREND genuinely
  // stays active, with no closing event, until a real one occurs.
  // "Involving synthetic or unrelated events is a crime" -- any
  // downstream consumer that needs this interval to close must instead
  // track the real flow of events for this specific occurrence, never
  // a letter-keyed artificial close.

  // Window ended with an open BAR-ENTRY-level row -- the exit is whatever
  // ended this WTF instance (already resolved on inst), same as the old
  // Stage 2 "still open" handling.
  // Except when it ended at BAR SL2: per the user's own rule the exit is
  // BAR SL2 -> SAR, never the BAR SL2 week itself, so the open BAR ENTRY
  // keeps running (own SL first, else SAR) until it really closes.
  // Confirmed real-data (RELINFRA, letter A): BAR SL2(A.1) 02/06/2008, SAR
  // 20/06/2008 (level 976.35), SAR 2 23/06/2008 -- the trade was closed at
  // the 02/06 week's low, which also hid the SAR and SAR 2.
  if (
    inst.endEvent !== null &&
    inst.endEvent.startsWith("BAR SL2(") &&
    barState !== null &&
    barState.mode === "BAR_ENTRY_ACTIVE" &&
    barState.rowEntryDate !== null
  ) {
    const { row, watch } = runOpenEntryPastBarSl2(dtfDays, wtfTrace, inst, i, s1, barState);
    pushRow(barState.level, sideForBarLevel(barState.level), barState.rowEntryDate, barState.rowEntryPrice as number, row.exitType, row.exitDate, row.exitPrice, barState.rowHH, barState.rowHHDate);
    sarCheckpoints.push(...watch);
    barState = null;
  }
  if (barState !== null && barState.mode === "BAR_ENTRY_ACTIVE" && barState.rowEntryDate !== null) {
    const exitType = inst.endEvent !== null ? inst.endEvent : "still open";
    pushRow(
      barState.level,
      sideForBarLevel(barState.level),
      barState.rowEntryDate,
      barState.rowEntryPrice as number,
      exitType,
      inst.endDate,
      inst.endPrice as number,
      barState.rowHH,
      barState.rowHHDate
    );
  }
  // Same "still open" handling for INVALID SAR ENTRY itself.
  if (invalidSarState !== null && invalidSarState.mode === "ENTRY_ACTIVE" && invalidSarState.rowEntryDate !== null) {
    const exitType = inst.endEvent !== null ? inst.endEvent : "still open";
    pushRow(
      0,
      "INVALID SAR ENTRY",
      invalidSarState.rowEntryDate,
      invalidSarState.rowEntryPrice as number,
      exitType,
      inst.endDate,
      inst.endPrice as number,
      invalidSarState.rowHH,
      invalidSarState.rowHHDate
    );
  }

  // Per the user's own rule: show the correct event on the actual day it
  // happened, for both WTF and DTF -- no merging. This file used to merge
  // a DTF-side row's own exit type with the instance's LATER, independent
  // WTF-side failure label (whenever no further DTF reactivation happened
  // in between), to avoid showing a DTF close with no explanation. But the
  // merge had no check on how far apart the two events actually were --
  // confirmed real-data (ICICIBANK.NS, letter D): a DTF close on
  // 2013-02-14 was merge-labeled with "TZ BUY 2 SL" even though that WTF
  // event doesn't fire until 2013-04-01 (46 days later); a separate
  // instance's DTF close was merge-labeled "TZ BUY SL" 346 days before
  // the real one. Removed entirely -- each row now always shows its own,
  // real, independently-dated exit type.
  const stage1Active = s1 !== null && s1.active;
  // BAR (tier 1) currently active -- the main ladder's own pre-escalation
  // state, distinct from stage2Active below.
  const barActive = barState !== null && barState.mode === "BAR_ACTIVE";
  // "Stage 2" now means "BAR ENTRY (or REAR ENTRY / REAR RE-ENTER) is
  // currently active" -- a bare BAR alone (pre-escalation) is never
  // surfaced here, same filter rule as the historical trade log.
  const stage2Active = barState !== null && barState.mode === "BAR_ENTRY_ACTIVE";
  // PBAR is currently dormant (relocated to lib/primeTrendBarTheory.ts,
  // not part of active computation) -- always false/null below.
  const pbarTier1Active = false;
  const pbarActive = false;
  const live: PrimeTrendLiveStatus = {
    family: inst.family,
    letter: inst.letter,
    stage1Active,
    stage1Since: stage1Active ? s1Since : null,
    stage1ActivationPrice: stage1Active ? s1ActivationPrice : null,
    stage1StopLoss: stage1Active && s1 ? s1.refLow : null,
    stage1HighestHigh: stage1Active ? (hh1Date ? hh1 : null) : null,
    stage1HighestHighDate: stage1Active ? hh1Date : null,
    barActive,
    barSince: barActive ? (barState as BarLevelState).barFormationDate : null,
    barActivationPrice: barActive ? (barState as BarLevelState).barActivationPrice : null,
    barStopLoss: barActive ? (barState as BarLevelState).barRefLow : null,
    barHighestHigh: barActive ? (barState as BarLevelState).barRefHigh : null,
    barHighestHighDate: barActive ? (barState as BarLevelState).barRefHighDate : null,
    stage2Active,
    stage2Since: stage2Active ? (barState as BarLevelState).rowEntryDate : null,
    stage2ActivationPrice: stage2Active ? (barState as BarLevelState).rowEntryPrice : null,
    stage2StopLoss: stage2Active ? (barState as BarLevelState).barEntryRefLow : null,
    stage2HighestHigh: stage2Active ? ((barState as BarLevelState).rowHHDate ? (barState as BarLevelState).rowHH : null) : null,
    stage2HighestHighDate: stage2Active ? (barState as BarLevelState).rowHHDate : null,
    pbarTier1Active,
    pbarTier1Since: null,
    pbarTier1ActivationPrice: null,
    pbarTier1StopLoss: null,
    pbarTier1HighestHigh: null,
    pbarTier1HighestHighDate: null,
    pbarActive,
    pbarSince: null,
    pbarActivationPrice: null,
    pbarStopLoss: null,
    pbarHighestHigh: null,
    pbarHighestHighDate: null,
  };

  return [rows, live, sarCheckpoints, stage1Checkpoints];
}

// --------------------------------------------------------------------
// Public entry point
// --------------------------------------------------------------------

export interface OhlcRow {
  date: string;
  o: number;
  h: number;
  l: number;
  c: number;
}

export function prepare(wtfRows: OhlcRow[], dtfRows: OhlcRow[], wtfTraceOverride?: WtfTraceEntry[]) {
  const wtfDays: Day[] = wtfRows.map((r) => ({ date: r.date, o: r.o, h: r.h, l: r.l, c: r.c }));
  const dtfDays: Day[] = dtfRows.map((r) => ({ date: r.date, o: r.o, h: r.h, l: r.l, c: r.c }));
  const wtfDates = wtfDays.map((d) => d.date);
  // `wtfTraceOverride`: supplied ONLY by runWtfTrace's own pass-1-derived
  // call back into computePrimeTrend (via barEntryActiveIntervals), to
  // avoid infinite recursion -- runWtfTrace(..., dtfDays) below would
  // otherwise call back into this exact function again. Every ordinary
  // external caller omits it, getting the full two-pass, DTF-aware trace.
  const wtfTrace = wtfTraceOverride ?? runWtfTrace(wtfDays, undefined, undefined, dtfDays);
  const lastDtfDate = dtfDays.length > 0 ? dtfDays[dtfDays.length - 1].date : null;
  const rawInstances = allInstances(wtfTrace, lastDtfDate);
  // See raceFreshLineage's own comment -- a fresh, independent lineage
  // starting while an existing TZ BUY 2 is alive but its own DTF TZ BUY
  // hasn't confirmed yet can win the race to DTF TZ BUY and take over
  // Prime Trend's own tracking for that slot; the original is left
  // dormant (simply not returned here), never terminated.
  const racedInstances = rawInstances.map((inst) => raceFreshLineage(wtfDays, dtfDays, wtfTrace, wtfDates, inst));
  // Two different originals that each lost to the SAME underlying fresh
  // lineage (e.g. sequential same-letter reforms both beaten by one
  // later competing cycle) would otherwise double-count that one real
  // trade -- dedupe by the instance's own real identity (family +
  // formation + end), not by letter, which is only ever a fresh engine
  // run's own cosmetic bookkeeping.
  const seen = new Set<string>();
  const dedupedInstances = racedInstances.filter((inst) => {
    const key = `${inst.family}|${inst.formationDate}|${inst.endDate}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Per the user's own rule: "No 2 lineage from here on will be running
  // simultaneously... Once the TZ BUY 2 confirms the SAR 2 for any BAR
  // SL 2 will end the lineage. Only after that NEW LINEAGE CAN START."
  // This is a GLOBAL constraint, not a per-letter one -- confirmed by
  // the user's own direct correction: a BRAND NEW letter's first-ever
  // "TZ BUY 2" (DIXON.NS, letter B, 2023-05-29) is STILL illegitimate
  // while an EARLIER lineage under a DIFFERENT letter (A) is itself
  // still unresolved (A's own first BAR SL2 was 2022-05-09, but SAR 2
  // off it never confirms until 2025-12-30) -- "Why are you showing TZ
  // BUY in 2023. Is there any BAR SL2-SAR2 in between?" There was not,
  // so letter B's entire lineage must produce ZERO output until
  // 2025-12-30, regardless of it being a fresh letter. Once ANY "TZ BUY
  // 2" family instance has EVER confirmed (escalated past Stage 1 at
  // all), the WHOLE mechanism is OWNED by that one continuing lineage
  // until ITS OWN BAR SL2's own SAR mechanism confirms a real "SAR 2"
  // -- an ordinary non-escalating failure (plain "TZ BUY
  // SL(letter)"/"TZ BUY 2 SL(letter)", no BAR SL2 at all) does NOT
  // trigger this gate at all -- Stage 1's own ordinary reactivation
  // above its own highest reference high, unchanged, confirmed
  // elsewhere. PRIME TREND's own RED2-anchored exit (SAR 2 closing an
  // escalated BAR ENTRY) does NOT end the lineage either -- only a
  // genuine BAR SL2 does; BAR THEORY and that same lineage's own letter
  // persist through that exit. REAR/REAR 2/REAR RE-ENTER 2 instances
  // are this SAME lineage's own post-BAR-SL2 continuation (reform
  // above the BAR 2's own reference high), never a new one -- they
  // neither trigger nor are blocked by this gate. Processed in strict
  // formation-date order across EVERY letter (not the array's own
  // per-family-per-letter construction order) so a global ordering
  // violation can never slip through. Everything blocked here produces
  // ZERO output for its own entire life, same "continue" shape as every
  // other eligibility gate in this codebase (zero output, not even
  // backend).
  // A top-level instance's own `endEvent` only names the FIRST "BAR
  // SL2(letter.N)" that happened to end wtfInstancesForFamily's own
  // tracking -- the SAME continuing lineage can go through several
  // MORE internal BAR 1/BAR 2/BAR SL2 sub-reforms afterward (A.3, A.4,
  // A.5, ...), each potentially superseding the previous one's own SAR
  // watch (the fresh-BAR-2 kill-switch, same mechanism postBarSl2Race
  // itself already models) before ANY of them finally confirms a real
  // SAR 2. Confirmed real-data (DIXON.NS, letter A): the race anchored
  // on the FIRST BAR SL2 (A.2, 2022-05-09) alone never confirms (killed
  // by later fresh BARs) -- the real, lineage-ending SAR 2 only arrives
  // 2025-12-30, off a LATER sub-lineage's own BAR SL2 (2025-12-08). The
  // earliest confirmed SAR 2 across EVERY "BAR SL2(letter.N)" this
  // letter's own wtfTrace text ever produces is what actually ends it.
  function firstBarSl2Sar2DateForLetter(letter: string, formationDate: string): string | null {
    const pattern = new RegExp(`^BAR SL2\\(${letter}\\.(\\d+)\\)$`);
    let earliest: string | null = null;
    for (const { day, events } of wtfTrace) {
      for (const e of events) {
        if (!pattern.test(e)) continue;
        const synthetic: WtfInstance = { family: "TZ BUY 2", letter, formationDate, endDate: day.date, endEvent: e, endPrice: day.l };
        const race = postBarSl2Race(dtfDays, wtfTrace, synthetic);
        // Checking raceTriggeredDate alone -- see its own comment at the
        // other call site above for why outcome can no longer be
        // "RACE_TRIGGERED" by the time this function returns.
        if (race !== null && race.raceTriggeredDate !== null) {
          if (earliest === null || race.raceTriggeredDate < earliest) earliest = race.raceTriggeredDate;
        }
      }
    }
    return earliest;
  }
  let globalLineageBlockedUntil: string | null | undefined = undefined;
  const blockedInstanceKeys = new Set<string>();
  const tzBuy2Instances = dedupedInstances
    .filter((inst) => inst.family === "TZ BUY 2")
    .sort((a, b) => (a.formationDate < b.formationDate ? -1 : a.formationDate > b.formationDate ? 1 : 0));
  for (const inst of tzBuy2Instances) {
    if (
      globalLineageBlockedUntil !== undefined &&
      (globalLineageBlockedUntil === null || inst.formationDate < globalLineageBlockedUntil)
    ) {
      blockedInstanceKeys.add(`${inst.family}|${inst.letter}|${inst.formationDate}|${inst.endDate}`);
      continue;
    }
    if (inst.endEvent !== null && inst.endEvent.startsWith("BAR SL2(")) {
      globalLineageBlockedUntil = firstBarSl2Sar2DateForLetter(inst.letter, inst.formationDate);
    } else {
      globalLineageBlockedUntil = undefined;
    }
  }
  const instances = dedupedInstances.filter(
    (inst) => !blockedInstanceKeys.has(`${inst.family}|${inst.letter}|${inst.formationDate}|${inst.endDate}`)
  );
  return { dtfDays, wtfTrace, wtfDates, instances };
}

/** Returns a list of PrimeTrendResult, one per closed (or still-open)
 * entry/exit cycle across every WTF TZ BUY 2 / REAR 2 / REAR RE-ENTER 2
 * instance that produced at least one confirmed Stage 2 (DTF TZ BUY
 * ENTRY) before its own failure -- every closed cycle within a window is
 * its own permanent row, not just the last one. Instances with no
 * confirmed entry at all are silently excluded, per the PRIME TREND
 * filter rule (see PRIME_TREND_RULEBOOK.md). */
/** Same race rule as computeRacedOutGate above, applied to this
 * function's OWN level-0 "BAR ENTRY" rows directly, not just the
 * separate Stage 1 (tier 5) ladder -- confirmed real-data (ICICIBANK.NS):
 * instance B (formed 2018-11-12), already raced out by instance A
 * (formed 2020-11-09, BAR ENTRY active continuously 2020-12-24 through
 * 2021-11-16), still independently reconfirmed its OWN fresh "BAR ENTRY"
 * on 2021-04-01 -- a SEPARATE blind spot from the Stage 1 one: that fix
 * only filtered the tier 5 ladder computeStage1Checkpoints returns, and
 * never touched this function's own tier 6 output, which has the exact
 * same "no awareness of a newer instance already active" gap. Built the
 * same self-contained way (sourced from THIS function's own per-instance
 * `rows`, never calling computeStage1Checkpoints/barEntryActiveIntervals,
 * to avoid the same recursion already found and fixed once). */
/** Mirrors barEntryActiveIntervals' own per-row interval-building
 * algorithm EXACTLY, including its "DTF SAR -- the post-SAR watch takes
 * over from here, continuing this same anchor's own active/inactive
 * cycle" rule -- just keyed per INSTANCE (letter@formationDate) instead
 * of per letter, and built from data the caller already has rather than
 * calling barEntryActiveIntervals/computePrimeTrend directly (which
 * recurses -- see computeRacedOutGate's own comment on the recursion
 * already found once). Confirmed real-data bug this closes
 * (ICICIBANK.NS): a first version of the race-gate treated ANY non-
 * "still open" exitType as closing an instance's active interval,
 * including "DTF SAR" -- but DTF SAR is instance A's OWN continuation
 * (reaching the next, favorable stage), not a death, so treating it as
 * a close wrongly let a long-raced-out instance (B) resume producing
 * its own stale checkpoints (TZ BUY SL 2021-11-26) the moment A's own
 * row's exitDate (2021-11-16) passed, even though A's reign had not
 * actually ended. */
/** First day each letter's cycle is over: the day after the SAR 2 of its BAR
 * SL2s (BAR SL2 -> SAR -> SAR 2). Cached per trace. */
const haltDatesCache = new WeakMap<WtfTraceEntry[], Map<string, string[]>>();
function haltDatesByLetter(dtfRows: OhlcRow[], wtfTrace: WtfTraceEntry[]): Map<string, string[]> {
  const cached = haltDatesCache.get(wtfTrace);
  if (cached !== undefined) return cached;
  const halts = new Map<string, string[]>();
  const dtfDays: Day[] = dtfRows.map((r) => ({ date: r.date, o: r.o, h: r.h, l: r.l, c: r.c }));
  for (const { day, events } of wtfTrace) {
    for (const e of events) {
      const m = /^BAR SL2\(([^)]+)\)$/.exec(e);
      if (!m) continue;
      const letter = m[1].split(".")[0];
      const r = postBarSl2Race(dtfDays, wtfTrace, { family: "TZ BUY 2", letter, formationDate: wtfTrace[0].day.date, endDate: day.date, endEvent: e, endPrice: day.l });
      if (r === null || r.raceTriggeredDate === null) continue;
      // Over from the day AFTER the SAR 2 -- the SAR 2 itself still belongs
      // to (and shows for) the cycle it halts. Last day of data: still that day.
      const sar2 = r.raceTriggeredDate;
      const next = dtfDays.find((d) => d.date > sar2);
      if (next !== undefined) halts.set(letter, [...(halts.get(letter) ?? []), next.date].sort());
    }
  }
  haltDatesCache.set(wtfTrace, halts);
  return halts;
}
/** A halted cycle is over: a BAR ENTRY still open at that SAR 2 ends there,
 * so it can neither keep another cycle out nor count as an active PRIME
 * TREND again later. Confirmed real-data (LT): BAR ENTRY 22/07/2021, halt
 * 12/05/2022, was still counted active in 2023. */
function capAtHalt(halts: string[] | undefined, since: string, until: string | null): string | null {
  const halt = (halts ?? []).find((h) => h > since);
  return halt !== undefined && (until === null || halt < until) ? halt : until;
}

function buildBarEntryIntervalsByInstance(
  wtfRows: OhlcRow[],
  dtfRows: OhlcRow[],
  wtfTrace: WtfTraceEntry[],
  instanceRows: { letter: string; formationDate: string; rows: PrimeTrendResult[] }[]
): Map<string, { entryDate: string; untilDate: string | null }[]> {
  const postSarEventsByLetter = new Map<string, { date: string; active: boolean }[]>();
  for (const { letter, checkpoints } of computePrimeTrendCheckpoints(wtfRows, dtfRows, wtfTrace)) {
    const events: { date: string; active: boolean }[] = [];
    for (const c of checkpoints) {
      if (c.label === "BAR ENTRY SL" || c.label === "BAR SL") events.push({ date: c.date, active: false });
      else if (c.label === "BAR ENTRY") events.push({ date: c.date, active: true });
    }
    if (events.length === 0) continue;
    const existing = postSarEventsByLetter.get(letter);
    if (existing) existing.push(...events);
    else postSarEventsByLetter.set(letter, events);
  }
  for (const events of postSarEventsByLetter.values()) events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const result = new Map<string, { entryDate: string; untilDate: string | null }[]>();
  const haltsByLetter = haltDatesByLetter(dtfRows, wtfTrace);
  const addInterval = (key: string, interval: { entryDate: string; untilDate: string | null }) => {
    interval = { ...interval, untilDate: capAtHalt(haltsByLetter.get(key.slice(0, key.lastIndexOf("@"))), interval.entryDate, interval.untilDate) };
    const existing = result.get(key);
    if (existing) existing.push(interval);
    else result.set(key, [interval]);
  };

  for (const { letter, formationDate, rows } of instanceRows) {
    const key = `${letter}@${formationDate}`;
    for (const r of rows) {
      if (r.side !== "BAR ENTRY" || r.level !== 0) continue;
      if (r.exitType === "still open") {
        addInterval(key, { entryDate: r.entryDate, untilDate: null });
        continue;
      }
      if (r.exitType !== "DTF SAR") {
        addInterval(key, { entryDate: r.entryDate, untilDate: r.exitDate });
        continue;
      }
      const events = postSarEventsByLetter.get(letter) ?? [];
      let cycleStart = r.entryDate;
      let searchFrom = r.exitDate;
      for (;;) {
        const inactiveEvt = events.find((e) => !e.active && e.date > searchFrom);
        if (!inactiveEvt) {
          addInterval(key, { entryDate: cycleStart, untilDate: null });
          break;
        }
        addInterval(key, { entryDate: cycleStart, untilDate: inactiveEvt.date });
        const activeEvt = events.find((e) => e.active && e.date > inactiveEvt.date);
        if (!activeEvt) break;
        cycleStart = activeEvt.date;
        searchFrom = activeEvt.date;
      }
    }
  }
  return result;
}

function filterRacedOutBarEntryRows(
  wtfRows: OhlcRow[],
  dtfRows: OhlcRow[],
  wtfTrace: WtfTraceEntry[],
  instanceRows: { letter: string; formationDate: string; rows: PrimeTrendResult[] }[]
): PrimeTrendResult[] {
  const barEntryRowsByInstance = buildBarEntryIntervalsByInstance(wtfRows, dtfRows, wtfTrace, instanceRows);

  // Deliberately NOT computeRacedOutGate's own "is this instance itself
  // already active" self-exemption -- here that check is circular: the
  // very row being evaluated IS the candidate interval that would make
  // "itself active" trivially true. The only question for a BAR ENTRY
  // row's own FORMATION is "was some OTHER, newer instance already
  // active at this entryDate", full stop, never exempted by the row's
  // own existence.
  // The cycle an instance belongs to is born at the latest TZ GREEN(letter)
  // on or before the instance's own formation. Per the user's own rule
  // (2026-12-10): a SENIOR cycle stays dormant -- no BAR ENTRY of its own --
  // while a JUNIOR cycle's BAR ENTRY is active, however late the senior's
  // own TZ BUY 2 instance formed. Confirmed real-data (INDIGO): junior B
  // (born 11/05/2020) has BAR ENTRY 28/06/2023 active; senior A (born
  // 15/10/2018) must not get BAR ENTRY 06/07, 11/07, 19/07/2023 (its TZ BUY
  // 2 instance of 05/06/2023 is "newer" than B's, but A is the senior).
  function cycleBornDate(letter: string, date: string): string {
    const green = new RegExp(`^TZ GREEN\\(${letter}\\)$`);
    let born = "";
    for (const { day, events } of wtfTrace) {
      if (day.date > date) break;
      if (events.some((e) => green.test(e))) born = day.date;
    }
    return born;
  }
  const bornByKey = new Map<string, string>();
  for (const { letter, formationDate } of instanceRows) bornByKey.set(`${letter}@${formationDate}`, cycleBornDate(letter, formationDate));
  function someOtherNewerInstanceActive(ownKey: string, formationDate: string, date: string): boolean {
    const ownBorn = bornByKey.get(ownKey) ?? "";
    for (const [otherKey, ivs] of barEntryRowsByInstance) {
      if (otherKey === ownKey) continue;
      const otherFormationDate = otherKey.slice(otherKey.lastIndexOf("@") + 1);
      const otherBorn = bornByKey.get(otherKey) ?? "";
      // Only a JUNIOR cycle (born later) -- or, within the same cycle, a
      // newer instance -- can keep this one out.
      const otherIsJunior = otherBorn > ownBorn || (otherBorn === ownBorn && otherFormationDate > formationDate);
      if (!otherIsJunior) continue;
      if (ivs.some((iv) => date >= iv.entryDate && (iv.untilDate === null || date < iv.untilDate))) return true;
    }
    return false;
  }

  const results: PrimeTrendResult[] = [];
  for (const { letter, formationDate, rows } of instanceRows) {
    const ownKey = `${letter}@${formationDate}`;
    for (const r of rows) {
      if (
        r.family === "TZ BUY 2" &&
        r.side === "BAR ENTRY" &&
        r.level === 0 &&
        someOtherNewerInstanceActive(ownKey, formationDate, r.entryDate)
      ) {
        continue;
      }
      results.push(r);
    }
  }
  return results;
}

export function computePrimeTrend(
  wtfRows: OhlcRow[],
  dtfRows: OhlcRow[],
  barTheoryOpenAt?: (letter: string) => (date: string) => boolean,
  wtfTraceOverride?: WtfTraceEntry[]
): PrimeTrendResult[] {
  const { dtfDays, wtfTrace, wtfDates, instances } = prepare(wtfRows, dtfRows, wtfTraceOverride);

  const instanceRows: { letter: string; formationDate: string; rows: PrimeTrendResult[] }[] = [];
  for (const inst of instances) {
    const [rows] = simulateDtfAll(dtfDays, wtfTrace, wtfDates, inst, barTheoryOpenAt ? barTheoryOpenAt(inst.letter) : undefined);
    instanceRows.push({ letter: inst.letter, formationDate: inst.formationDate, rows });
  }
  return filterRacedOutBarEntryRows(wtfRows, dtfRows, wtfTrace, instanceRows);
}

/** The RED2-anchored recurring SAR mechanism's own full dated checkpoint
 * ladder (SAR/SAR LL/INVALID SAR/.../SAR 2), per instance, mirroring
 * postBarSl2Race's own checkpoint exposure for the BAR-SL2-anchored
 * variant -- built the same way computePrimeTrend itself is, just
 * returning simulateDtfAll's 3rd element instead of its 1st. Confirmed
 * real-data (DIXON.NS): this is what makes the otherwise-invisible
 * 2021-08-24 "SAR 2" (nothing open at that exact moment, so it never
 * appears in computePrimeTrend's own row-based output) show up at all. */
export function computePrimeTrendCheckpoints(wtfRows: OhlcRow[], dtfRows: OhlcRow[], wtfTraceOverride?: WtfTraceEntry[]): { letter: string; formationDate: string; checkpoints: PostBarSl2Checkpoint[] }[] {
  const { dtfDays, wtfTrace, wtfDates, instances } = prepare(wtfRows, dtfRows, wtfTraceOverride);

  const results: { letter: string; formationDate: string; checkpoints: PostBarSl2Checkpoint[] }[] = [];
  for (const inst of instances) {
    const [, , checkpoints] = simulateDtfAll(dtfDays, wtfTrace, wtfDates, inst);
    if (checkpoints.length > 0) results.push({ letter: inst.letter, formationDate: inst.formationDate, checkpoints });
  }
  return results;
}

/** Per the user's own rule: "BAR SL 2 - SAR - SAR 2 is mandatory for
 * REAR" -- WTF REAR (the climb back above a BAR 2 lineage's own
 * reference high once WTF BAR SL2 has confirmed) only becomes eligible
 * from the date the corresponding DTF SAR 2 -- this RED2/BAR-SL2-anchored
 * ladder's own "SAR 2" checkpoint, seeded off that SAME BAR SL2's
 * reference low -- itself confirms, never automatically off WTF's BAR
 * SL2 alone. Since the SAR ladder only watches DTF candles strictly
 * AFTER the WTF BAR SL2 date, SAR 2 (if it ever confirms at all)
 * necessarily lands on a later date, never the same candle -- an
 * instance whose ladder never reaches "SAR 2" (stays stuck at INVALID
 * SAR ENTRY, same real-data shape as branchLabel's own DIXON.NS comment)
 * never opens WTF REAR at all. One entry per instance that ever reaches
 * "SAR 2" (its FIRST such checkpoint only -- once reached, REAR stays
 * eligible from then on for that instance's own life). */
export function sar2ConfirmedByLetter(
  wtfRows: OhlcRow[],
  dtfRows: OhlcRow[],
  wtfTraceOverride?: WtfTraceEntry[]
): Map<string, { formationDate: string; sar2Date: string }[]> {
  const result = new Map<string, { formationDate: string; sar2Date: string }[]>();
  for (const { letter, formationDate, checkpoints } of computePrimeTrendCheckpoints(wtfRows, dtfRows, wtfTraceOverride)) {
    const sar2 = checkpoints.find((c) => c.label === "SAR 2");
    if (sar2 === undefined) continue;
    const entry = { formationDate, sar2Date: sar2.date };
    const existing = result.get(letter);
    if (existing) existing.push(entry);
    else result.set(letter, [entry]);
  }
  return result;
}

/** Stage 1 (DTF TZ BUY)'s own full activation/SL ladder, per instance --
 * same shape and same reasoning as computePrimeTrendCheckpoints, just
 * returning simulateDtfAll's 4th element instead of its 3rd. Stage 1
 * never produces a `computePrimeTrend` row of its own (no "TZ BUY"
 * PrimeTrendResult["side"] exists -- it is purely an internal gate for
 * BAR/BAR ENTRY and PBAR), so a bare TZ BUY -> TZ BUY SL cycle with
 * nothing escalating underneath it was invisible everywhere until this.
 * Confirmed real-data (BSE.NS): 2017-06-05 TZ BUY -> 2017-06-06 TZ BUY
 * SL, under the 2017-05-29 TZ BUY 2 instance, never shown anywhere. */
/** Per the user's own race rule: "When a junior cycle is already trading
 * with a higher EVENT and same day or later if SENIOR CYCLE OR CYCLE
 * trades with an event lower than the junior event ... the price will
 * only ratchet higher. Senior cycle will stay dormant since their event
 * is lower." computeStage1Checkpoints runs each WTF TZ BUY 2 instance's
 * own DTF Stage 1 ladder (simulateDtfAll) completely independently, with
 * NO awareness of whether some OTHER, NEWER instance's own DTF BAR ENTRY
 * (PRIME TREND) is CURRENTLY active while THIS one's own is not --
 * confirmed real-data (ICICIBANK.NS): an instance formed 2018-11-12 kept
 * mechanically reconfirming its own Stage 1 "TZ BUY" (2021-01-13) even
 * though its OWN BAR ENTRY had died 2020-03-09 and never reactivated,
 * while a much newer instance (formed 2020-11-09) was ACTIVELY sitting
 * in BAR ENTRY (confirmed 2020-12-24) at that very moment -- the older
 * instance should have gone dormant (ratchet only, no displayed
 * escalation) the moment the newer one overtook it, same as the
 * engine's own existing `racedOutByNewerTzBuy2` already does for bare
 * WTF TZ BUY 2, just extended to the DTF BAR ENTRY tier this function's
 * own Stage 1 ladder feeds into.
 *
 * Deliberately compares CURRENT active state, not peak-ever-reached tier
 * -- a first attempt tracking monotonic peak tier missed this exact
 * case, since the older instance had ALSO reached BAR ENTRY once, years
 * earlier, before its own Prime Trend died; comparing peaks found them
 * equal. What actually matters is which one is live right now.
 *
 * Deliberately built from `rows` -- the SAME per-instance simulateDtfAll
 * call this function already makes for its own `checkpoints`, just the
 * array element that call previously discarded -- rather than the
 * higher-level `computePrimeTrend`/`barEntryActiveIntervals`: those
 * route through `prepare`'s own `postBarSl2Race`/SAR gating, which
 * itself needs Stage 1 checkpoints, so calling them FROM this function
 * recurses infinitely (confirmed: "Maximum call stack size exceeded").
 * Sourcing the same information from data this function is already
 * computing avoids that cycle entirely and adds no new cross-function
 * calls.
 *
 * This is a pure downstream filter on the returned checkpoints only; it
 * does not touch the WTF engine's own branch computation (buy.active,
 * dormant, etc.) at all, so it carries none of the cross-timeframe
 * feedback-loop risk a change inside tzEngineWtf.ts or the runWtfTrace
 * fixed point would. */
function computeRacedOutGate(
  barEntryRowsByInstance: Map<string, { entryDate: string; untilDate: string | null }[]>
): (letter: string, formationDate: string, date: string) => boolean {
  function isBarEntryActive(key: string, date: string): boolean {
    return (barEntryRowsByInstance.get(key) ?? []).some(
      (iv) => date >= iv.entryDate && (iv.untilDate === null || date < iv.untilDate)
    );
  }
  const keys = Array.from(barEntryRowsByInstance.keys());
  return (letter: string, formationDate: string, date: string): boolean => {
    const ownKey = `${letter}@${formationDate}`;
    if (isBarEntryActive(ownKey, date)) return false; // this instance itself is currently at BAR ENTRY -- not raced out
    return keys.some((otherKey) => {
      if (otherKey === ownKey) return false;
      const otherFormationDate = otherKey.slice(otherKey.lastIndexOf("@") + 1);
      return otherFormationDate > formationDate && isBarEntryActive(otherKey, date);
    });
  };
}

export function computeStage1Checkpoints(wtfRows: OhlcRow[], dtfRows: OhlcRow[], wtfTraceOverride?: WtfTraceEntry[]): { letter: string; formationDate: string; checkpoints: PostBarSl2Checkpoint[] }[] {
  const { dtfDays, wtfTrace, wtfDates, instances } = prepare(wtfRows, dtfRows, wtfTraceOverride);

  const results: { letter: string; formationDate: string; checkpoints: PostBarSl2Checkpoint[] }[] = [];
  const instanceRows: { letter: string; formationDate: string; rows: PrimeTrendResult[] }[] = [];
  for (const inst of instances) {
    const [rows, , , checkpoints] = simulateDtfAll(dtfDays, wtfTrace, wtfDates, inst);
    if (checkpoints.length > 0) results.push({ letter: inst.letter, formationDate: inst.formationDate, checkpoints });
    instanceRows.push({ letter: inst.letter, formationDate: inst.formationDate, rows });
  }

  const barEntryRowsByInstance = buildBarEntryIntervalsByInstance(wtfRows, dtfRows, wtfTrace, instanceRows);
  const racedOutAt = computeRacedOutGate(barEntryRowsByInstance);
  for (const r of results) {
    r.checkpoints = r.checkpoints.filter((c) => !racedOutAt(r.letter, r.formationDate, c.date));
  }
  return results;
}

/** DTF BAR (Stage 2's own BAR, before BAR ENTRY) formations and bare
 * DTF BAR SLs, per WTF instance -- per the user's own level order, DTF
 * BAR is an escalation (above DTF TZ BUY, below DTF BAR ENTRY): it closes
 * the door to a new junior and ends a lower junior; its own bare SL
 * reopens the door. Same raced-out filter as computeStage1Checkpoints. */
export function computeDtfBarEvents(wtfRows: OhlcRow[], dtfRows: OhlcRow[], wtfTraceOverride?: WtfTraceEntry[]): { letter: string; formationDate: string; events: { date: string; open: boolean }[] }[] {
  const { dtfDays, wtfTrace, wtfDates, instances } = prepare(wtfRows, dtfRows, wtfTraceOverride);
  const results: { letter: string; formationDate: string; events: { date: string; open: boolean }[] }[] = [];
  const instanceRows: { letter: string; formationDate: string; rows: PrimeTrendResult[] }[] = [];
  for (const inst of instances) {
    const log: { date: string; open: boolean }[] = [];
    const [rows] = simulateDtfAll(dtfDays, wtfTrace, wtfDates, inst, undefined, log);
    if (log.length > 0) results.push({ letter: inst.letter, formationDate: inst.formationDate, events: log });
    instanceRows.push({ letter: inst.letter, formationDate: inst.formationDate, rows });
  }
  const barEntryRowsByInstance = buildBarEntryIntervalsByInstance(wtfRows, dtfRows, wtfTrace, instanceRows);
  const racedOutAt = computeRacedOutGate(barEntryRowsByInstance);
  for (const r of results) r.events = r.events.filter((e) => !racedOutAt(r.letter, r.formationDate, e.date));
  return results.filter((r) => r.events.length > 0);
}

/** Per the user's own rule: "if TZ BUY is not active no BAR THEORY can
 * occur, including SAR and other events related to it" -- BAR THEORY
 * (TAR/TAR ENTRY, the nested BAR/BAR ENTRY cascade) AND the RED2/BAR-SL2
 * anchored SAR mechanism (SAR/INVALID SAR/INVALID SAR ENTRY/SAR 2) both
 * require DTF TZ BUY (Stage 1) to be currently active for their own
 * governing letter -- not just "ever confirmed," continuously. Derived
 * straight from computeStage1Checkpoints' own per-letter "TZ BUY"/"TZ
 * BUY SL" ladder, pairing each activation with its next SL (open-ended
 * if none follows). `untilDate` is EXCLUSIVE -- the SL day itself is
 * already inactive, same convention as barTheoryActiveWindows. */
export function stage1ActiveIntervals(wtfRows: OhlcRow[], dtfRows: OhlcRow[], wtfTraceOverride?: WtfTraceEntry[]): Map<string, { sinceDate: string; untilDate: string | null }[]> {
  // `computeStage1Checkpoints` returns ONE entry per WTF instance, and a
  // letter can carry SEVERAL over its life (every "TZ BUY 2" generation,
  // plus any REAR/REAR RE-ENTER 2 instance) -- `result.set(letter, ...)`
  // below must ACCUMULATE across all of them, never overwrite, or every
  // earlier instance's own active interval for that letter silently
  // vanishes the moment a later one is processed. Confirmed real-data
  // bug (DIXON.NS, letter A): the real 2019-09-23 TZ BUY 2 instance's own
  // Stage 1 interval (active continuously from 2019-11-14 onward, never
  // SL'd again) was being replaced outright by a much later, unrelated
  // REAR 2 instance's own narrow 2025-09-18..2025-09-22 window -- the
  // very next entry for the SAME letter in the array -- leaving
  // `stage1ActiveAtFor("A")` wrongly reporting INACTIVE for the whole of
  // 2022, which froze postBarSl2Race's own RED2-anchored SAR simulation
  // into producing nothing at all for RED2(A) 2022-12-05, even though it
  // demonstrably confirms a real SAR 2 on 2022-12-22 once Stage 1 is
  // correctly seen as active.
  const perLetter = computeStage1Checkpoints(wtfRows, dtfRows, wtfTraceOverride);
  const result = new Map<string, { sinceDate: string; untilDate: string | null }[]>();
  for (const { letter, checkpoints } of perLetter) {
    const intervals: { sinceDate: string; untilDate: string | null }[] = [];
    let since: string | null = null;
    for (const c of checkpoints) {
      if (c.label === "TZ BUY") since = c.date;
      else if (c.label === "TZ BUY SL" && since !== null) {
        intervals.push({ sinceDate: since, untilDate: c.date });
        since = null;
      }
    }
    if (since !== null) intervals.push({ sinceDate: since, untilDate: null });
    if (intervals.length > 0) {
      const existing = result.get(letter);
      if (existing) existing.push(...intervals);
      else result.set(letter, intervals);
    }
  }
  return result;
}

// Intersects two per-letter interval lists (both already sorted by
// sinceDate within each letter is NOT assumed -- this just pairwise
// intersects every combination, which is correct regardless of order
// for the small interval counts these ever hold). `null` untilDate
// means open-ended.
function intersectIntervalMaps(
  a: Map<string, { sinceDate: string; untilDate: string | null }[]>,
  b: Map<string, { sinceDate: string; untilDate: string | null }[]>
): Map<string, { sinceDate: string; untilDate: string | null }[]> {
  const result = new Map<string, { sinceDate: string; untilDate: string | null }[]>();
  for (const [letter, aIntervals] of a) {
    const bIntervals = b.get(letter) ?? [];
    const intervals: { sinceDate: string; untilDate: string | null }[] = [];
    for (const ia of aIntervals) {
      for (const ib of bIntervals) {
        const since = ia.sinceDate > ib.sinceDate ? ia.sinceDate : ib.sinceDate;
        const until =
          ia.untilDate === null ? ib.untilDate : ib.untilDate === null ? ia.untilDate : ia.untilDate < ib.untilDate ? ia.untilDate : ib.untilDate;
        if (until === null || since < until) intervals.push({ sinceDate: since, untilDate: until });
      }
    }
    if (intervals.length > 0) result.set(letter, intervals);
  }
  return result;
}

/** Per the user's own rule: BAR THEORY -- TAR/TAR ENTRY/BAR/BAR ENTRY and
 * the RED2/BAR-SL2-anchored SAR mechanism (SAR/INVALID SAR/INVALID SAR
 * ENTRY/SAR 2) alike -- can only occur while DTF BAR ENTRY (PRIME TREND)
 * is itself ACTIVE, not merely DTF TZ BUY (Stage 1) -- AND Stage 1 must
 * ALSO itself still be active ("active TZ BUY is mandatory" applies here
 * too, not just to PRIME TREND's own ladder -- already documented on
 * stage1ActiveIntervals above, but never actually intersected in until
 * now). The result is the OVERLAP of two separately-tracked interval
 * sets:
 *  - the window from a BAR ENTRY/REAR ENTRY/REAR RE-ENTER cycle's own
 *    entryDate up to its own real close -- open-ended while still open;
 *    while the exit was a SAR, this side stays open PAST that exit too
 *    (re-entry after SAR is only through BAR THEORY -- "SAR after PRIME
 *    TREND DOES NOT FORGET BAR ENTRY. PERIOD," the user's own words),
 *    closing only once the frozen BAR ENTRY reference's own later,
 *    independent decisive breach fires (the "BAR ENTRY SL" checkpoint --
 *    see barEntryFrozenRefLow's own comment in simulateDtfAll) -- NOT at
 *    the SAR exit itself, and NOT at SAR 2 (an earlier, wrong attempt at
 *    this same fix tried SAR 2 and broke nothing existing by coincidence,
 *    then was corrected by this one);
 *  - stage1ActiveIntervals (Stage 1 continuously alive).
 * Confirmed real-data (ICICIBANK.NS, letter D): BAR ENTRY exits via SAR
 * 2010-12-09 (this side alone stays open through INVALID SAR ENTRY's own
 * life); daily TZ BUY itself SL's 2011-02-07 (the OTHER side closes
 * there) -- the overlap already closes then regardless of where the
 * frozen reference's own breach falls, so the BAR (2011-02-14) / BAR 2 +
 * TAR (2011-03-28) that follow do NOT get BAR THEORY treatment either
 * way; letter C's own already-confirmed TAR (2006-07-31) / TAR ENTRY
 * (2006-08-08) is unaffected because Stage 1 there never SL's again
 * after 2003-09-26, so that side never restricts anything there. */
export function barEntryActiveIntervals(wtfRows: OhlcRow[], dtfRows: OhlcRow[], wtfTraceOverride?: WtfTraceEntry[]): Map<string, { sinceDate: string; untilDate: string | null }[]> {
  const results = computePrimeTrend(wtfRows, dtfRows, undefined, wtfTraceOverride);
  const termTrace = prepare(wtfRows, dtfRows, wtfTraceOverride).wtfTrace;

  // The post-SAR watch's own active/inactive cycle, per letter -- "BAR
  // ENTRY SL"/"BAR SL" end an active cycle, "BAR ENTRY" (a reactivation)
  // starts the next one. "BAR" (a bare tier-1 reform, not yet escalated)
  // does neither -- it is not BAR ENTRY itself. See postSarWatch's own
  // comment in simulateDtfAll.
  const postSarEventsByLetter = new Map<string, { date: string; active: boolean }[]>();
  for (const { letter, checkpoints } of computePrimeTrendCheckpoints(wtfRows, dtfRows, wtfTraceOverride)) {
    const events: { date: string; active: boolean }[] = [];
    for (const c of checkpoints) {
      if (c.label === "BAR ENTRY SL" || c.label === "BAR SL") events.push({ date: c.date, active: false });
      else if (c.label === "BAR ENTRY") events.push({ date: c.date, active: true });
    }
    if (events.length === 0) continue;
    const existing = postSarEventsByLetter.get(letter);
    if (existing) existing.push(...events);
    else postSarEventsByLetter.set(letter, events);
  }
  for (const events of postSarEventsByLetter.values()) events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const result = new Map<string, { sinceDate: string; untilDate: string | null }[]>();
  const haltsByLetter = haltDatesByLetter(dtfRows, termTrace);
  const addInterval = (letter: string, interval: { sinceDate: string; untilDate: string | null }) => {
    interval = { ...interval, untilDate: capAtHalt(haltsByLetter.get(letter), interval.sinceDate, interval.untilDate) };
    const existing = result.get(letter);
    if (existing) existing.push(interval);
    else result.set(letter, [interval]);
  };

  for (const r of results) {
    if (r.side !== "BAR ENTRY" && r.side !== "REAR ENTRY" && r.side !== "REAR RE-ENTER") continue;
    if (r.exitType === "still open") {
      addInterval(r.letter, { sinceDate: r.entryDate, untilDate: null });
      continue;
    }
    if (r.exitType !== "DTF SAR") {
      addInterval(r.letter, { sinceDate: r.entryDate, untilDate: r.exitDate });
      continue;
    }
    // DTF SAR -- the post-SAR watch takes over from here, continuing
    // this same anchor's own active/inactive cycle for as long as it
    // keeps happening (not just a single, one-shot SL).
    // ...but never past this letter's own TZ GREEN SL: per the user's own
    // rule (2026-12-07), "Once TZ GREEN SL triggers everything later is
    // gone" -- a later cycle reusing the same letter must not inherit this
    // cycle's PRIME TREND. Confirmed real-data (WOCKPHARMA, letter A): BAR
    // ENTRY 25/11/2003 exits at SAR 27/10/2005; TZ GREEN SL(A) 27/10/2008
    // ends that cycle; the new A cycle (TZ GREEN 01/12/2008) had no PRIME
    // TREND after its own BAR ENTRY SL of 26/10/2009.
    const greenSl = new RegExp(`^TZ GREEN SL\\((?:[A-Z]+/)*${r.letter}(?:/[A-Z]+)*\\)$`);
    const termEntry = termTrace.find((t) => t.day.date > r.exitDate && t.events.some((e) => greenSl.test(e)));
    const termDate = termEntry ? termEntry.day.date : null;
    const events = (postSarEventsByLetter.get(r.letter) ?? []).filter((e) => termDate === null || e.date < termDate);
    let cycleStart = r.entryDate;
    let searchFrom = r.exitDate;
    for (;;) {
      const inactiveEvt = events.find((e) => !e.active && e.date > searchFrom);
      if (!inactiveEvt) {
        addInterval(r.letter, { sinceDate: cycleStart, untilDate: termDate });
        break;
      }
      addInterval(r.letter, { sinceDate: cycleStart, untilDate: inactiveEvt.date });
      const activeEvt = events.find((e) => e.active && e.date > inactiveEvt.date);
      if (!activeEvt) break;
      cycleStart = activeEvt.date;
      searchFrom = activeEvt.date;
    }
  }
  return intersectIntervalMaps(result, stage1ActiveIntervals(wtfRows, dtfRows, wtfTraceOverride));
}

/** Same inputs as computePrimeTrend, but answers a different question:
 * "is this stock sitting in a PRIME TREND zone RIGHT NOW" (for a live
 * screener), not "what trades has it produced historically".
 *
 * Returns one PrimeTrendLiveStatus per anchor instance (across all three
 * families) that is STILL OPEN as of the last available WTF candle (i.e.
 * hasn't failed at its own SL / BAR SL2 within the supplied data) --
 * there is normally at most one such instance per family for a given
 * stock, but every currently-open one is returned rather than assuming
 * exactly one. Unlike computePrimeTrend, a Stage-1-only window (never
 * escalated to Stage 2) is NOT excluded here -- a live screener needs to
 * show "this stock just cleared its WTF anchor" just as much as "this
 * stock has a confirmed entry", since both are actionable right now. An
 * instance with neither stage currently active (already failed on the
 * DTF side but the WTF anchor itself hasn't failed yet) is omitted.
 *
 * `misclassifiedLetters` (from computeTarTbar -- not imported here to
 * avoid a circular dependency, so the caller must pass it through) is
 * an OPTIONAL exclusion list: a letter the raw WTF engine spawned as a
 * new top-level sibling but that's actually noise (the SAME continuing
 * earlier lineage, misclassified -- see tarTbar.ts's own comment) has no
 * business being reported live. Confirmed real-data bug (DIXON.NS):
 * without this, a stale TZ BUY 2(B) spawned 2023-05-29 -- noise, per the
 * already-confirmed "B has never got activated" finding -- was wrongly
 * reported as the live instance, crowding out whatever the GENUINE
 * current lineage (TZ BUY 2(C), 2026-07-06) is actually doing. */
export function computePrimeTrendLive(
  wtfRows: OhlcRow[],
  dtfRows: OhlcRow[],
  misclassifiedLetters: { letter: string; sinceDate: string; untilDate: string | null }[] = []
): PrimeTrendLiveStatus[] {
  const { dtfDays, wtfTrace, wtfDates, instances } = prepare(wtfRows, dtfRows);

  const liveStatuses: PrimeTrendLiveStatus[] = [];
  for (const inst of instances) {
    if (inst.endEvent !== null) continue; // this instance already failed on the WTF side -- not "right now"
    if (
      misclassifiedLetters.some(
        (m) => m.letter === inst.letter && inst.formationDate >= m.sinceDate && (m.untilDate === null || inst.formationDate <= m.untilDate)
      )
    ) continue;
    const [, live] = simulateDtfAll(dtfDays, wtfTrace, wtfDates, inst);
    if (live !== null && (live.stage1Active || live.stage2Active || live.pbarTier1Active || live.pbarActive)) {
      liveStatuses.push(live);
    }
  }
  return liveStatuses;
}

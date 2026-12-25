// TAR / TAR ENTRY / BAR1-BAR2 -- the WTF BAR cross-timeframe follow-up
// theory (part of PRIME TREND's "BAR theory" track). NOT the same as
// the TAR/TBAR spec in WTF_RULEBOOK.md -- this is a from-scratch
// derivation, developed and corrected across real-data verification
// against PAYTM.NS (session of 2026-10-22/23). "TBAR" is retired from
// this file's own vocabulary -- it is TAR ENTRY throughout. There is NO
// DTF REAR escalation in this theory at all: a TAR instance that fully
// fails (having reached TAR ENTRY at some point in its life) is simply
// done for the rest of its WTF BAR's own window, regardless of what
// gate it formed under -- only a fresh WTF BAR reopens TAR.
//
// Anchors on the base WTF engine's own top-level "BAR(label)" milestone
// (lib/tzEngineWtf.ts's own RED1->RED2->BAR1 cascade, run on WEEKLY
// candles) -- reuses lib/primeTrend.ts's own `runWtfTrace`.
//
// WINDOW: a WTF BAR's own governing window runs from its formation
// until EITHER (a) that specific top-level BAR gets its own explicit
// "BAR SL(label)" (not "BAR 2 SL(", not "BAR SL2(", not "BAR SL LL(" --
// those are the WTF engine's own NESTED BAR2 tier events, which do NOT
// end this window), or (b) a fresh "BAR(" formation line appears --
// whichever comes first.
//
// DTF starts watching from the day after the WTF BAR's own formation
// date.
//
// THE CONTINUOUS RED1->RED2 TRACKER: one tracked pullback per window.
// The moment RED1 ever forms, DTF TAR-seeking (the RED-gated path --
// see TAR below) unlocks permanently for the rest of the window (RED2
// is NOT required to unlock it) -- but the SAME red object keeps being
// evaluated in parallel with whatever TAR/TAR ENTRY/BAR1-BAR2 is doing,
// independently watching for RED2. The moment it EVER confirms RED2
// (before TAR forms, while TAR ENTRY is active, during BAR1-BAR2, any
// time), `doorOpen` becomes permanently true for the rest of the
// window -- it never closes again. A RED1-RED2 completing at any point
// relative to a later TAR SL (before, during, or after it) is enough;
// a second one is never required once the first has confirmed.
//
// TAR: two ways to form --
//   Path 1: a straight breakout above the WTF BAR's own reference high
//     (`formationHigh`, the WTF candle's own High at the BAR's
//     formation), no RED needed at all. Spent once per window.
//   RED-gated: once `everSawRed1` is true, a plain day-over-day
//     breakout forms TAR. Its own gate (RED1 vs RED1-RED2) is read
//     fresh at THIS formation moment from `doorOpen` -- not a
//     permanent, window-wide value; every fresh TAR instance (however
//     it came to form) gets its own fresh gate reading.
//
// TAR, once formed, is ONE CONTINUOUS structure for the rest of this WTF
// BAR's life: its own reference high/low keep tracking continuously
// (quiet HH/LL ratchet) for as long as TAR survives, completely
// independent of whatever TAR ENTRY does on top of it -- escalating,
// SL'ing, reactivating, repeatedly, any number of times. Confirmed,
// real-data bug found during PAYTM.NS verification: TAR's own reference
// must NOT be reseeded each time TAR ENTRY reactivates -- it is the
// SAME continuous reference from TAR's original formation until TAR
// itself genuinely dies (see "a REAL TAR SL" below).
//
// TAR ENTRY: escalates from TAR by clearing TAR's own reference high
// (checked against YESTERDAY's own reference, not today's
// already-climbed one -- same look-ahead-ordering fix every other
// breakout check in this codebase uses, via a pre-candle snapshot --
// confirmed, real-data bug: without it, TAR ENTRY could never form at
// all, since the unconditional continuous tracker always climbs the
// reference to include today's own High before the escalation check
// could use yesterday's). Its own reference high/low are reseeded
// fresh at this escalation (not inherited from TAR). TAR ENTRY's own
// (alone) SL -- TAR itself survives -- reactivates DIRECTLY back into
// TAR ENTRY, one step, same candle, PURE PRICE: clear the frozen TAR
// ENTRY reference high and close above it. Confirmed: "It just needs
// to go above the previous TAR ENTRY reference high and close above
// the same" -- no RED gate involved in this reactivation at all.
//
// A REAL "TAR SL" only fires when TAR's own CONTINUOUSLY-tracked
// reference low (never TAR ENTRY's own, separate, tighter one) is
// decisively breached -- independent of whether TAR ENTRY is currently
// open, closed, or mid-reactivation at that exact moment. Its
// consequence:
//   - TAR ENTRY was NEVER reached in this TAR's life -> a genuine
//     reform remains possible, directly above the frozen reference
//     high, one step (rule A: "TAR - TAR SL - TAR: ABOVE THE REFERENCE
//     HIGH OF THE EARLIER"). This new TAR instance reads its own gate
//     fresh, same as any formation.
//   - TAR ENTRY WAS reached at some point in this TAR's life -- whether
//     currently open (a genuinely same-candle combined failure) or
//     already closed earlier with TAR dying later while seeking
//     reactivation (confirmed to count exactly the same: "1ST TAR ENTRY
//     SL FOLLOWED BY TAR SL") -- TERMINAL for TAR: no reform at all, for
//     the rest of THIS WTF BAR's own window, WHATEVER gate this TAR
//     formed under (RED1-RED2 included -- there is no REAR escalation
//     in this theory). Only a fresh WTF BAR (a wholly separate
//     `simulateWindow` call) reopens TAR.
//
// BAR1-BAR2: a SEPARATE, INDEPENDENT entry route -- NOT nested inside an
// open TAR ENTRY position; it can occur even when TAR never escalated
// to TAR ENTRY at all. Gated on: a REAL TAR SL has ever happened (see
// above) AND a RED1->RED2 has completed at any point (see the
// continuous tracker above). Once unlocked, runs on its own, parallel
// track for the rest of this WTF BAR's window, completely unaffected by
// whatever TAR/TAR ENTRY itself does afterward -- further reforms,
// further SLs, going DONE -- none of it resets or pauses this route.
// Forms via the plain breakout (BAR1), escalates to BAR2 by clearing
// its own reference, BAR1's own pre-escalation SL reforms unrestricted
// (unlimited generations), BAR2's own (harder) SL reports as "PRIME
// TREND SL" and reforms at BAR1 again, unrestricted, forever.
//
// VERIFIED, in full, against real PAYTM.NS data (session of
// 2026-10-22/23): Path 1 formation, TAR's continuous reference surviving
// multiple TAR ENTRY SL/reactivation cycles untouched, TAR ENTRY's
// direct one-step reactivation, a real TAR SL firing against that
// continuous reference and correctly triggering DONE (this instance's
// own gate was Path-1/"NONE"), and the independent BAR1->BAR2 route
// unlocking off that same TAR SL plus an already-completed RED1->RED2,
// running its own full form/SL/reform/escalate cycle through BAR2. NOT
// yet exercised by real data: rule A's reform path (TAR dying without
// ever having reached TAR ENTRY) -- implemented per the rule as stated,
// did not fire in the PAYTM window verified (TAR ENTRY was reached
// there).

import { THRESH, EPS, branchLabel, type Day, type HiddenEventLogEntry } from "./tzEngineWtf";
import { runWtfTrace, postBarSl2Race, reinterpretPostBarSl2Spawn, computePrimeTrend, computeStage1Checkpoints, barEntryActiveIntervals, containingWeekStart, stage1TzBuyEndDate, juniorEndedBySenior, computeDtfBarEvents, computePrimeTrendCheckpoints, ReentryGate, gapDownExit, gapUpEntry, gapUpHeld, gapHeld, entrySlExit, type OhlcRow, type WtfInstance, type PostBarSl2Checkpoint, type WtfTraceEntry } from "./primeTrend";

function bar1Shape(prev: Day, cur: Day): boolean {
  return cur.l >= prev.l && cur.h > prev.h && cur.h - prev.h >= THRESH - EPS && cur.c >= prev.h;
}
function breaksRef(prev: Day, cur: Day, ref: number): boolean {
  return cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref;
}
function isSl(cur: Day, refLow: number): boolean {
  return cur.l <= refLow && refLow - cur.l >= THRESH - EPS && cur.c <= refLow + EPS;
}
function isRed1Shape(prev: Day, cur: Day): boolean {
  return cur.h <= prev.h && cur.l < prev.l && prev.l - cur.l >= THRESH - EPS && cur.c <= prev.l;
}

class RedGate {
  constructor(public refHigh: number, public refLow: number) {}
}
function stepRed(red: RedGate, prev: Day, cur: Day): "confirmed" | "invalid" | "continuing" {
  if (cur.h > red.refHigh && cur.h - red.refHigh >= THRESH - EPS && cur.c >= red.refHigh) return "invalid";
  if (cur.h > red.refHigh) red.refHigh = cur.h;
  if (cur.l < red.refLow) {
    const red2Holds = cur.h <= prev.h && red.refLow - cur.l >= THRESH - EPS && cur.c <= red.refLow + EPS;
    if (red2Holds) return "confirmed";
    red.refLow = cur.l;
  }
  return "continuing";
}

export interface TarTbarWindow {
  wtfLabel: string;
  formationDate: string;
  endDate: string | null;
  endReason: "BAR SL" | "new BAR" | "SAR 2 confirmed" | null;
  // The WTF BAR's own reference high AT FORMATION (that week's own
  // known High) -- the seed for TAR's own "Path 1" trigger (a straight
  // breakout above it, no RED required). Only a seed: the caller climbs
  // it quietly on each later DAY's own High directly (same look-ahead
  // trap preS1Ref/wtfBarRefHigh elsewhere in this codebase avoid).
  formationHigh: number;
  // Only ever set for a REINTERPRETED window (see
  // findReinterpretedWindows) -- a real window's own "BAR 2(" already
  // appears as visible WTF text, nothing to derive. A reinterpreted
  // window's own WTF-level BAR2 escalation is hidden under whatever
  // tier the misclassified letter's raw ladder happened to be at that
  // week, so it's derived here directly from the WEEKLY candles, using
  // the identical breakout rule tzEngineWtf.ts's own evalBar2 uses
  // (confirmed real-data, DIXON.NS: A.5's own BAR2 confirms 2022-07-11,
  // A.6's own confirms 2023-05-22 -- both exact). Null if the window
  // ended (or data ran out) before ever confirming.
  bar2Date: string | null;
  // Only ever set for a REINTERPRETED window whose raw-trace spawn has
  // no explicit "TZ GREEN SL("/new formation text of its own (see
  // simulateBarLadderContinuation) -- this window's own BAR1/BAR 2
  // ladder, directly simulated off the weekly candles once the raw
  // engine's REAR takeover is known to be invalid (invalidRearWindows)
  // and so cannot be read off visible trace text either. Extra WTF-side
  // events (RED1/RED2/BAR 2 SL/BAR SL/BAR SL2) this window produces
  // beyond its own formation/BAR 2, in order.
  continuationEvents?: { date: string; label: string }[];
  // The DTF-side SAR cycle(s) this continuation's own RED2 and/or fresh
  // BAR SL2 each arm, tagged by which one anchors them.
  continuationSar?: { anchor: "RED2" | "BAR SL2"; checkpoints: PostBarSl2Checkpoint[] }[];
  // The SAR 2 confirmed by this window's own FRESH BAR SL2 specifically
  // (not any RED2-anchored one) -- see simulateBarLadderContinuation's
  // own barSl2FreezeDate. This is the date that actually resolves the
  // governing lineage's own provisional status (misclassifiedLetters'
  // chain-resolution fix reads this), distinct from `endDate`, which can
  // freeze earlier at a RED2-anchored SAR 2 for BAR-THEORY-tracking
  // purposes only.
  chainResolutionDate?: string | null;
}

export interface TarTbarResult {
  wtfLabel: string;
  wtfFormationDate: string;
  // "BAR ENTRY" rows are the independent BAR1->BAR ENTRY route's own row
  // (confirmed: gets its own visible row, named the same as PRIME
  // TREND's own "BAR ENTRY" -- same underlying escalation shape, just
  // BAR theory's own independent nested instance of it) -- they OVERLAP
  // whatever the enclosing TAR ENTRY row is doing rather than replacing
  // it, since this route runs fully independently (see the module
  // comment above) and its own harder SL ("BAR ENTRY SL") reforms
  // unrestricted, per the confirmed BAR1-BAR2 rules.
  side: "TAR ENTRY" | "BAR ENTRY";
  entryDate: string;
  entryPrice: number;
  exitType: string;
  exitDate: string;
  exitPrice: number | null;
  highestHigh: number | null;
  highestHighDate: string | null;
  // True when this side was NOT the active/displayed route for this
  // window at this moment -- see computeBarTheoryDisplaySides' own
  // comment. Computation is identical regardless; a caller building the
  // display ledger skips any row with this set.
  displaySuppressed?: boolean;
}

export interface TarTbarLiveStatus {
  wtfLabel: string;
  wtfFormationDate: string;
  side: "TAR" | "TAR ENTRY" | "BAR ENTRY";
  since: string;
  activationPrice: number;
  // TAR: TAR's own continuously-tracked reference low. TAR ENTRY: its
  // own (tighter) reference low.
  stopLoss: number;
  highestHigh: number | null;
  highestHighDate: string | null;
  displaySuppressed?: boolean;
}

type Mode =
  | "SEEK_TAR" // no TAR alive yet (or never has been)
  | "TAR_ONLY" // TAR is alive and continuously tracked (see tarAlive below); TAR ENTRY not currently open
  | "TAR_ENTRY_ACTIVE" // TAR ENTRY open; TAR's own ref keeps tracking in parallel, unconditionally, below
  | "SEEK_TAR_ENTRY_REACTIVATION" // TAR ENTRY alone SL'd (TAR survived) -- pure price reactivation, no RED gate at all, directly into TAR_ENTRY_ACTIVE
  | "SEEK_TAR_REACTIVATION" // TAR itself died having NEVER reached TAR ENTRY -- reforms directly above the frozen reference high, one step
  | "DONE"; // TAR died for real (having reached TAR ENTRY at some point in its life) -- no reform, for the rest of THIS WTF BAR's own window, whatever gate it formed under (there is no REAR escalation in this theory). Only a fresh WTF BAR reopens TAR. The independent BAR1->BAR2 route (gated on tarSlEverHappened/doorOpen, processed unconditionally every candle) keeps running regardless.

class LevelState {
  mode: Mode;
  doorOpen = false;
  red: RedGate | null = null;
  // Whether the current RED1 was shown (its INVALID RED1 is shown with it).
  redShown = false;
  everSawRed1 = false; // persists even after `red` resolves (confirmed/invalid) -- unlocks TAR-seeking permanently
  // Permanent, one-way flag -- set the moment a GENUINELY NEW RED1->RED2
  // confirms (the second or later one for this window, per `firstEver`
  // below), not the first one that originally licensed TAR/the nested
  // route. Per the user's own rule: once this fires, it permanently
  // blocks ALL further formation, escalation, AND reactivation for both
  // TAR/TAR ENTRY and the nested BAR1->BAR2 route for the rest of this
  // WTF BAR's own window -- an already-OPEN TAR ENTRY or nested BAR
  // ENTRY (BAR2) position is untouched (SAR is still its only exit),
  // but anything not yet escalated/reactivated is cut off outright: a
  // bare, un-escalated TAR or BAR1 is TERMINATED (not merely frozen),
  // and a clean entry-tier SL waiting to reactivate never gets to.
  // "In nutshell: a NEW RED2 cycle, if completed, voids any PENDING BAR
  // THEORY entry/exit of the earlier cycle."
  redVoided = false;
  // Re-entry rules (ENTRY SL 2, ratchet high, 3% rule) for TAR ENTRY and
  // the nested BAR ENTRY -- see ReentryGate in primeTrend.ts.
  tarGate = new ReentryGate();
  nestedGate = new ReentryGate();
  // Last date on which TAR may NOT yet form (the governing RED2's SAR 2
  // date, when that SAR 2 came after this WTF BAR) -- see the window
  // loop's entriesFrom. null = no such wait.
  entriesFrom: string | null = null;
  // This TAR instance's own formation gate -- set ONCE, when TAR truly
  // forms (Path 1, bare RED1, or RED1-RED2), and NEVER reassigned again
  // for the entire continuous life of this SAME TAR instance (TAR ENTRY
  // escalating/SL'ing/reactivating on top of it does not touch this --
  // confirmed, real-data bug (PAYTM.NS): reassigning this at every TAR
  // ENTRY reactivation wrongly treated each reactivation as a fresh TAR
  // "reform", which is not what happens -- TAR itself was never
  // touched). Decides what a later REAL TAR SL (see tarAlive below)
  // does: done for this WTF BAR's own window (no reform at all), for
  // ANY gate type -- confirmed: "TAR can now ONLY occur after WTF gets
  // a new BAR", stated without a gate-type qualifier, and there is no
  // REAR escalation in this theory at all. Only re-read fresh when TAR
  // genuinely reforms after dying WITHOUT ever having reached TAR ENTRY
  // (rule A) -- that is a genuinely new TAR instance. Null only before
  // any TAR has ever formed yet.
  thisBarGate: "RED1" | "RED1-RED2" | "NONE" | null = null;
  topRef: number;

  // Path 1: a straight breakout above the WTF BAR's own reference high,
  // no RED needed at all -- level 0 only (confirmed: PAYTM.NS 15/04/26
  // TAR forms this way, clearing the WTF BAR's own formationHigh
  // 1133.60 directly, two days after the BAR's own 06/04/26 formation,
  // with no RED1 anywhere in sight yet). Spent once per window, same
  // "never re-clears the WTF BAR high again" rule as PBAR's own Path 1
  // in lib/primeTrend.ts. Climbs quietly on each later day's own High,
  // same look-ahead-avoidance shape as every other seeded reference in
  // this codebase.
  path1RefHigh: number;
  pathOneUsed = false;

  // Whether TAR itself currently exists as a live, continuously-tracked
  // structure -- true from its formation moment until a REAL, decisive
  // breach of its own (continuously-ratcheting) reference low, however
  // long that takes and whatever TAR ENTRY does on top of it in the
  // meantime. Confirmed, real-data bug (PAYTM.NS): TAR's own reference
  // low, set 27/04/26 at 1051.10, must survive untouched through every
  // TAR ENTRY SL/reactivation cycle in between -- it is NOT reseeded
  // each time TAR ENTRY reactivates. The real "TAR SL" only fires when
  // THIS continuously-tracked low is decisively breached (08/06/26 in
  // that case) -- never confused with any of TAR ENTRY's own, separate,
  // tighter SLs.
  tarAlive = false;
  // Whether TAR ENTRY has been reached at ANY point during THIS SAME
  // continuous TAR instance's life (set true the first time it escalates,
  // never reset while tarAlive -- only reset when TAR genuinely reforms
  // fresh under SEEK_TAR_REACTIVATION). Decides what a REAL TAR SL means:
  // true -> this is the terminal "TAR ENTRY SL + TAR SL" case (same
  // candle or sequential, confirmed either counts) -> DONE, whatever
  // gate (thisBarGate) this TAR formed under. False -> TAR ENTRY was
  // never reached at all -> a genuine reform remains possible (rule A).
  everReachedTarEntry = false;
  // TAR ENTRY's own frozen reference high at the moment of its own
  // (alone) SL -- the reactivation target for SEEK_TAR_ENTRY_REACTIVATION.
  frozenTarEntryRefHigh = 0;

  // Set the moment a REAL TAR SL fires (see tarAlive above) -- bare
  // (TAR ENTRY never reached) or the terminal TAR-ENTRY-reached case
  // alike. Together with `doorOpen` (a RED1->RED2 completing at any
  // point, before, during, or after that SL -- confirmed: no second one
  // is needed if one already happened), this is the gate for the
  // independent BAR1->BAR2 entry route below -- confirmed: "TAR SL and
  // RED1-RED2 are required for the BAR1-BAR2" -- NOT nested inside an
  // already-open TAR ENTRY position; BAR1 can occur even when TAR never
  // escalated to TAR ENTRY at all.
  tarSlEverHappened = false;

  tarRefHigh = 0;
  tarRefLow = 0;
  tarActivationPrice: number | null = null; // fixed snapshot at TAR's own formation (matches Stage1's s1ActivationPrice)
  tbarRefHigh = 0;
  tbarRefLow = 0;

  rowEntryDate: string | null = null;
  rowEntryPrice: number | null = null;
  rowHH = 0;
  rowHHDate: string | null = null;

  // The independent BAR1->BAR2 entry route (see tarSlEverHappened above)
  // -- runs in parallel with whatever TAR/TBAR itself is doing
  // afterward, once unlocked; never reset by TAR/TBAR's own later
  // reforms or closures. "DONE" is permanent for the rest of this
  // window (combined BAR1+BAR2 failure, or BAR1 terminated outright by
  // redVoided while never escalated) -- same shape as TAR's own DONE.
  // "SEEK_NESTED_ENTRY_REACTIVATION" is a clean BAR2 (BAR ENTRY) SL,
  // BAR1 surviving -- mirrors SEEK_TAR_ENTRY_REACTIVATION exactly.
  nestedMode: "NONE" | "SEEK_BAR1" | "BAR1_ACTIVE" | "BAR2_ACTIVE" | "SEEK_NESTED_ENTRY_REACTIVATION" | "DONE" = "NONE";
  // BAR1's own reference -- tracked continuously, in parallel with
  // BAR2's own, for as long as BAR1 is alive (even while BAR2 is
  // active) -- same shape as primeTrend.ts's BarLevelState tracking
  // barRefHigh/barRefLow alongside barEntryRefHigh/barEntryRefLow.
  // Previously shared one field pair with BAR2 (overwritten at
  // escalation), which made a combined BAR1+BAR2 failure structurally
  // undetectable -- every BAR2 SL looked "clean" regardless of BAR1's
  // own state. Fixed by giving each tier its own pair.
  nestedBar1RefHigh = 0;
  nestedBar1RefLow = 0;
  nestedBar2RefHigh = 0;
  nestedBar2RefLow = 0;
  // BAR2's own frozen reference high at the moment of a CLEAN BAR2 SL
  // (BAR1 survives) -- the reactivation target for
  // SEEK_NESTED_ENTRY_REACTIVATION, same convention as
  // frozenTarEntryRefHigh above.
  nestedFrozenEntryRefHigh = 0;
  nestedEntryDate: string | null = null;
  nestedEntryPrice: number | null = null;
  nestedHH = 0;
  nestedHHDate: string | null = null;

  // Permanent, one-way flag -- set the moment SAR force-closes whatever
  // of TAR ENTRY/the nested BAR1->BAR2 route is open (see stepLevel's own
  // top-of-function SAR check). Per the user's own rule ("SAR is
  // actually exit for any PRIME TREND theory or BAR theory entry... All
  // the re entry will be again through BAR THEORY"): once SAR fires,
  // THIS window's BAR THEORY is done for good, exactly like TAR reaching
  // "DONE" the ordinary way -- only a fresh WTF BAR (a wholly new
  // `simulateWindow` call) can start BAR THEORY again. Checked first,
  // before anything else, on every later candle.
  sarKilled = false;
  // Backend-true checkpoint ladder for this window's own TAR/TAR SL and
  // its nested RED1/RED2 tracker -- recorded regardless of whether
  // anything escalates underneath (no row is ever pushed for a bare TAR
  // that never reaches TAR ENTRY, same Filter rule as Stage 1's own
  // TZ BUY/TZ BUY SL in primeTrend.ts -- see stage1Checkpoints' own
  // comment there). Confirmed real-data gap (BSE.NS, 2023-04-03 window):
  // 2023-04-11 TAR, 2023-04-19 RED1 (nested), 2023-04-20 RED2 (nested) +
  // TAR SL (bare, TAR ENTRY never reached yet) -- none of it shown
  // anywhere before this.
  checkpoints: { date: string; label: string; price: number }[] = [];

  constructor(formationHigh: number) {
    this.topRef = 0;
    this.mode = "SEEK_TAR";
    this.path1RefHigh = formationHigh;
  }
}

function trackHH(s: LevelState, cur: Day) {
  if (cur.h > s.rowHH) {
    s.rowHH = cur.h;
    s.rowHHDate = cur.date;
  }
}

/** Advances the window by one candle. Returns `opened`/`closed` for the
 * TAR ENTRY row lifecycle, and `nestedClosed` for the nested
 * BAR1->BAR2 cycle's own row (confirmed: gets its own visible row,
 * overlapping the outer row rather than replacing it, since it reforms
 * unrestricted rather than promoting). */
function stepLevel(s: LevelState, prev: Day, cur: Day, sarExitPrice: number | null): ReturnType<typeof stepLevelRaw> {
  const r = stepLevelRaw(s, prev, cur, sarExitPrice);
  // Gap-up entry rule (user's own, 2026-12-11): opens above the entry price -> entry at open + THRESH.
  if (r.opened) r.opened.price = gapUpEntry(r.opened.price, cur);
  // Gap-down exit rule (user's own, 2026-12-11): opens below the exit price -> exit at the open.
  // SAR exits: open if it gapped below. Entry SLs: see entrySlExit.
  if (r.closed) r.closed.exitPrice = r.closed.exitType === "TAR EXIT" ? gapDownExit(r.closed.exitPrice, cur) : entrySlExit(r.closed.exitPrice, cur);
  if (r.nestedClosed) r.nestedClosed.exitPrice = r.nestedClosed.exitType === "BAR EXIT" ? gapDownExit(r.nestedClosed.exitPrice, cur) : entrySlExit(r.nestedClosed.exitPrice, cur);
  return r;
}

function stepLevelRaw(
  s: LevelState,
  prev: Day,
  cur: Day,
  sarExitPrice: number | null
): {
  opened: { price: number } | null;
  closed: { exitType: string; exitPrice: number } | null;
  nestedClosed: { exitType: string; entryDate: string; entryPrice: number; exitPrice: number; hh: number; hhDate: string } | null;
} {
  let opened: { price: number } | null = null;
  let closed: { exitType: string; exitPrice: number } | null = null;
  let nestedClosed: { exitType: string; entryDate: string; entryPrice: number; exitPrice: number; hh: number; hhDate: string } | null = null;

  // SAR is an exit for ANY currently-open BAR-theory entry -- TAR ENTRY
  // (the outer route) or BAR ENTRY (the independent nested BAR1->BAR2
  // route) alike -- per the user's own rule: "SAR is actually exit for
  // any PRIME TREND theory or BAR theory entry." Checked first, pre-empting
  // everything else this candle (same ordering `realTarSlNow` below uses
  // for its own decisive-SL pre-emption): whichever of the two routes is
  // open at this exact moment closes here, at the SAR's own price, and
  // this window's BAR THEORY goes permanently dormant from here on ("All
  // the re entry will be again through BAR THEORY" -- i.e. only a fresh
  // WTF BAR, a wholly new window, can start it again; nothing more ever
  // happens in THIS window once SAR has fired). Once `sarKilled`, every
  // later candle short-circuits immediately below, so this block only
  // ever actually does anything once per window.
  if (s.sarKilled) return { opened, closed, nestedClosed };
  if (sarExitPrice !== null) {
    // Exit at the higher of the SAR level and the entry's own SL level
    // (user's rule, 2026-12-11) -- price falls through the higher one first.
    if (s.mode === "TAR_ENTRY_ACTIVE") {
      closed = { exitType: "TAR EXIT", exitPrice: Math.max(sarExitPrice, s.tbarRefLow - THRESH) };
    }
    if (s.nestedMode === "BAR2_ACTIVE") {
      nestedClosed = {
        exitType: "BAR EXIT",
        entryDate: s.nestedEntryDate as string,
        entryPrice: s.nestedEntryPrice as number,
        exitPrice: Math.max(sarExitPrice, s.nestedBar2RefLow - THRESH),
        hh: s.nestedHH,
        hhDate: s.nestedHHDate as string,
      };
    }
    s.sarKilled = true;
    s.mode = "DONE";
    return { opened, closed, nestedClosed };
  }

  // Snapshot BEFORE the unconditional continuous tracker below updates
  // tarRefHigh -- TAR_ONLY's own escalation check further down needs
  // YESTERDAY's reference, not today's already-climbed one (same
  // look-ahead-ordering fix every other breakout check in this codebase
  // uses, e.g. preS1Ref/wtfBarRefHigh) -- otherwise today's own new high
  // is always already baked into the reference it would be compared
  // against, making the breakout structurally impossible.
  const preTarRefHigh = s.tarRefHigh;

  // --- the one continuous RED1->RED2 tracker, independent of TAR/TAR
  // ENTRY state ---
  if (s.red === null) {
    if (isRed1Shape(prev, cur)) {
      // Shown every time a fresh RED1 cycle starts, as long as THIS
      // window's door hasn't already opened for good (`!s.doorOpen`,
      // the SAME permanent flag RED2's own display below already uses)
      // -- NOT gated on `everSawRed1` (a separate, one-way flag that
      // only unlocks RED-gated TAR-seeking and must stay permanent for
      // THAT purpose). Confirmed real-data bug (DIXON.NS, window B.2):
      // an EARLIER, already-invalidated RED1 (2025-07-18) had already
      // spent `everSawRed1` by the time the REAL RED1 that actually
      // confirms RED2 fires (2025-09-22, Low 18058, invalidating
      // nothing, confirming RED2 2025-09-26 at Low 17380) -- gating
      // RED1's display on `everSawRed1` silently dropped that real one,
      // leaving RED2 looking orphaned with no visible RED1 at all. Also
      // still gated on TAR having ALREADY formed at least once
      // (`s.mode !== "SEEK_TAR"`, which this tracker's own RED1/RED2
      // can precede, since it runs unconditionally every candle
      // regardless of TAR's own state) -- RED1/RED2 is only relevant
      // once TAR exists at all. Confirmed real-data (BSE.NS): RED1/RED2
      // firing 2022-06-06/2022-06-07, well before this window's own TAR
      // ever forms (2022-07-12), is not yet meaningful and must not be
      // shown.
      s.red = new RedGate(cur.h, cur.l);
      s.everSawRed1 = true; // unlocks TAR-seeking permanently, regardless of how this red resolves
      s.redShown = !s.doorOpen && s.mode !== "SEEK_TAR";
      if (s.redShown) s.checkpoints.push({ date: cur.date, label: "RED1", price: cur.l });
    }
  } else {
    const result = stepRed(s.red, prev, cur);
    if (result === "confirmed") {
      const firstEver = !s.doorOpen;
      s.red = null;
      s.doorOpen = true;
      // Per the user's own rule (corrected 2026-11-29): a DAILY RED1 ->
      // RED2 inside this window, single or multiple, before or after TAR,
      // never voids TAR / TAR ENTRY ("Any RED 1 - RED 2 in DTF after the
      // WTF BAR and before TAR does not VOID ... TAR - RED 1 - RED 2 - TAR
      // ENTRY ... is possible"). The void rule is driven by a WEEKLY
      // RED1 -> RED2 instead -- see simulateWindow's wtfRed2VoidFrom.
      // Confirmed real-data (ICICIBANK.NS, window F.5): daily RED2s
      // 10/03 and 27/03/2023 must not block TAR ENTRY 03/04/2023.
      void firstEver;
      if (firstEver && s.mode !== "SEEK_TAR") s.checkpoints.push({ date: cur.date, label: "RED2", price: cur.l });
    } else if (result === "invalid") {
      s.red = null;
      // Per the user's own rule (2026-12-15): a shown RED1 that is
      // cancelled shows its INVALID RED1. Confirmed real-data (BHARTIARTL,
      // window A.1): RED1 27/07/2004 -> INVALID RED1 30/07/2004.
      if (s.redShown && !s.doorOpen) s.checkpoints.push({ date: cur.date, label: "INVALID RED1", price: cur.h });
      s.redShown = false;
    }
  }

  // --- TAR's own CONTINUOUS reference tracking + the REAL "TAR SL" --
  // runs every candle for as long as TAR is alive (see tarAlive's own
  // comment), completely independent of whatever TAR ENTRY is doing.
  let realTarSlNow = false;
  if (s.tarAlive) {
    const tarSlNow = isSl(cur, s.tarRefLow);
    if (!tarSlNow && cur.h > s.tarRefHigh) s.tarRefHigh = cur.h;
    if (!tarSlNow && cur.l < s.tarRefLow) s.tarRefLow = cur.l;
    if (tarSlNow) {
      realTarSlNow = true;
      s.tarAlive = false;
      s.tarSlEverHappened = true;
    }
  }

  // --- independent BAR1->BAR2 entry route, processed unconditionally
  // every candle regardless of s.mode -- gated on tarSlEverHappened
  // (set by EITHER a real TAR SL -- TAR itself dying -- OR a bare TAR
  // ENTRY SL -- TAR ENTRY failing while TAR survives, see that branch's
  // own comment; the user's own correction: TAR ENTRY SL counts "just
  // like TAR SL" for this unlock) and doorOpen (a RED1->RED2 completed
  // at ANY point, before/during/after that SL -- confirmed: "TAR SL and
  // RED1-RED2 are required for the BAR1-BAR2", not nested inside an
  // already-open TAR ENTRY position; BAR1 can occur even when TAR
  // never escalated to TAR ENTRY at all. Runs in parallel with whatever
  // TAR/TAR ENTRY itself does afterward -- never reset by a later TAR
  // reform or a later TAR ENTRY SL/formation.
  //
  // Per the user's own rule: a combined failure (BAR1 SL and BAR2 SL
  // together, same candle or sequential) is permanently terminal for
  // this whole route, for the rest of this window -- "DONE", same
  // shape as TAR's own terminal state. A CLEAN BAR2 SL (BAR1 survives)
  // reactivates BAR2 directly, one step, next green, no RED gate,
  // repeatable any number of times -- exactly mirroring TAR ENTRY's
  // own clean-SL reactivation. `redVoided` (a genuinely new RED1->RED2)
  // permanently blocks any further formation/escalation/reactivation:
  // BAR1 alone active (not yet escalated) is TERMINATED outright, not
  // merely frozen; a clean BAR2 SL waiting to reactivate never gets to. ---
  if (s.tarSlEverHappened && s.doorOpen && s.nestedMode === "NONE" && !s.redVoided) s.nestedMode = "SEEK_BAR1";
  if (s.nestedMode === "SEEK_BAR1") {
    if (!s.redVoided && bar1Shape(prev, cur)) {
      s.nestedBar1RefHigh = cur.h;
      s.nestedBar1RefLow = cur.l;
      s.nestedMode = "BAR1_ACTIVE";
      // Bare nested-tier1 formation -- no row of its own (nothing ever
      // escalated yet), same Filter-rule gap as TAR's own bare
      // formation. Confirmed real-data (BSE.NS): 2023-04-24 "BAR" under
      // this independent BAR1->BAR2 route, never shown until this.
      s.checkpoints.push({ date: cur.date, label: "BAR", price: cur.h });
    }
  } else if (s.nestedMode === "BAR1_ACTIVE") {
    if (s.redVoided) {
      // BAR1 was active, never escalated to BAR2 -- terminated outright
      // by the new RED1->RED2, per the user's own direct confirmation
      // ("that BAR will be terminated"), not merely frozen in place.
      s.nestedMode = "DONE";
    } else if (breaksRef(prev, cur, s.nestedBar1RefHigh) && !gapUpHeld(cur, s.nestedBar1RefHigh + THRESH)) {
      // Ladder entry price: the ref as it stood before this candle, + THRESH --
      // not the escalation candle's own actual High (same convention as TAR->TBAR).
      const nestedEntryPrice = gapUpEntry(s.nestedBar1RefHigh + THRESH, cur);
      s.nestedBar2RefHigh = cur.h;
      s.nestedBar2RefLow = cur.l;
      s.nestedEntryDate = cur.date;
      s.nestedEntryPrice = nestedEntryPrice;
      s.nestedHH = cur.h;
      s.nestedHHDate = cur.date;
      s.nestedMode = "BAR2_ACTIVE";
      s.nestedGate.startChain(cur);
      // The nested tier2's own OPENING -- its eventual close already
      // gets a row (`nestedClosed`, side "BAR ENTRY"), but the opening
      // itself never had any exposure. Confirmed real-data (BSE.NS):
      // 2023-04-25 "BAR ENTRY", never shown until this.
      s.checkpoints.push({ date: cur.date, label: "BAR ENTRY", price: nestedEntryPrice });
    } else {
      const nSlNow = isSl(cur, s.nestedBar1RefLow);
      if (!nSlNow && cur.h > s.nestedBar1RefHigh) s.nestedBar1RefHigh = cur.h;
      if (!nSlNow && cur.l < s.nestedBar1RefLow) s.nestedBar1RefLow = cur.l;
      if (nSlNow) {
        // Bare nested-tier1 failure (never escalated to BAR ENTRY) --
        // no row of its own either, same Filter-rule gap as the
        // formation itself had before. Confirmed real-data (PAYTM.NS):
        // 2026-06-09 "BAR" fails bare, 2026-06-11 "BAR SL", before
        // 2026-06-12's fresh reform -- never shown until this.
        s.checkpoints.push({ date: cur.date, label: "BAR SL", price: s.nestedBar1RefLow });
        s.nestedMode = "SEEK_BAR1";
      }
    }
  } else if (s.nestedMode === "BAR2_ACTIVE") {
    if (cur.h > s.nestedHH) {
      s.nestedHH = cur.h;
      s.nestedHHDate = cur.date;
    }
    // BAR1's own (wider) reference keeps tracking in parallel, exactly
    // like PRIME TREND's own BarLevelState -- its own breach, whether
    // same candle as BAR2's SL or not, is what makes this a COMBINED
    // (permanently terminal) failure instead of a clean one.
    const bar1SlNow = isSl(cur, s.nestedBar1RefLow);
    const bar2PlainSlNow = isSl(cur, s.nestedBar2RefLow) && !gapHeld(cur, s.nestedBar2RefLow - THRESH);
    const bar2DeepSlNow = !bar2PlainSlNow && s.nestedGate.deepSl(cur);
    const bar2SlNow = bar2PlainSlNow || bar2DeepSlNow;
    if (!bar1SlNow && cur.h > s.nestedBar1RefHigh) s.nestedBar1RefHigh = cur.h;
    if (!bar1SlNow && cur.l < s.nestedBar1RefLow) s.nestedBar1RefLow = cur.l;
    if (!bar2SlNow && cur.h > s.nestedBar2RefHigh) s.nestedBar2RefHigh = cur.h;
    if (!bar2SlNow && cur.l < s.nestedBar2RefLow) s.nestedBar2RefLow = cur.l;
    if (!bar2SlNow) s.nestedGate.afterActiveDay(cur, s.nestedBar2RefLow);
    if (bar1SlNow) {
      // Combined: BAR1's own SL always means BAR2 (BAR ENTRY) is gone
      // too -- permanently terminal for this whole route, whatever
      // redVoided's own state is (this is decisive on its own).
      nestedClosed = {
        exitType: "BAR ENTRY SL + BAR SL",
        entryDate: s.nestedEntryDate as string,
        entryPrice: s.nestedEntryPrice as number,
        exitPrice: s.nestedBar2RefLow - THRESH,
        hh: s.nestedHH,
        hhDate: s.nestedHHDate as string,
      };
      s.nestedMode = "DONE";
    } else if (bar2SlNow) {
      // Clean: BAR1 itself not also breached, still alive in the
      // background. Races BAR2's own direct reactivation against BAR1's
      // own (now decisive, if it comes first) SL -- see
      // SEEK_NESTED_ENTRY_REACTIVATION below.
      nestedClosed = {
        exitType: "BAR ENTRY SL",
        entryDate: s.nestedEntryDate as string,
        entryPrice: s.nestedEntryPrice as number,
        exitPrice: (bar2DeepSlNow ? s.nestedGate.origSl : s.nestedBar2RefLow) - THRESH,
        hh: s.nestedHH,
        hhDate: s.nestedHHDate as string,
      };
      s.nestedGate.onPlainSl(cur);
      s.nestedFrozenEntryRefHigh = s.nestedBar2RefHigh;
      s.nestedMode = "SEEK_NESTED_ENTRY_REACTIVATION";
    }
  } else if (s.nestedMode === "SEEK_NESTED_ENTRY_REACTIVATION") {
    // BAR1 itself is still alive while waiting here -- its own SL can
    // still happen before BAR2 ever reactivates, same combined-failure
    // shape as PRIME TREND's own SEEK_BAR_ENTRY_REACTIVATION.
    const bar1SlNow = isSl(cur, s.nestedBar1RefLow);
    if (!bar1SlNow && cur.h > s.nestedBar1RefHigh) s.nestedBar1RefHigh = cur.h;
    if (!bar1SlNow && cur.l < s.nestedBar1RefLow) s.nestedBar1RefLow = cur.l;
    if (bar1SlNow) {
      // Shown as its own row. Confirmed real-data (LT, E.1): 09/01/2025.
      s.checkpoints.push({ date: cur.date, label: "BAR SL", price: s.nestedBar1RefLow });
      s.nestedMode = "DONE";
    } else if (!s.redVoided && s.nestedGate.waitingDay(prev, cur) !== null) {
      // Next green, or above the chain's ratchet high once ENTRY SL 2 or a
      // failed reactivation has happened -- see ReentryGate (user's rules,
      // 2026-12-03). nestedFrozenEntryRefHigh is still tracked below.
      const nestedEntryPrice = s.nestedGate.lastEntryPrice;
      s.nestedBar2RefHigh = cur.h;
      s.nestedBar2RefLow = cur.l;
      s.nestedEntryDate = cur.date;
      s.nestedEntryPrice = nestedEntryPrice;
      s.nestedHH = cur.h;
      s.nestedHHDate = cur.date;
      s.nestedMode = "BAR2_ACTIVE";
      s.checkpoints.push({ date: cur.date, label: "BAR ENTRY", price: nestedEntryPrice });
    } else if (cur.h > s.nestedFrozenEntryRefHigh) {
      s.nestedFrozenEntryRefHigh = cur.h;
    }
  }

  // --- consequence of a REAL TAR SL, decided once here, before anything
  // mode-specific below runs this same candle (a REAL TAR SL can only
  // happen once per continuous TAR instance -- pre-empting the rest of
  // this candle's dispatch is correct, same ordering every other
  // decisive-SL branch in this codebase uses). A "closed" row is only
  // pushed when TAR ENTRY was actually open at this exact moment
  // (TAR_ENTRY_ACTIVE) -- same-candle combined failure; when TAR ENTRY
  // had already SL'd earlier and TAR itself only dies later while
  // waiting to reactivate (SEEK_TAR_ENTRY_REACTIVATION), there is
  // nothing currently open to report a closing row for, only the
  // internal consequence below applies -- confirmed: "1ST TAR ENTRY SL
  // FOLLOWED BY TAR SL" counts the same as same-candle, just with no
  // second visible row. ---
  if (realTarSlNow) {
    if (s.mode === "TAR_ENTRY_ACTIVE") {
      s.topRef = Math.max(s.topRef, s.tarRefHigh, s.tbarRefHigh);
      // Per the user's own rule (2026-12-12): the trade's exit is TAR
      // ENTRY's own (tighter) SL, which price falls through first -- not
      // TAR's wider reference. Confirmed real-data (MAZDOCK, window A.3):
      // TAR ENTRY ref low 2470.60 -> exit 2470.40 on 20/12/2024, not
      // TAR's 2370.65.
      closed = { exitType: "TAR ENTRY SL + TAR SL", exitPrice: Math.max(s.tbarRefLow, s.tarRefLow) - THRESH };
    } else {
      s.topRef = Math.max(s.topRef, s.tarRefHigh);
      // Bare TAR SL (TAR ENTRY never reached this life) produces no row
      // (nothing ever escalated) -- recorded here so it isn't invisible
      // outright.
      s.checkpoints.push({ date: cur.date, label: "TAR SL", price: s.tarRefLow });
    }
    if (s.everReachedTarEntry) {
      // Terminal for TAR itself, whatever gate it formed under (there is
      // no REAR escalation in this theory -- confirmed, unconditional on
      // gate type: "TAR can now ONLY occur after WTF gets a new BAR").
      s.mode = "DONE";
    } else {
      // TAR ENTRY was never reached at all in this TAR's life -- a
      // genuine reform remains possible, directly above the frozen
      // reference high (confirmed, rule A: "TAR - TAR SL - TAR: ABOVE
      // THE REFERENCE HIGH OF THE EARLIER").
      s.mode = "SEEK_TAR_REACTIVATION";
    }
    return { opened, closed, nestedClosed };
  }

  switch (s.mode) {
    case "SEEK_TAR": {
      if (s.redVoided) break; // weekly-RED2 void: no fresh TAR formation (see simulateWindow voidFrom)
      if (s.entriesFrom !== null && cur.date <= s.entriesFrom) {
        // Waiting for the governing RED2's SAR 2: only the quiet climb.
        if (cur.h > s.path1RefHigh) s.path1RefHigh = cur.h;
        break;
      }
      // Path 1: straight breakout above the WTF BAR's own reference
      // high, no RED needed at all -- level 0 only, spent once per
      // window (confirmed: PAYTM.NS 15/04/26 TAR forms this way,
      // clearing formationHigh=1133.60 directly, two days after the
      // WTF BAR's own 06/04/26 formation, with no RED1 in sight yet).
      if (!s.pathOneUsed && breaksRef(prev, cur, s.path1RefHigh)) {
        s.tarRefHigh = cur.h;
        s.tarRefLow = cur.l;
        s.tarActivationPrice = cur.h;
        s.thisBarGate = "NONE";
        s.pathOneUsed = true;
        s.tarAlive = true;
        s.everReachedTarEntry = false;
        s.mode = "TAR_ONLY";
        s.checkpoints.push({ date: cur.date, label: "TAR", price: cur.h });
        break;
      }
      if (cur.h > s.path1RefHigh) s.path1RefHigh = cur.h; // quiet climb, Path 1's own seed
      if (!s.everSawRed1) break;
      // RED-gated TAR formation checks the SAME continuously-climbing
      // WTF-BAR reference Path 1 uses -- confirmed real-data bug
      // (DIXON.NS, A.2 window): TAR must always occur above the WTF
      // BAR's own reference high; RED1/RED1-RED2 only unlocks the
      // (unrestricted-use) formation path, it does not relocate the
      // reference down to a bare day-over-day breakout against
      // yesterday's own High. "30/08/21: WTF BAR (ref high 4337.20) ...
      // 08/09/21: made ref high for TAR ... NO TAR between 30/08/21-
      // 22/09/21 ... 30/09/21: TAR occurs" -- the breakout that
      // confirms is checked against the climbed reference, not prev.h.
      if (breaksRef(prev, cur, s.path1RefHigh)) {
        s.tarRefHigh = cur.h;
        s.tarRefLow = cur.l;
        s.tarActivationPrice = cur.h; // fixed at formation; tarRefHigh keeps climbing afterward
        // This TAR's own gate, read fresh at its own formation moment --
        // not a permanent window-wide value.
        s.thisBarGate = s.doorOpen ? "RED1-RED2" : "RED1";
        s.tarAlive = true;
        s.everReachedTarEntry = false;
        s.mode = "TAR_ONLY";
        s.checkpoints.push({ date: cur.date, label: "TAR", price: cur.h });
      }
      break;
    }
    case "TAR_ONLY": {
      // A genuinely new RED1->RED2 (redVoided) terminates a bare,
      // un-escalated TAR outright -- same shape as the nested route's
      // own BAR1_ACTIVE termination below, and the user's own direct
      // confirmation that this applies to TAR/TAR ENTRY symmetrically
      // with BAR/BAR ENTRY. `tarAlive=false` stops the unconditional
      // tracker above from doing anything further; `tarSlEverHappened`
      // is deliberately left untouched -- this is a voiding, not a real
      // TAR SL, so it must not retroactively unlock the nested route.
      if (s.redVoided) {
        s.mode = "DONE";
        s.tarAlive = false;
        break;
      }
      // TAR is alive and continuously tracked by the unconditional block
      // above -- this case only watches for escalation into TAR ENTRY.
      // TAR's own SL is handled entirely by that unconditional block,
      // never here. Checked against preTarRefHigh (yesterday's own
      // reference), NOT s.tarRefHigh -- the unconditional block above
      // has already climbed s.tarRefHigh to include today's own High by
      // the time this runs, which would make the breakout structurally
      // impossible otherwise (confirmed, real-data bug: PAYTM.NS TAR
      // ENTRY never formed at all on 17/04/26 without this fix).
      if (breaksRef(prev, cur, preTarRefHigh) && !gapUpHeld(cur, preTarRefHigh + THRESH)) {
        // Entry price is the ladder threshold itself (ref + THRESH), not
        // the candle's own actual High -- same convention shipped PRIME
        // TREND's own Stage 2 uses (`ref2 + THRESH`), confirmed against
        // real KALYANKJIL.NS numbers: TAR's ref climbed to 523.95 by
        // 15/04/2025 (the day before escalation), so TAR ENTRY's own
        // price is 523.95 + 0.20 = 524.15 -- not 16/04's own High of 529.
        const entryPrice = preTarRefHigh + THRESH;
        s.topRef = Math.max(s.topRef, cur.h);
        s.tbarRefHigh = cur.h;
        s.tbarRefLow = cur.l;
        s.rowHH = cur.h;
        s.rowHHDate = cur.date;
        s.everReachedTarEntry = true;
        s.tarGate.startChain(cur);
        s.mode = "TAR_ENTRY_ACTIVE";
        opened = { price: entryPrice };
      }
      break;
    }
    case "TAR_ENTRY_ACTIVE": {
      // TAR's own ref is tracked by the unconditional block above; this
      // case only tracks TAR ENTRY's own (tighter) ref and its own SL
      // alone (TAR surviving while TAR ENTRY alone fails -- TAR SL +
      // TBAR SL combined is handled by the unconditional block instead).
      trackHH(s, cur);
      const tbarPlainSlNow = isSl(cur, s.tbarRefLow) && !gapHeld(cur, s.tbarRefLow - THRESH);
      const tbarDeepSlNow = !tbarPlainSlNow && s.tarGate.deepSl(cur);
      const tbarSlNow = tbarPlainSlNow || tbarDeepSlNow;
      if (!tbarSlNow && cur.h > s.tbarRefHigh) s.tbarRefHigh = cur.h;
      if (!tbarSlNow && cur.l < s.tbarRefLow) s.tbarRefLow = cur.l;
      if (!tbarSlNow) s.tarGate.afterActiveDay(cur, s.tbarRefLow);
      if (tbarSlNow) {
        s.topRef = Math.max(s.topRef, s.tbarRefHigh);
        // SL price = reference low - THRESH, the same convention PRIME TREND
        // and INVALID SAR ENTRY use (user's rule, 2026-12-12: "LOW WAS
        // 2505. Means SL is 2504.80").
        closed = { exitType: "TAR ENTRY SL", exitPrice: (tbarDeepSlNow ? s.tarGate.origSl : s.tbarRefLow) - THRESH };
        s.tarGate.onPlainSl(cur);
        // Per the user's own rule: TAR ENTRY reactivates directly, one
        // step, next green, as long as TAR itself (not just TAR ENTRY)
        // stays intact. Can repeat any number of times (multiple TAR
        // ENTRY SL cycles) before TAR itself ever dies -- UNLESS a
        // genuinely new RED1->RED2 (redVoided) completes before that
        // reactivation happens, which permanently blocks it (see
        // SEEK_TAR_ENTRY_REACTIVATION below) -- confirmed by the user's
        // own correction: a RED1->RED2 occurring alongside/after a bare
        // TAR ENTRY SL does matter, it just doesn't retroactively
        // revoke a reactivation that already happened.
        s.frozenTarEntryRefHigh = s.tbarRefHigh;
        s.mode = "SEEK_TAR_ENTRY_REACTIVATION";
        // A bare "TAR ENTRY SL" (TAR itself survives, still alive and
        // continuously tracked above) licenses the independent nested
        // BAR1->BAR2 route JUST LIKE a real TAR SL does -- per the
        // user's own correction: whether RED2 completes before or after
        // this TAR ENTRY SL, once both have happened, BAR/BAR ENTRY is
        // eligible. Confirmed real-data (BSE.NS, window A.4 formed
        // 2025-03-17): TAR ENTRY SL and RED2 both confirm 2025-04-07
        // (same day); the nested route was previously never even
        // computed here (tarSlEverHappened only set by a REAL TAR SL,
        // which never happened in this TAR's life) -- 2025-04-08 BAR,
        // 2025-04-11 BAR ENTRY are real and were missing entirely.
        // SUPERSEDED by the user's own later answer (2026-11-29): "should
        // the BAR -> BAR ENTRY route open only after TAR's own SL: YES ONLY
        // AFTER TAR's OWN SL." A bare TAR ENTRY SL (TAR still alive) no
        // longer opens the BAR route; TAR ENTRY reactivates instead.
        // Confirmed real-data (ICICIBANK.NS, window F.5): TAR ENTRY SL
        // 10/04/2023, TAR alive -- 12/04/2023 is TAR ENTRY, not BAR.
      }
      break;
    }
    case "SEEK_TAR_ENTRY_REACTIVATION": {
      // Pure price, no RED gate at all -- confirmed: "It just needs to
      // go above the previous TAR ENTRY reference high and close above
      // the same." Reactivates TAR ENTRY directly, one step, same
      // candle (TAR itself is untouched -- still continuously alive,
      // tracked by the unconditional block above this whole time) --
      // UNLESS a genuinely new RED1->RED2 has completed since this SL
      // (redVoided), which permanently blocks this reactivation. Per
      // the user's own worked example: "TAR - TAR ENTRY has confirmed
      // and later RED1-RED2 in WTF occurs along with bare TAR ENTRY SL
      // -- TAR ENTRY cannot reactivate on next green."
      // Per the user's own final answer (2026-12-02): "Keep next green
      // for all 3" -- TAR ENTRY, INVALID SAR ENTRY and PRIME TREND BAR
      // ENTRY all reactivate on the NEXT GREEN after a plain ENTRY SL
      // while their base is still alive ("JUST LIKE BAR ENTRY (PRIME
      // TREND) SL / TAR ENTRY SL / BAR ENTRY SL OCCURS BUT STAGE 1 IS
      // STILL ALIVE, NEXT GREEN REACTIVATES THE STAGE 2") -- not above
      // the ratchet high. frozenTarEntryRefHigh is still tracked below.
      const tarReEntryPrice = s.redVoided ? null : s.tarGate.waitingDay(prev, cur);
      if (tarReEntryPrice !== null) {
        const entryPrice = tarReEntryPrice;
        s.tbarRefHigh = cur.h;
        s.tbarRefLow = cur.l;
        s.rowHH = cur.h;
        s.rowHHDate = cur.date;
        s.mode = "TAR_ENTRY_ACTIVE";
        opened = { price: entryPrice };
      } else if (cur.h > s.frozenTarEntryRefHigh) {
        s.frozenTarEntryRefHigh = cur.h;
      }
      break;
    }
    case "SEEK_TAR_REACTIVATION": {
      // TAR died having NEVER reached TAR ENTRY -- reforms directly, one
      // step, above the frozen reference high (confirmed, rule A). This
      // is a genuinely NEW TAR instance, reading its own gate fresh,
      // same as any other TAR formation.
      if (breaksRef(prev, cur, s.topRef)) {
        s.topRef = Math.max(s.topRef, cur.h);
        s.tarRefHigh = cur.h;
        s.tarRefLow = cur.l;
        s.tarActivationPrice = cur.h;
        s.thisBarGate = s.doorOpen ? "RED1-RED2" : "RED1";
        s.tarAlive = true;
        s.everReachedTarEntry = false;
        s.mode = "TAR_ONLY";
        s.checkpoints.push({ date: cur.date, label: "TAR", price: cur.h });
      } else if (cur.h > s.topRef) {
        s.topRef = cur.h;
      }
      break;
    }
    case "DONE": {
      // TAR died for real, having reached TAR ENTRY, under a non-RED1-
      // RED2 gate -- no further TAR/TAR ENTRY activity for the rest of
      // this WTF BAR's own window; only a fresh WTF BAR (a new
      // simulateWindow call entirely) reopens TAR. The independent
      // BAR1->BAR2 route above is unaffected and keeps running on its
      // own, since it's processed unconditionally every candle
      // regardless of this mode.
      break;
    }
  }

  return { opened, closed, nestedClosed };
}

/** Per-window mutual exclusivity between the outer TAR->TAR ENTRY route
 * and the independent nested BAR1->BAR ENTRY route -- per the user's
 * own rule: both routes stay fully, independently computed (nothing
 * here changes `rows`/`checkpoints`/`live`'s own VALUES, only tags each
 * entry's `displaySuppressed`), but only ONE route is ever the active,
 * displayed one at a time for a given window:
 *
 * 1. Whichever route reaches its OWN first-ever ENTRY first becomes the
 *    active/displayed side from that moment.
 * 2. Each route gets EXACTLY one such turn, ever, for this window --
 *    reaching its own first ENTRY (whether or not that turn is granted
 *    because the other side already holds active status) permanently
 *    spends that one shot. A route that already had its entry can never
 *    become the active/displayed side again, even after the active side
 *    later dies, even if it reaches a LATER entry of its own.
 * 3. A route only loses active status when its own ladder fully dies:
 *    TAR -- reaching DONE (TAR ENTRY SL then a real TAR SL, same candle
 *    or sequential -- the engine's own terminal state, confirmed via
 *    `everReachedTarEntry` + a real TAR SL); BAR -- "BAR ENTRY SL" (the
 *    nested route's own SL IS its only death signal in this engine; it
 *    reforms unrestricted afterward, but that reform is irrelevant here
 *    since BAR has already spent its one shot by then regardless).
 * 4. The moment the active side dies, active status opens up for a
 *    handoff to the OTHER side -- but ONLY if that other side has not
 *    already spent its own one shot (rule 2). If it has, nobody is ever
 *    active again for this window: every later TAR/BAR event stays
 *    backend-only.
 *
 * RED1/RED2 (the shared door-opening gate both routes read, not either
 * route's own ladder) are NEVER suppressed by this -- confirmed, the
 * BAR SL2/RED2-style gating that governs them lives entirely upstream
 * of this function.
 *
 * Confirmed real-data (BSE.NS, the 2023-04-03 window): TAR forms
 * 2023-04-11, dies bare (never reaching TAR ENTRY) via RED1/RED2 + TAR
 * SL on 2023-04-19/20 -- that bare death does NOT spend TAR's one shot
 * (it never reached entry), so TAR reforms fresh 2023-04-25. Meanwhile
 * the now-unlocked nested route forms BAR 2023-04-24 and reaches BAR
 * ENTRY 2023-04-25 -- BAR's own FIRST ever entry, with nobody yet
 * active, so BAR claims active status right there. The SAME-DAY fresh
 * "TAR" (2023-04-25) is TAR's own bare formation, not an entry -- it
 * does not contest active status (rule 1 is entry-vs-entry only) and,
 * since BAR now holds it, must NOT display: the already-shown
 * "25/04/23: BAR ENTRY (BAR THEORY), TAR (BAR THEORY)" was wrong to
 * show both -- only "BAR ENTRY" is correct from this point until BAR
 * itself fully dies (its own "BAR ENTRY SL") and TAR, having never yet
 * spent its own shot, gets its turn whenever ITS OWN next entry fires. */
function markBarTheoryDisplaySides(
  windowResults: TarTbarResult[],
  windowCheckpoints: { wtfLabel: string; date: string; label: string; price: number; displaySuppressed?: boolean }[],
  windowLive: TarTbarLiveStatus[]
): { sinceDate: string; untilDate: string | null }[] {
  type Ev = { date: string; side: "TAR" | "BAR"; kind: "ENTRY_OPEN" | "DEATH"; ref: { displaySuppressed?: boolean }[] };
  const events: Ev[] = [];
  // A BAR ENTRY's OWN opening checkpoint and its corresponding
  // TarTbarResult row (same entryDate) are two SEPARATE objects, both
  // displayed independently by the merge script (the checkpoint at its
  // own opening date, the result row at both its entryDate and
  // exitDate) -- both must receive the SAME displaySuppressed verdict.
  // Confirmed real-data bug (CIPLA.NS, window B.5 formed 2010-09-20):
  // TAR's own fresh reform and the nested route's own first-ever BAR
  // ENTRY both land on 2010-10-25; TAR claims active status, and the
  // "BAR ENTRY" CHECKPOINT was correctly suppressed, but the BAR ENTRY
  // RESULT ROW (same entry, different object) was never tagged at all
  // -- it kept displaying "BAR ENTRY (BAR THEORY)" regardless of who
  // actually held active status.
  const barEntryResultByDate = new Map<string, TarTbarResult>();
  for (const r of windowResults) if (r.side === "BAR ENTRY") barEntryResultByDate.set(r.entryDate, r);
  for (const r of windowResults) {
    if (r.side === "TAR ENTRY") {
      events.push({ date: r.entryDate, side: "TAR", kind: "ENTRY_OPEN", ref: [r] });
      // A bare "TAR ENTRY SL" (TAR itself still alive, seeking
      // reactivation) frees up active status for a handoff to BAR,
      // same as the combined "TAR ENTRY SL + TAR SL" full death --
      // per the user's own correction: TAR ENTRY SL counts "just like
      // TAR SL" here too, not just for the nested route's own unlock
      // (see stepLevel's own TAR_ENTRY_ACTIVE comment). TAR's own entry
      // already spent its one shot the moment it opened (rule 2), so
      // this never lets TAR reclaim active status later -- only BAR
      // can now claim it, on BAR's own first entry. Confirmed real-data
      // (BSE.NS, window A.4): TAR ENTRY SL fires 2025-04-07; BAR ENTRY
      // (the nested route's own first-ever entry, newly unlocked by
      // that same SL) fires 2025-04-11 and must display from there.
      // A bare "TAR ENTRY SL" (TAR itself still alive) is NOT the end of
      // TAR's turn -- per the user's own rule (2026-11-29), TAR ENTRY then
      // reactivates above the ratchet high as part of the same turn. Only
      // TAR's own SL (with or after TAR ENTRY SL) or a SAR exit ends it.
      // Confirmed real-data (ICICIBANK.NS, window F.5): TAR ENTRY SL
      // 10/04/2023, TAR ENTRY reactivates 12/04/2023 and shows.
      if (r.exitType === "TAR ENTRY SL + TAR SL" || r.exitType === "TAR EXIT") events.push({ date: r.exitDate, side: "TAR", kind: "DEATH", ref: [r] });
    } else if (r.exitType !== "BAR ENTRY SL") {
      // A plain BAR ENTRY SL is not the end of BAR's turn -- BAR ENTRY
      // reactivates on the next green, the same as TAR ENTRY (per the
      // user's own reactivation rule, 2026-12-03). Only BAR SL (with or
      // after it) or a SAR exit ends it. Confirmed real-data (WOCKPHARMA,
      // window A.4): BAR ENTRY SL 25/01/2007, reactivated 02/02/2007, SL
      // 07/02/2007 -- the reactivation and its SL both show.
      events.push({ date: r.exitDate, side: "BAR", kind: "DEATH", ref: [r] });
    }
  }
  for (const c of windowCheckpoints) {
    // The sequential full-death case (TAR ENTRY SL on one day, the real
    // TAR SL only later) produces no TarTbarResult row at all (nothing
    // was open at that exact moment) -- only this bare checkpoint.
    if (c.label === "TAR SL") events.push({ date: c.date, side: "TAR", kind: "DEATH", ref: [c] });
    // The nested route's own BAR SL ends BAR's turn (a plain BAR ENTRY SL
    // alone no longer does -- see above).
    if (c.label === "BAR SL") events.push({ date: c.date, side: "BAR", kind: "DEATH", ref: [] });
    // BAR ENTRY's own opening moment -- pushed unconditionally the
    // instant the nested route escalates (see LevelState's own
    // BAR1_ACTIVE->BAR2_ACTIVE comment), whether or not it ever later
    // closes within this window. The authoritative "BAR entered" signal
    // for this function; same ref also gets its final displaySuppressed
    // value written here directly (see the main loop below), so it is
    // excluded from the generic checkpoint pass further down.
    if (c.label === "BAR ENTRY") {
      const matchingResult = barEntryResultByDate.get(c.date);
      events.push({ date: c.date, side: "BAR", kind: "ENTRY_OPEN", ref: matchingResult ? [c, matchingResult] : [c] });
    }
  }
  for (const l of windowLive) {
    if (l.side === "TAR ENTRY") events.push({ date: l.since, side: "TAR", kind: "ENTRY_OPEN", ref: [l] });
  }
  // On an exact same-day tie between the two sides' own ENTRY_OPEN
  // events, BAR wins -- per the user's own explicit rule ("In case BAR
  // ENTRY AND TAR ENTRY OCCURS ON THE SAME DAY, THEN PREFERENCE WILL BE
  // GIVEN TO BAR ENTRY").
  events.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.kind === "ENTRY_OPEN" && b.kind === "ENTRY_OPEN" && a.side !== b.side) return a.side === "BAR" ? -1 : 1;
    return 0;
  });

  // Single pass: walk the ENTRY_OPEN/DEATH timeline once, tagging each
  // ref directly and recording the activeSide segment boundaries as we
  // go, so checkpoints (which don't participate in claiming/spending,
  // only in following whoever currently holds active status) can be
  // resolved against that same timeline afterward with zero duplicated
  // state-machine logic.
  type Seg = { from: string; side: "TAR" | "BAR" | null };
  const segments: Seg[] = [{ from: "", side: null }];
  let activeSide: "TAR" | "BAR" | null = null;
  let tarSpent = false;
  let barSpent = false;
  // Once BOTH sides have spent their one shot (rule 6), the window is
  // permanently settled -- distinct from the initial "nobody has
  // claimed yet" null state, where there is no conflict yet and both
  // sides' formation-level history displays freely. Recorded as the
  // date settlement happened (null until then).
  let settledFromDate: string | null = null;
  for (const e of events) {
    if (e.kind === "ENTRY_OPEN") {
      const spent = e.side === "TAR" ? tarSpent : barSpent;
      if (!spent) {
        // This side's FIRST ever entry -- claims active status now if
        // nobody holds it, otherwise this occurrence is permanently
        // backend-only (spent either way, per rule 2).
        if (activeSide === null) {
          activeSide = e.side;
          segments.push({ from: e.date, side: activeSide });
        }
        if (e.side === "TAR") tarSpent = true;
        else barSpent = true;
      }
      for (const ref of e.ref) ref.displaySuppressed = activeSide !== e.side;
    } else {
      // DEATH: only matters (frees up a handoff) when this side is
      // CURRENTLY the active one -- a death while backend-only changes
      // nothing (the side was never active, so there's no handoff to
      // trigger).
      if (activeSide === e.side) {
        activeSide = null;
        segments.push({ from: e.date, side: null });
        if (tarSpent && barSpent && settledFromDate === null) settledFromDate = e.date;
      }
    }
  }
  function sideAt(date: string): "TAR" | "BAR" | null {
    let result: "TAR" | "BAR" | null = null;
    for (const seg of segments) {
      if (date >= seg.from) result = seg.side;
      else break;
    }
    return result;
  }
  for (const c of windowCheckpoints) {
    if (c.label === "RED1" || c.label === "RED2") continue; // shared gate, never suppressed
    if (c.label === "BAR ENTRY") continue; // already tagged directly as an ENTRY_OPEN ref above
    const side: "TAR" | "BAR" | null = c.label === "TAR" || c.label === "TAR SL" ? "TAR" : c.label === "BAR" || c.label === "BAR SL" ? "BAR" : null;
    if (side === null) continue;
    if (settledFromDate !== null && c.date >= settledFromDate) {
      c.displaySuppressed = true; // permanently settled -- neither side ever shows again
      continue;
    }
    // Before EITHER side has ever claimed active status, there is no
    // conflict yet -- both sides' bare formation history displays
    // freely (sideAt returns null, meaning "undecided", not "neither").
    const owner = sideAt(c.date);
    // Once a side has spent its one shot (rule 2/6) and is no longer
    // the current owner, ANY later bare formation checkpoint on that
    // SAME side is a second, backend-only attempt that can never
    // reclaim active status (the ENTRY_OPEN handler above never lets a
    // spent side re-claim) -- it must not display either, even though
    // `owner` reads back to null (freed up, not "settled" -- settling
    // needs BOTH sides spent, which a window whose other side never
    // even reached its own entry, like TAR dying at bare "TAR SL", may
    // never satisfy). Per the user's own correction: "2nd time BAR
    // should not occur, so BAR should not reflect" -- confirmed
    // real-data (MAZDOCK.NS, window A.5): BAR ENTRY 2025-10-03 spends
    // BAR's one shot, dies via its own SL 2025-10-08 (TAR never even
    // reached TAR ENTRY, so the window never formally "settles"); the
    // nested route's own reform still runs internally and produces a
    // bare "BAR" checkpoint 2025-11-10 before its own (already-
    // suppressed) second "BAR ENTRY" 2025-11-11 -- that bare "BAR" must
    // not display either, not just the entry it leads to.
    const sideAlreadySpent = side === "TAR" ? tarSpent : barSpent;
    c.displaySuppressed = (owner !== null && owner !== side) || (owner === null && sideAlreadySpent);
  }

  // Expose this window's own "BAR currently holds active display
  // status" intervals -- used to suppress the RED2/BAR-SL2 anchored SAR
  // mechanism's own display, the SAME cross-mechanism precedence rule as
  // invalidSarEntryActiveWindows, just the other direction (see that
  // field's own comment and this one's own caller). BAR-side only, NOT
  // TAR -- per the user's own explicit correction: "INVALID SAR/INVALID
  // SAR ENTRY WILL WIN OVER TAR/TAR ENTRY. TAR/TAR ENTRY WILL BE
  // RECORDED AT THE BACKEND" (confirmed real-data, DIXON.NS: TAR ENTRY
  // opening 2023-05-23 must NOT suppress that same day's own INVALID SAR
  // ENTRY (BAR SL2) -- only a BAR ENTRY's own active status suppresses
  // the SAR mechanism, never TAR/TAR ENTRY's).
  const activeIntervals: { sinceDate: string; untilDate: string | null }[] = [];
  for (let i = 1; i < segments.length; i++) {
    if (segments[i].side !== "BAR") continue;
    const next = segments[i + 1];
    activeIntervals.push({ sinceDate: segments[i].from, untilDate: next ? next.from : null });
  }
  return activeIntervals;
}

function simulateWindow(
  dtfDays: Day[],
  startIdx: number,
  endIdxExclusive: number,
  wtfLabel: string,
  wtfFormationDate: string,
  formationHigh: number,
  rows: TarTbarResult[],
  checkpointsOut?: { wtfLabel: string; date: string; label: string; price: number; displaySuppressed?: boolean }[],
  stage1ActiveAt?: (date: string) => boolean,
  sarExitAt?: (date: string) => number | null,
  voidFrom?: string | null,
  entriesFrom?: string | null,
  openNestedOut?: { entryDate: string; entryPrice: number; hh: number; hhDate: string; refLow: number }[],
  tailSarExitAt?: (date: string) => number | null
): TarTbarLiveStatus[] {
  const liveStatuses: TarTbarLiveStatus[] = [];
  const s = new LevelState(formationHigh);
  s.entriesFrom = entriesFrom ?? null;

  const stepDay = (i: number, sarFn: ((date: string) => number | null) | undefined): void => {
    const prev = dtfDays[i - 1];
    const cur = dtfDays[i];
    // Per the user's own rule: "if TZ BUY is not active no BAR THEORY
    // can occur, including SAR and other events related to it." The
    // whole simulation freezes exactly in place while DTF TZ BUY (Stage
    // 1, Prime Trend's own governing precondition for this window's
    // letter) is inactive -- same freeze PRIME_TREND_RULEBOOK.md already
    // documents for DTF generally ("DTF's own tracking freezes
    // regardless of what DTF price does in the meantime") -- and resumes
    // untouched once TZ BUY reactivates. `prev`/`cur` still advance
    // normally day by day so the breakout-shape comparisons never see a
    // false adjacency gap when it resumes.
    if (stage1ActiveAt !== undefined && !stage1ActiveAt(cur.date)) return;
    // Per the user's own rule (11/11/2026, reconfirmed 2026-11-29): once a
    // NEW WEEKLY RED1 -> RED2 completes after this WTF BAR, this BAR's own
    // PENDING entries cannot form or reactivate any more; an already-open
    // TAR ENTRY / BAR ENTRY stays until SAR ("In nutshell NEW RED 2 cycle
    // if completed than PENDING BAR THEORY ENTRY AND EXIT'S CANNOT OCCUR
    // OF EARLIER BAR THEORY CYCLE"). Counted from the first daily candle
    // after that RED2's weekly candle closes.
    if (voidFrom && cur.date >= voidFrom) s.redVoided = true;
    const sarExitPrice = sarFn ? sarFn(cur.date) : null;
    const { opened, closed, nestedClosed } = stepLevel(s, prev, cur, sarExitPrice);
    if (opened) {
      s.rowEntryDate = cur.date;
      s.rowEntryPrice = opened.price;
    }
    if (closed) {
      rows.push({
        wtfLabel,
        wtfFormationDate,
        side: "TAR ENTRY",
        entryDate: s.rowEntryDate as string,
        entryPrice: s.rowEntryPrice as number,
        exitType: closed.exitType,
        exitDate: cur.date,
        exitPrice: closed.exitPrice,
        highestHigh: s.rowHHDate ? s.rowHH : null,
        highestHighDate: s.rowHHDate,
      });
    }
    if (nestedClosed) {
      // Own visible row for the nested BAR1->BAR2 cycle, overlapping
      // the still-open outer row rather than replacing it (confirmed:
      // this reforms unrestricted rather than promoting).
      rows.push({
        wtfLabel,
        wtfFormationDate,
        side: "BAR ENTRY",
        entryDate: nestedClosed.entryDate,
        entryPrice: nestedClosed.entryPrice,
        exitType: nestedClosed.exitType,
        exitDate: cur.date,
        exitPrice: nestedClosed.exitPrice,
        highestHigh: nestedClosed.hh,
        highestHighDate: nestedClosed.hhDate,
      });
    }
  };
  for (let i = startIdx; i < endIdxExclusive; i++) stepDay(i, sarExitAt);

  // Per the user's own rule (2026-12-05): an open entry (TAR ENTRY or the
  // nested BAR ENTRY) exits only by its own SL or once RED 1 - RED 2 - SAR
  // confirms -- a fresh WTF BAR taking over new entries does not close it.
  // So, when this BAR's tracking ends because a new WTF BAR formed, the
  // still-open entry keeps being followed (its own SL, or the next SAR of
  // this letter), with nothing new forming or reactivating. Its TAR/RED
  // checkpoints from this stretch are not recorded. Confirmed real-data
  // (ICICIBANK.NS, window F.3): BAR ENTRY 04/07/2022, new BAR(F.4)
  // 03/10/2022.
  if (tailSarExitAt && endIdxExclusive < dtfDays.length && !s.sarKilled && (s.mode === "TAR_ENTRY_ACTIVE" || s.nestedMode === "BAR2_ACTIVE")) {
    s.redVoided = true;
    const checkpointsKept = s.checkpoints.length;
    for (let i = endIdxExclusive; i < dtfDays.length; i++) {
      if (s.sarKilled || (s.mode !== "TAR_ENTRY_ACTIVE" && s.nestedMode !== "BAR2_ACTIVE")) break;
      if (s.mode !== "TAR_ENTRY_ACTIVE") s.mode = "DONE";
      stepDay(i, tailSarExitAt);
    }
    s.checkpoints.length = checkpointsKept;
  }

  // Window ended -- report still-open row/live status, if any.
  if (s.mode === "TAR_ENTRY_ACTIVE" && s.rowEntryDate !== null) {
    liveStatuses.push({
      wtfLabel,
      wtfFormationDate,
      side: "TAR ENTRY",
      since: s.rowEntryDate,
      activationPrice: s.rowEntryPrice as number,
      stopLoss: s.tbarRefLow,
      highestHigh: s.rowHHDate ? s.rowHH : null,
      highestHighDate: s.rowHHDate,
    });
  } else if (s.mode === "TAR_ONLY") {
    liveStatuses.push({
      wtfLabel,
      wtfFormationDate,
      side: "TAR",
      since: s.rowEntryDate ?? wtfFormationDate,
      activationPrice: s.tarActivationPrice as number,
      stopLoss: s.tarRefLow,
      highestHigh: null,
      highestHighDate: null,
    });
  }

  // The nested BAR ENTRY still open when the window ends (a fresh "new
  // BAR" took over) -- reported so the caller can close it at its real
  // later exit, the same way a still-open TAR ENTRY is.
  if (openNestedOut && s.nestedMode === "BAR2_ACTIVE" && s.nestedEntryDate !== null) {
    openNestedOut.push({ entryDate: s.nestedEntryDate, entryPrice: s.nestedEntryPrice as number, hh: s.nestedHH, hhDate: s.nestedHHDate as string, refLow: s.nestedBar2RefLow });
  }

  if (checkpointsOut) {
    for (const c of s.checkpoints) checkpointsOut.push({ wtfLabel, ...c });
  }

  return liveStatuses;
}

// Per the user's own rule: "Once Prime trend is active, BAR THEORY will
// not maintain separate letter scheme" -- a WTF "BAR(" formation's own
// governing letter must be the SAME letter the rest of the codebase
// (stage1ActiveIntervals, barEntryActiveIntervals, the real WTF ledger)
// already uses for that branch, never an independently-derived one.
// Confirmed real-data (ICICIBANK.NS): without dtfDays, this function's
// own DTF-unaware trace assigned a BAR formation to letters "E"/"F",
// while the canonical DTF-aware trace (used everywhere else) correctly
// calls the SAME branch "A" -- the mismatch silently closed
// computeTarTbar's own stage1ActiveAtFor(...) gate forever (letter "F"
// has no recorded Stage 1 interval at all, since the real one is filed
// under "A"), which is almost certainly why TAR/TAR ENTRY fires only
// ONCE in this engine's entire 24-year history. This is the exact
// "DTF-unaware round can assign the same letter to a different branch"
// failure mode runWtfTrace's own docstring already warns about -- same
// category of bug already fixed once in this file (wtfJuniorTerminations'
// own raceAwareTrace, letterLineageConcludedSimEvents' own simTrace).
function findWindows(wtfDays: Day[], dtfDays: Day[]): TarTbarWindow[] {
  const trace = runWtfTrace(wtfDays, undefined, undefined, dtfDays);
  const formations: { date: string; label: string; formationHigh: number }[] = [];
  const sls: { date: string; label: string }[] = [];
  // A BAR-theory window also ends the moment its PARENT WTF family dies
  // back underneath it (`TZ BUY SL(letter)`/`TZ GREEN SL(letter)`), not
  // only on its own label's "BAR SL(" or a fresh "BAR(" reform --
  // confirmed real-data bug (DIXON.NS): A.1's window stayed open (per
  // the text-pattern scan alone) all the way to A.1's own NEXT "BAR("
  // reform (2020-03-02), but the whole family had already collapsed via
  // "TZ BUY SL(A)" on 2019-07-29, so no TAR/TAR ENTRY should have been
  // computed at all in between (the 28/08/19 TAR ENTRY / 17/09/19 TAR
  // ENTRY SL this produced were both spurious).
  const familyDeaths: { date: string; letter: string }[] = [];
  for (const entry of trace) {
    for (const e of entry.events) {
      const formMatch = /^BAR\(([^)]+)\)$/.exec(e);
      if (formMatch) formations.push({ date: entry.day.date, label: formMatch[1], formationHigh: entry.day.h });
      const slMatch = /^BAR SL\(([^)]+)\)$/.exec(e);
      if (slMatch) sls.push({ date: entry.day.date, label: slMatch[1] });
      const familyDeathMatch = /^TZ (?:BUY|GREEN) SL\(([^)]+)\)$/.exec(e);
      if (familyDeathMatch) familyDeaths.push({ date: entry.day.date, letter: familyDeathMatch[1] });
    }
  }

  const windows: TarTbarWindow[] = [];
  for (let i = 0; i < formations.length; i++) {
    const f = formations[i];
    const letter = f.label.split(".")[0];
    const nextFormation = formations[i + 1] ?? null;
    const matchingSl = sls.find((sl) => sl.label === f.label && sl.date > f.date && (nextFormation === null || sl.date < nextFormation.date));
    const familyDeath = familyDeaths.find(
      (fd) =>
        fd.letter === letter &&
        fd.date > f.date &&
        (matchingSl === undefined || fd.date < matchingSl.date) &&
        (nextFormation === null || fd.date < nextFormation.date)
    );
    if (familyDeath) {
      windows.push({ wtfLabel: f.label, formationDate: f.date, endDate: familyDeath.date, endReason: "BAR SL", formationHigh: f.formationHigh, bar2Date: null });
    } else if (matchingSl) {
      windows.push({ wtfLabel: f.label, formationDate: f.date, endDate: matchingSl.date, endReason: "BAR SL", formationHigh: f.formationHigh, bar2Date: null });
    } else if (nextFormation) {
      windows.push({ wtfLabel: f.label, formationDate: f.date, endDate: nextFormation.date, endReason: "new BAR", formationHigh: f.formationHigh, bar2Date: null });
    } else {
      windows.push({ wtfLabel: f.label, formationDate: f.date, endDate: null, endReason: null, formationHigh: f.formationHigh, bar2Date: null });
    }
  }
  return windows;
}

// A WTF "BAR SL2(label)" is PROVISIONAL, not a validated terminal event
// on its own -- it only validates once its own anchored DTF SAR-after-
// BAR-SL2 watch decisively confirms "SAR 2" (see primeTrend.ts's
// postBarSl2Race/reinterpretPostBarSl2Spawn). If SAR 2 never confirms
// before the raw engine's own next sibling spawn ("TZ GREEN(newLetter)"
// -- the unconditional, DTF-unaware consequence TZEngine always takes
// once BAR SL2 opens sibling-spawn eligibility), that spawn is a
// misclassification: the real structure is the ORIGINAL letter's own
// BAR lineage simply continuing, not a genuine new family. Confirmed,
// real-data (DIXON.NS): BAR SL2(A.2) on 2022-05-09 never got its own
// SAR 2, so the raw trace's TZ GREEN(B) on 2022-05-30 -- and every
// later TZ GREEN(B)/TZ GREEN SL(B) reform under that same misclassified
// letter -- should instead read as fresh BAR/BAR SL reforms continuing
// family A's own lineage. Verified end-to-end against the user's own
// given flow for that whole stretch (11/07/22 TAR through 04/08/22
// BAR1-BAR2, every date exact) once fed through unchanged as ordinary
// BAR-theory windows.
//
// NOW recursive across any number of levels: a reinterpreted window's
// own synthetic continuation (simulateBarLadderContinuation) can itself
// reach a fresh BAR SL2 that never confirms SAR 2 -- the SAME failure
// shape the original BAR SL2 had. When it does, the NEXT raw sibling
// spawn is not just suppressed as one-day noise; it gets its own
// spawnFormations/window/continuation treatment too (see
// chainAwaitingFreshSpawn, below, in the per-spawn loop), repeating for
// as many levels deep as the real data actually goes. Without this, a
// third-level (or deeper) sibling spawn's own BAR-theory structure
// (TAR/TAR ENTRY) was silently dropped rather than folded into the
// chain -- not merely mislabeled. Not yet exercised by real data (no
// confirmed case goes this deep yet); verified by direct tracing and a
// non-regression check (ICICIBANK.NS: byte-identical output before and
// after), not guessed at.

/** A reinterpreted window's own WTF-level "BAR 2" escalation, derived
 * directly from the WEEKLY candles using the identical breakout rule
 * tzEngineWtf.ts's own evalBar2 uses for a real lineage (clear the
 * continuously-climbing reference by the required margin/shape) --
 * confirmed real-data (DIXON.NS): A.5 (formed 2022-06-27) confirms
 * 2022-07-11 exact; A.6 (formed 2023-02-27) confirms 2023-05-22 exact.
 * A simplification against evalBar2's own full nuance: this climbs the
 * reference on every plain new high (same as Path 1's own quiet climb
 * elsewhere in this file), not evalBar2's own RED1-dependent near-miss
 * distinction -- not yet verified whether that simplification ever
 * matters in practice. Returns null if the window ends (or data runs
 * out) before ever confirming. */
function deriveReinterpretedBar2Date(wtfDays: Day[], formationDate: string, formationHigh: number, endDate: string | null): string | null {
  const startIdx = wtfDays.findIndex((d) => d.date === formationDate);
  if (startIdx === -1) return null;
  let ref = formationHigh;
  for (let i = startIdx + 1; i < wtfDays.length; i++) {
    const prev = wtfDays[i - 1];
    const cur = wtfDays[i];
    if (endDate !== null && cur.date >= endDate) return null;
    if (breaksRef(prev, cur, ref)) return cur.date;
    if (cur.h > ref) ref = cur.h;
  }
  return null;
}
interface BarLadderContinuation {
  // RED1/RED2/BAR 2 SL/BAR SL/BAR SL2, in order -- HH/LL omitted (not
  // displayed anywhere else in this codebase either). "BAR 2" itself is
  // NOT included -- the window's own bar2Date already carries it.
  wtfEvents: { date: string; label: string }[];
  sarCycles: { anchor: "RED2" | "BAR SL2"; checkpoints: PostBarSl2Checkpoint[] }[];
  // The earliest SAR 2 confirmed by either cycle above, or null if
  // neither ever confirms within the data. BAR THEORY tracking for this
  // window must freeze here (see the rule below) -- confirmed real-data
  // (DIXON.NS): "BAR ENTRY was only possible for a WTF BAR which is
  // either ACTIVE or RED2-SAR-SAR2 has not yet occurred" / "BAR SL2-SAR-
  // SAR2 halts the lineage... BAR theory will start for either new
  // lineage or after REAR once it confirms" -- i.e. this window's own
  // BAR THEORY tracking does not resume on its own past this date.
  freezeDate: string | null;
  // The SAR 2 confirmed specifically by this window's OWN fresh BAR SL2
  // (not the RED2-anchored one) -- the one that actually governs
  // whether a NEW top-level lineage is legitimate yet (see
  // misclassifiedLetters' own chain-resolution use of this), which is a
  // narrower question than "BAR THEORY tracking has frozen" above. Null
  // if this window never reaches its own fresh BAR SL2, or reaches it
  // but SAR 2 never confirms.
  barSl2FreezeDate: string | null;
}

/** What a reinterpreted window's own BAR1->BAR 2 structure keeps doing
 * after its formation/BAR 2 escalation, directly simulated off the
 * weekly candles using the SAME rules tzEngineWtf.ts's own BAR-lineage
 * tracking uses (own BAR1-tier refLow -> "BAR SL"/deep SL2 watch; own
 * BAR 2-tier refLow -> recoverable "BAR 2 SL"; a fully independent,
 * parallel top-level RED1->RED2 pullback) -- NOT read off the raw
 * engine's own trace text, because for a reinterpreted window that text
 * does not exist: the raw engine's own letter this window is hiding
 * under has usually already diverted into something else entirely (an
 * ancestor BAR SL2's own REAR takeover, now correctly voided by
 * invalidRearWindows) that locks its own lineage object out of ever
 * tracking this price action again (confirmed by direct backend
 * inspection, DIXON.NS: zero RED1/RED2 fires under any letter for the
 * whole 2025-09/2025-12 stretch). Confirmed real-data (DIXON.NS, window
 * formed 2025-06-30, BAR 2 2025-07-07): RED1 2025-09-29, RED2
 * 2025-10-20, its own RED2-anchored SAR 2 2025-11-06, BAR 2's own
 * decisive SL 2025-11-03, the BAR1-tier's own SL 2025-12-01, SL2
 * 2025-12-08, and ITS OWN fresh SAR 2 2025-12-30 -- every one of these
 * dates falls out of this exact simulation, run against nothing but the
 * real weekly OHLC.
 *
 * Scope: stops the moment a fresh BAR SL2 is reached (reporting the
 * freeze date if its own SAR 2, or the earlier RED2-anchored one,
 * confirms) -- there is no verified real-data case yet for what the WTF
 * ladder itself does past that point (a further reform, a genuine REAR
 * this time, etc.), so none is fabricated here. */
function simulateBarLadderContinuation(
  wtfDays: Day[],
  dtfDays: Day[],
  wtfTrace: WtfTraceEntry[],
  formationDate: string,
  formationHigh: number,
  formationLow: number
): BarLadderContinuation {
  const wtfEvents: BarLadderContinuation["wtfEvents"] = [];
  const sarCycles: BarLadderContinuation["sarCycles"] = [];
  let freezeDate: string | null = null;
  let barSl2FreezeDate: string | null = null;

  const armSarCycle = (anchor: "RED2" | "BAR SL2", anchorDate: string, anchorLow: number) => {
    // Reuses postBarSl2Race verbatim -- its own daily SAR/INVALID SAR/
    // SAR 2 stepper only needs a reference low and a start date, nothing
    // about the label has to exist in the real trace (same technique
    // already verified for the BAR-SL2-anchored checkpoint lists
    // elsewhere in this table).
    const inst: WtfInstance = {
      family: "TZ BUY 2",
      letter: "_shadow",
      formationDate: wtfDays[0].date,
      endDate: anchorDate,
      endEvent: "BAR SL2(_shadow)",
      endPrice: anchorLow,
    };
    const result = postBarSl2Race(dtfDays, wtfTrace, inst);
    if (result === null) return;
    sarCycles.push({ anchor, checkpoints: result.checkpoints });
    // Checking raceTriggeredDate alone, not outcome === "RACE_TRIGGERED"
    // -- see primeTrend.ts's own postBarSl2Race, where SAR 2 no longer
    // ends the loop, so outcome can no longer be "RACE_TRIGGERED" by the
    // time this function returns; raceTriggeredDate is the only field
    // that still correctly records the FIRST SAR 2's own date.
    if (result.raceTriggeredDate !== null) {
      if (freezeDate === null || result.raceTriggeredDate < freezeDate) freezeDate = result.raceTriggeredDate;
      if (anchor === "BAR SL2") barSl2FreezeDate = result.raceTriggeredDate;
    }
  };

  let refHigh = formationHigh;
  let refLow = formationLow;
  let bar2: { refHigh: number; refLow: number; slActive: boolean } | null = null;
  let sl: { refHigh: number; refLow: number; sl2: boolean } | null = null;
  let red: RedGate | null = null;
  // Mirrors buy.awaitingBar2SinceRed2: once a RED2 confirms, no FURTHER
  // RED1 can attach until a fresh BAR 2 escalation resets it -- which,
  // for this SAME lineage, never happens again once BAR 2 has already
  // formed once (bar2 is set once and never re-escalates here). So this
  // flips permanently true the first time RED2 confirms, same as the
  // real engine's own lineage can only ever complete ONE RED1->RED2
  // cycle for its one, already-escalated BAR 2. Confirmed real-data
  // (DIXON.NS): only 2025-09-29/2025-10-20's cycle exists -- no second
  // RED1 ever attaches after that RED2 confirms, all the way through
  // this window's own fresh BAR SL/BAR SL2.
  let red2Done = false;

  const startIdx = wtfDays.findIndex((d) => d.date === formationDate);
  if (startIdx === -1) return { wtfEvents, sarCycles, freezeDate, barSl2FreezeDate };

  for (let i = startIdx + 1; i < wtfDays.length; i++) {
    const prev = wtfDays[i - 1];
    const cur = wtfDays[i];

    // BAR 2-tier (unconditional, mirrors evalBar2 running every candle
    // regardless of the BAR1-tier sl state below -- but only while sl
    // itself is still null, same as evalBar2's own early return once
    // lin.sl exists).
    if (sl === null) {
      if (bar2 !== null) {
        if (bar2.slActive) {
          if (cur.l >= prev.l && cur.h > bar2.refHigh && cur.h - bar2.refHigh >= THRESH - EPS && cur.c >= bar2.refHigh) {
            bar2.refHigh = cur.h;
            bar2.refLow = cur.l;
            bar2.slActive = false;
          }
        } else if (cur.l < bar2.refLow) {
          if (isSl(cur, bar2.refLow)) {
            wtfEvents.push({ date: cur.date, label: "BAR 2 SL" });
            bar2.slActive = true;
          } else {
            bar2.refLow = cur.l;
          }
        }
        if (!bar2.slActive && cur.h > bar2.refHigh) bar2.refHigh = cur.h;
      } else if (breaksRef(prev, cur, refHigh)) {
        // This window's own first BAR 2 escalation already has its own
        // date (the caller's bar2Date, from deriveReinterpretedBar2Date)
        // -- not pushed again here.
        bar2 = { refHigh: cur.h, refLow: cur.l, slActive: false };
      }
    }

    // BAR1-tier: once sl exists, EVERYTHING below (bar2's own further
    // tracking above included, via the `sl===null` guard) stops except
    // sl's own HH/LL/SL2 watch -- same as the real engine's permanent
    // branch split on lin.sl.
    if (sl !== null) {
      if (!sl.sl2) {
        if (cur.h > sl.refHigh) sl.refHigh = cur.h;
        if (isSl(cur, sl.refLow)) {
          wtfEvents.push({ date: cur.date, label: "BAR SL2" });
          sl.sl2 = true;
          armSarCycle("BAR SL2", cur.date, cur.l);
          break; // see this function's own scope note above
        } else if (cur.l < sl.refLow) {
          sl.refLow = cur.l;
        }
      }
      continue;
    }
    if (isSl(cur, refLow)) {
      wtfEvents.push({ date: cur.date, label: "BAR SL" });
      sl = { refHigh: cur.h, refLow: cur.l, sl2: false };
      // Same as the real engine's own `continue` the instant lin.sl is
      // created this candle -- no RED1 check below for this same week.
      continue;
    }
    if (cur.l < refLow) refLow = cur.l;

    // Top-level RED1/RED2 -- only reached on a candle that did NOT just
    // create sl above (see the continue), only before red2Done, and
    // only once this lineage has escalated to BAR 2. Confirmed real-data
    // (DIXON.NS, A.6 window): "ONLY BAR had formed before this RED1 --
    // RED1-RED2 is only possible once BAR-BAR 2 ('BAR ENTRY' is BAR 2's
    // own DTF-side name) has confirmed", already coded for the real
    // engine's own lineages (tzEngineWtf.ts: "RED1-RED2 will not be
    // required to be tracked if only BAR 1 has formed and SL'd. RED1-RED2
    // will form once BAR 1-BAR 2 is completed") -- a bare, never-escalated
    // BAR has no RED1-RED2 concept of its own at all.
    if (bar2 !== null && !red2Done) {
      if (red === null) {
        if (isRed1Shape(prev, cur)) {
          red = new RedGate(cur.h, cur.l);
          wtfEvents.push({ date: cur.date, label: "RED1" });
        }
      } else {
        const outcome = stepRed(red, prev, cur);
        if (outcome === "invalid") {
          red = null;
          wtfEvents.push({ date: cur.date, label: "INVALID RED1" });
        } else if (outcome === "confirmed") {
          wtfEvents.push({ date: cur.date, label: "RED2" });
          red = null;
          red2Done = true;
          armSarCycle("RED2", cur.date, cur.l);
        }
      }
    }
  }

  return { wtfEvents, sarCycles, freezeDate, barSl2FreezeDate };
}

// NOTE on every letter named below ("B", "C", "B.3", ...): these are the
// raw engine's own internal bookkeeping ids (see tzEngineWtf.ts's own
// branchLabel), assigned the moment its theory-incomplete spawn rule
// fires (BAR SL2 confirmed -- never checks whether its own SAR 2 ever
// arrived). This whole function exists because that stamp is wrong: the
// letter carries NO theoretical standing of its own. A comment that
// says "letter B's own BAR SL2" is naming which internal object a real
// date came from -- not asserting a "B lineage" exists. Every event
// under such a letter, for as long as misclassifiedLetters says so
// below, is the ORIGINAL (governing) lineage's own continuing price
// action, mislabeled by this bookkeeping bug.
function findReinterpretedWindows(
  wtfDays: Day[],
  dtfDays: Day[],
  stage1ActiveAtFor: (letter: string) => (date: string) => boolean
): {
  windows: TarTbarWindow[];
  misclassifiedLetters: { letter: string; sinceDate: string; untilDate: string | null }[];
  invalidRearWindows: { letter: string; sinceDate: string; untilDate: string | null }[];
  hiddenPassthroughEvents: { date: string; label: string }[];
  hiddenRed2SarCheckpoints: { letter: string; date: string; label: string; price: number; level?: number; red2Date: string }[];
  firstSarByGroup: { letter: string; red2Date: string; firstSarDate: string }[];
  everEscalatedDates: Map<string, string[]>;
  letterLineageConcludedWindows: { letter: string; sinceDate: string; untilDate: string | null }[];
  barSl2SarCheckpoints: { letter: string; barSl2Label: string; barSl2Date: string; date: string; label: string; price: number; level?: number }[];
  wtfRed2Dates: { letter: string; date: string }[];
} {
  const barSl2BackendLog: { label: string; date: string; low: number }[] = [];
  const hiddenEventLog: HiddenEventLogEntry[] = [];
  // Per the user's own rule: "Once Prime trend is active, BAR THEORY
  // will not maintain separate letter scheme" -- dtfDays is already a
  // parameter here but was never threaded through, so this function's
  // own letter/RED2 bookkeeping (hiddenRed2SarCheckpoints, among others)
  // came from the SAME kind of DTF-unaware trace already found and
  // fixed once in findWindows -- confirmed real-data (ICICIBANK.NS):
  // this is exactly why governingRed2For("A", ...) found no RED2 at all
  // for letter A's real 2021-11-08 RED2, permanently closing BAR
  // THEORY's own window-eligibility gate for every later BAR under it.
  const wtfTrace = runWtfTrace(wtfDays, barSl2BackendLog, hiddenEventLog, dtfDays);
  const windows: TarTbarWindow[] = [];

  // Per-letter "ever reached a real DTF escalation" dates -- Stage 2's
  // own BAR ENTRY/PBAR ENTRY. Used to gate the RED2-anchored SAR
  // mechanism below: per the user's own rule, "SAR followed by SAR 2
  // after RED2 will not be recorded unless a DTF PRIME TREND is
  // active." NOT a point-in-time "currently open" check -- per the
  // user's own correction (DIXON.NS, RED2(A) 2022-01-24): that RED2's
  // first SAR (2022-02-18) fires 6 months after letter A's last Stage 2
  // BAR ENTRY closed (2021-08-23), so a snapshot-active reading wrongly
  // drops it; "OLD WAS CORRECT" -- it should show. The real rule is
  // cumulative: once a letter has EVER shown a genuine DTF escalation
  // (Stage 2, or BAR THEORY's own TAR ENTRY -- an equally real
  // escalated position, just a different track), every LATER RED2 for
  // that letter is licensed for good, regardless of whether that
  // escalation is still open. Confirmed still correctly excludes the
  // original BSE.NS 2017 example: RED2(19/06/17)'s own first SAR
  // (2017-06-27) fires with NEITHER Stage 2 NOR any BAR-theory TAR ENTRY
  // ever having happened yet for that letter, at any point in its
  // history up to then -- bare Stage 1 TZ BUY alone (05/06/17-06/06/17)
  // still does not count. BAR-theory's own TAR ENTRY dates are folded in
  // via `everEscalatedDates` below (set by the caller once `results` is
  // known -- computed too late in the pipeline to read directly here;
  // see this function's own call site).
  const everEscalatedDates = new Map<string, string[]>();
  function addEverEscalated(letter: string, date: string) {
    const list = everEscalatedDates.get(letter);
    if (list) list.push(date);
    else everEscalatedDates.set(letter, [date]);
  }
  for (const r of computePrimeTrend(wtfDays, dtfDays)) {
    if (r.side !== "BAR ENTRY" && r.side !== "PBAR ENTRY") continue;
    addEverEscalated(r.letter, r.entryDate);
  }
  // The misclassified sibling letter's ENTIRE downstream existence is
  // noise, not just its own "TZ GREEN(" tier -- confirmed real-data
  // (DIXON.NS): the raw engine keeps running its own unmodified ladder
  // on top of the misclassified letter regardless (RED(B), TZ BUY(B),
  // TZ BUY SL(B), TZ BUY 2(B), and eventually a genuine-looking
  // "BAR(B.1)" of its own), but since BAR SL2(A.2)'s own SAR cycle
  // still has never received a real SAR 2 confirmation (only a fresh
  // SAR re-arming "for BAR SL2 09/05/22", not a decisive SAR 2), every
  // bit of that downstream ladder -- B.1's own later "BAR(" included --
  // stays noise too, fully subsumed by the reinterpreted window already
  // continuing (A.6 here). Reported so `computeTarTbar` can drop any
  // raw-trace window for this letter from the spawn date onward, so it
  // is never ALSO counted as a second, genuine, parallel family.
  const misclassifiedLetters: { letter: string; sinceDate: string; untilDate: string | null }[] = [];

  // REAR is gated EXACTLY the same way a brand-new top-level "TZ GREEN"
  // is: forming above a BAR 2's own reference high requires not just that
  // BAR SL2 to have fired, but for its own SAR-SAR2 cycle to have
  // DECISIVELY CONFIRMED SAR 2 -- the raw WTF engine's own rule ("REAR
  // only occurs once this lineage has confirmed genuine BAR SL2") is a
  // necessary but not sufficient condition on its own. Confirmed
  // real-data (DIXON.NS): REAR(B)/REAR 2(B)/REAR 2 SL(B)/REAR SL(B)
  // (2025-09-01 through 2025-09-29) all fire off BAR SL2(B.3)'s own
  // 2025-06-16 reference high, but that SAME BAR SL2's SAR 2 does not
  // confirm until 2025-12-26 -- so none of that REAR vocabulary was ever
  // real; it is nothing but the SAME still-open BAR 2 making a new high
  // (BAR 2 HH), same as price breaking out before a validated BAR SL2
  // never licenses a fresh top-level lineage either. Reported the same
  // {letter, sinceDate, untilDate} shape as `misclassifiedLetters` so a
  // caller can drop any REAR-family text for this letter in this range.
  const invalidRearWindows: { letter: string; sinceDate: string; untilDate: string | null }[] = [];

  // Backend-true confirmations (barSl2BackendLog), NOT a regex over the
  // visible trace text -- a BAR SL2 that fires for a sub-lineage born
  // while its own branch is dormant never reaches visible output at all
  // (confirmed real-data, DIXON.NS branch B's own silent B.3: SL2 fired
  // 2025-06-16 with nothing shown), yet it is exactly the event this
  // misclassification detection has to see.
  const barSl2Events: { letter: string; label: string; date: string; low: number }[] = barSl2BackendLog.map(
    (e) => ({ letter: e.label.split(".")[0], label: e.label, date: e.date, low: e.low })
  );

  // A letter can have MULTIPLE BAR SL2 events over its history (DIXON.NS,
  // letter A: 2022-05-09 and 2025-06-16) -- the loop below processes each
  // one's own misclassification regime independently. Without this
  // ownership check, an EARLIER group whose own sar2Date is still
  // null/unconfirmed (DIXON.NS's own BAR SL2(A.2) 2022-05-09, never
  // confirming in isolation) keeps scanning indefinitely and so ALSO
  // claims a spawn that a LATER, chronologically closer BAR SL2
  // (2025-06-16) independently claims too -- confirmed real-data bug
  // (DIXON.NS): "TZ GREEN(B)" 2025-06-30 was being reinterpreted TWICE,
  // once under each group, producing two separate TarTbarWindow entries
  // ("A.6" and "A.9") for the IDENTICAL underlying price action, each
  // simulating and emitting its own BAR THEORY output independently -- a
  // genuine double-count (one of them, A.9, even escalated into a BAR
  // ENTRY its own correctly-bounded sibling A.6 does not).
  //
  // `owningSl2DateForLetter` resolves this: for a given letter and date,
  // the OWNING group is ALWAYS the LATEST BAR SL2 strictly before that
  // date, period -- NEVER an earlier one, even if that earlier one's own
  // direct race is still "OPEN" (undecided, not yet "never confirms").
  // Per the user's own explicit rule: "Once the SAR 2 is confirmed AFTER
  // the BAR SL 2, it means race with new lineage and REAR will start" --
  // the LATEST BAR SL2's own SAR 2 confirming is a TERMINAL event for the
  // WHOLE lineage, not merely a reason to fall back to an older,
  // still-undecided race. Once that latest group's own SAR 2 confirms,
  // NOBODY owns any later date any more (returns null) -- this is NOT
  // "ownership reverting to the next-most-recent unresolved group"; a
  // date past the latest group's own resolution belongs to whatever the
  // raw engine legitimately does next (a genuinely new, independent
  // lineage), never back to history. Confirmed real-data (DIXON.NS):
  // BAR SL2(A.1) 2025-06-16's own DIRECT race (computed in total
  // isolation, ignoring BAR SL2(A.2) 2022-05-09 entirely) decisively
  // confirms SAR 2 2025-12-30 -- "TZ GREEN(B)" 2026-02-02, AFTER that,
  // must NOT be reinterpreted as a continuing "BAR" under EITHER group
  // (even though BAR SL2(A.2)'s own race is still "OPEN", undecided,
  // not "never confirms") -- it is the start of a genuinely new,
  // independent lineage instead, exactly as the user's own earlier
  // real-data confirmation already established ("[the next lineage] was
  // activated for the 1st time as on 02/02/26").
  const sar2DateBySl2Label = new Map<string, string | null>();
  // The same BAR-SL2-anchored SAR ladder results, exposed for display --
  // see computeTarTbar's own `barSl2SarCheckpoints` field.
  const barSl2SarCheckpoints: { letter: string; barSl2Label: string; barSl2Date: string; date: string; label: string; price: number; level?: number }[] = [];
  for (const sl2 of barSl2Events) {
    const inst: WtfInstance = {
      family: "TZ BUY 2",
      letter: sl2.letter,
      formationDate: wtfDays[0].date,
      endDate: sl2.date,
      endEvent: `BAR SL2(${sl2.label})`,
      endPrice: sl2.low,
    };
    const r = postBarSl2Race(dtfDays, wtfTrace, inst, stage1ActiveAtFor(sl2.letter));
    // raceTriggeredDate alone -- see the other call sites' own comment.
    // Keyed by label AND date: a label can recur (WOCKPHARMA: BAR SL2(A.1)
    // 15/02/2010 and a hidden BAR SL2(A.1) 02/01/2012) and the later one must
    // not overwrite the earlier one's SAR 2.
    sar2DateBySl2Label.set(`${sl2.label}|${sl2.date}`, r !== null ? r.raceTriggeredDate : null);
    if (r !== null) {
      for (const c of r.checkpoints) {
        barSl2SarCheckpoints.push({ letter: sl2.letter, barSl2Label: sl2.label, barSl2Date: sl2.date, date: c.date, label: c.label, price: c.price, level: c.level });
      }
    }
  }
  // A later BAR SL2 for the SAME letter only ever supersedes an earlier
  // one's own governance if a GENUINE reengagement (a REAR-family event,
  // or a fresh "TZ BUY 2(letter)" Stage 1 restart) actually happened in
  // between -- per the user's own rule ("BAR SL 2 has occurred still you
  // are showing another BAR SL 2 without any active new lineage or
  // REAR... after BAR SL2 only race can start") -- see
  // letterLineageConcludedWindows' own comment for the real-data
  // confirmation. Shared here so BOTH `owningSl2DateForLetter` (a
  // SIBLING letter's own misclassified-spawn ownership) and
  // letterLineageConcludedWindows (this SAME letter's own raw-ladder
  // noise) agree on exactly which BAR SL2 is real and which is noise --
  // confirmed real-data (DIXON.NS): BAR SL2(A.2) 2022-05-09's own race
  // never resolves in isolation, but REAR(A) 2023-12-11 genuinely
  // reengages before BAR SL2(A.1) 2025-06-16 forms, so that one legitimately
  // supersedes it; without a REAR/restart check here too, a future
  // dataset where the SAME pattern plays out with NO such reengagement
  // would have let a noise-born later BAR SL2 silently transfer sibling
  // ownership the same way MAZDOCK.NS's own raw ladder noise was.
  function hasLegitimateReengagement(letter: string, fromExclusive: string, toExclusive: string): boolean {
    const rearPattern = new RegExp(`^REAR(?: RE-ENTER)?(?: 2)?(?: SL)?\\(${letter}\\)$`);
    const restartPattern = new RegExp(`^TZ BUY 2\\(${letter}\\)$`);
    for (const entry of wtfTrace) {
      if (entry.day.date <= fromExclusive) continue;
      if (entry.day.date >= toExclusive) break;
      if (entry.events.some((e) => rearPattern.test(e) || restartPattern.test(e))) return true;
    }
    return false;
  }
  // Per the user's own rule (2026-12-03): after a BAR SL 2, a fresh WTF
  // BAR -> BAR 2 means that BAR SL 2 can no longer give SAR / SAR 2 -- "new
  // BAR SL 2 - SAR - SAR 2 will be required for the cycle to end". So a
  // later BAR SL 2 takes over from it. Confirmed real-data (WOCKPHARMA,
  // letter A): hidden BAR SL2(A.1) 02/01/2012 never gets SAR 2; BAR 2(A.3)
  // 25/06/2012 ends it; BAR SL2(A.3) 29/07/2013 -> SAR 2 06/08/2013 starts
  // the race, so TZ GREEN(B) 12/08/2013 is a genuine new cycle.
  function barSl2KilledByBar2(letter: string, fromExclusive: string, toExclusive: string): boolean {
    const bar2 = new RegExp(`^BAR 2\\(${letter}(?:\\.\\d+)?\\)$`);
    for (const entry of wtfTrace) {
      if (entry.day.date <= fromExclusive) continue;
      if (entry.day.date >= toExclusive) break;
      if (entry.events.some((e) => bar2.test(e))) return true;
    }
    return hiddenEventLog.some((h) => h.event === "BAR 2" && h.letter === letter && h.date > fromExclusive && h.date < toExclusive);
  }
  function owningSl2DateForLetter(letter: string, date: string): string | null {
    const relevant = barSl2Events
      .filter((s) => s.letter === letter && s.date < date)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    if (relevant.length === 0) return null;
    let governor = relevant[0];
    for (let i = 1; i < relevant.length; i++) {
      const candidate = relevant[i];
      // Measured from the governor's own FORMATION date, not whether its
      // own isolated race ever resolved -- that race can stay "OPEN"
      // (genuinely undecided in isolation) forever, precisely because a
      // later, genuinely reengaged structure took over; waiting for it
      // to "conclude" first would mean it never can. Confirmed real-data
      // (DIXON.NS): BAR SL2(A.2) 2022-05-09's own isolated race stays
      // OPEN indefinitely, yet REAR(A) 2023-12-11 is a real, legitimate
      // reengagement and BAR SL2(A.1) 2025-06-16 (whose OWN direct race
      // DOES resolve) must still supersede it.
      if (hasLegitimateReengagement(letter, governor.date, candidate.date) || barSl2KilledByBar2(letter, governor.date, candidate.date)) {
        governor = candidate;
      }
    }
    const sar2 = sar2DateBySl2Label.get(`${governor.label}|${governor.date}`) ?? null;
    const stillActive = sar2 === null || sar2 > date;
    return stillActive ? governor.date : null;
  }

  // Per the user's own rule: "Once the SAR 2 is confirmed AFTER the BAR
  // SL 2, it means race with new lineage and REAR will start... You are
  // still forming the BAR [and] generated RED1-RED2 after bare BAR" --
  // and, explicitly, that a LATER same-letter BAR SL2 does NOT by itself
  // end this: "BAR SL 2 has occurred still you are showing another BAR
  // SL 2 without any active new lineage or REAR. It is clearly coded
  // that after BAR SL2 only race can start." `owningSl2DateForLetter`
  // above already governs this for a SIBLING letter's own misclassified
  // spawn (DIXON.NS) -- but the GOVERNING letter's own TOP-LEVEL
  // RED1/RED2/BAR/BAR2 tracker (tzEngineWtf.ts's own buy.red1/buy.red2,
  // wholly independent of any specific BAR lineage's own pid) has NO
  // concept of this rule at all -- confirmed real-data (MAZDOCK.NS,
  // letter A): BAR SL2(A.1) 2026-01-19's own SAR 2 confirms 2026-02-24,
  // yet the raw engine keeps producing RED1(A) -> RED2(A) -> BAR(A.7) ->
  // BAR 2(A.7) -> ... -> BAR SL2(A.7) indefinitely afterward, off the
  // SAME now-concluded buy object, with no REAR and no fresh Stage 1
  // restart anywhere in between -- that whole chain is noise too, its
  // own eventual BAR SL2 included, not a legitimate reopening just
  // because SOME later BAR SL2 event exists. Per the SAME "zero output,
  // not even backend" convention every other invalidated structure in
  // this file already gets: once a letter's OWN latest BAR SL2 has its
  // SAR 2 confirmed, that letter's entire RED1/RED2/BAR-family
  // vocabulary (the SAME BAR_VOCAB_PASSTHROUGH set a misclassified
  // SIBLING's own downstream existence already passes through as real
  // price action) is noise until a GENUINE reengagement -- a REAR-family
  // event (REAR-family text is deliberately never itself suppressed --
  // per the user's own words, REAR is exactly what SHOULD start once the
  // race begins) or a fresh Stage 1 restart ("TZ BUY 2(letter)" forming
  // again, a wholly new escalation) -- actually occurs for this SAME
  // letter. A later BAR SL2 with no such reengagement before it is
  // skipped over entirely, folded into the SAME still-open noise window,
  // not treated as a fresh boundary.
  const letterLineageConcludedWindows: { letter: string; sinceDate: string; untilDate: string | null }[] = [];
  {
    const sl2ByLetter = new Map<string, { date: string; sar2Date: string | null }[]>();
    for (const sl2 of barSl2Events) {
      const sar2 = sar2DateBySl2Label.get(`${sl2.label}|${sl2.date}`) ?? null;
      const list = sl2ByLetter.get(sl2.letter);
      if (list) list.push({ date: sl2.date, sar2Date: sar2 });
      else sl2ByLetter.set(sl2.letter, [{ date: sl2.date, sar2Date: sar2 }]);
    }
    for (const [letter, list] of sl2ByLetter) {
      list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      let i = 0;
      while (i < list.length) {
        const cur = list[i];
        if (cur.sar2Date === null) {
          i += 1;
          continue;
        }
        let until: string | null = null;
        let nextIdx = -1;
        for (let j = i + 1; j < list.length; j++) {
          if (hasLegitimateReengagement(letter, cur.sar2Date, list[j].date)) {
            until = list[j].date;
            nextIdx = j;
            break;
          }
        }
        // The halt ends at the reengagement itself (REAR / a fresh TZ BUY 2
        // of this letter) -- REAR won the race, so this letter's own events
        // after it are real again. Confirmed real-data (WOCKPHARMA, letter
        // A): SAR 2 23/02/2010 -> REAR(A) 16/08/2010 -> REAR 2 06/09/2010 ->
        // TZ BUY(A) 01/10/2010; RED1/RED2/BAR(A.1) of 2011 are real.
        {
          const rearPattern = new RegExp(`^REAR(?: RE-ENTER)?(?: 2)?\\(${letter}\\)$`);
          const restartPattern = new RegExp(`^TZ BUY 2\\(${letter}\\)$`);
          for (const entry of wtfTrace) {
            if (entry.day.date <= cur.sar2Date) continue;
            if (until !== null && entry.day.date >= until) break;
            if (entry.events.some((e) => rearPattern.test(e) || restartPattern.test(e))) {
              until = entry.day.date;
              break;
            }
          }
        }
        // Per the user's own rule (2026-12-07): after BAR SL 2 -> SAR -> SAR
        // 2 the cycle is only halted (REAR is still possible); it is
        // completely terminated once its own TZ GREEN SL triggers. From
        // that TZ GREEN SL on, the letter is free and its next TZ GREEN is
        // a genuinely new cycle of the same letter. Confirmed real-data
        // (WOCKPHARMA, letter A): SAR 2 24/06/2008, TZ BUY 2 SL(A)
        // 06/10/2008, TZ GREEN SL(A) 27/10/2008, TZ GREEN(A) 01/12/2008.
        {
          const greenSl = new RegExp(`^TZ GREEN SL\\((?:[A-Z]+/)*${letter}(?:/[A-Z]+)*\\)$`);
          for (const entry of wtfTrace) {
            if (entry.day.date <= cur.sar2Date) continue;
            if (until !== null && entry.day.date >= until) break;
            if (entry.events.some((e) => greenSl.test(e))) {
              until = entry.day.date;
              break;
            }
          }
        }
        letterLineageConcludedWindows.push({ letter, sinceDate: cur.sar2Date, untilDate: until });
        i = nextIdx === -1 ? list.length : nextIdx;
      }
    }
  }

  for (const sl2 of barSl2Events) {
    const inst: WtfInstance = {
      family: "TZ BUY 2",
      letter: sl2.letter,
      formationDate: wtfDays[0].date,
      endDate: sl2.date,
      endEvent: `BAR SL2(${sl2.label})`,
      endPrice: sl2.low,
    };
    const sarResult = postBarSl2Race(dtfDays, wtfTrace, inst, stage1ActiveAtFor(sl2.letter));
    if (sarResult === null) continue;

    // NOT just the first sibling spawn -- for as long as THIS SAME BAR
    // SL2's own SAR cycle has never decisively confirmed SAR 2 (never,
    // for DIXON.NS's own BAR SL2(A.2)), EVERY subsequent "TZ GREEN(
    // newLetter)" is an equally fresh misclassification, not only the
    // very first one. Confirmed real-data (DIXON.NS): the raw trace
    // spawns letter B on 2022-05-30 (the one `reinterpretPostBarSl2Spawn`
    // itself checks), but then ALSO spawns an orphaned, one-week-only
    // letter C on 2023-05-15 while letter B's own (equally misclassified)
    // structure is still alive -- both are noise, both get folded into
    // the same continuing `sl2.letter` lineage.
    // raceTriggeredDate alone -- see the other call sites' own comment.
    const sar2Date = sarResult.raceTriggeredDate;

    // REAR-gating check (see invalidRearWindows' own comment above) --
    // deliberately independent of `reinterp`/`shouldBeBar` below, which
    // only governs whether a NEW sibling letter's spawn is noise. REAR
    // forms directly under THIS SAME `sl2.letter`, no new letter
    // involved, so it needs its own, simpler check: any REAR-family text
    // for `sl2.letter`, strictly after this BAR SL2, on a date THIS
    // GROUP actually owns (see `owningSl2DateForLetter`'s own comment --
    // skips rather than breaks, since ownership can revert back to this
    // same group later), is invalid.
    const rearPattern = new RegExp(`^REAR(?: RE-ENTER)?(?: 2)?(?: SL)?\\(${sl2.letter}\\)$`);
    let firstInvalidRear: string | null = null;
    for (const entry of wtfTrace) {
      if (entry.day.date <= sl2.date) continue;
      if (sar2Date !== null && entry.day.date >= sar2Date) break;
      if (owningSl2DateForLetter(sl2.letter, entry.day.date) !== sl2.date) continue;
      if (firstInvalidRear === null && entry.events.some((e) => rearPattern.test(e))) {
        firstInvalidRear = entry.day.date;
      }
    }
    if (firstInvalidRear !== null) {
      invalidRearWindows.push({ letter: sl2.letter, sinceDate: firstInvalidRear, untilDate: sar2Date ?? null });
    }

    const reinterp = reinterpretPostBarSl2Spawn(wtfTrace, inst, sarResult);
    if (reinterp === null || !reinterp.shouldBeBar) continue;

    const allSpawns: { date: string; letter: string }[] = [];
    for (let ti = 0; ti < wtfTrace.length; ti++) {
      const entry = wtfTrace[ti];
      if (entry.day.date <= sl2.date) continue;
      for (const e of entry.events) {
        const m = /^TZ GREEN\(([A-Z]+)\)$/.exec(e);
        if (m === null || m[1] === sl2.letter || owningSl2DateForLetter(sl2.letter, entry.day.date) !== sl2.date) continue;
        // Unconditional, regardless of sar2Date or how much the new
        // letter goes on to look like a genuinely separate, sustained
        // structure (its own HH, further reforms, escalations) -- per
        // the user's own rule: "New lineage does not start if SAR 2 is
        // not confirmed below BAR SL 2." An earlier version of this
        // check exempted a "sustained" spawn (one that keeps showing
        // further events) when sar2Date was null, reasoning that an
        // unbounded scan would otherwise sweep in every future reuse of
        // every letter forever -- but that exemption is wrong: the raw
        // engine keeps running its own ordinary ladder on a
        // misclassified letter regardless (TZ GREEN HH, RED, TZ BUY,
        // etc.), so "keeps showing events" is not actually evidence of
        // a genuine lineage; it is what EVERY misclassified spawn looks
        // like too. Confirmed real-data (PAYTM.NS): BAR SL2(A.2)
        // 2026-03-09 never confirms SAR 2 (SAR fires 2026-03-30, but
        // decisively fails to confirm) -- TZ GREEN(B) 2026-04-06 still
        // goes on to show RED(B)/TZ BUY(B)/etc. for months, exactly
        // like a real lineage, but per the user's rule it is still
        // noise, reinterpreted as a continuing "BAR" on lineage A.
        // Confirmed this also correctly extends DIXON.NS's own BAR
        // SL2(B.3) 2025-06-16 regime (which, per the historicalFloor
        // ordering fix elsewhere in this session, no longer confirms
        // SAR 2 at all within the given data -- sar2Date permanently
        // null) to its own later letter-C reuses (2026-02-02,
        // 2026-04-06), previously wrongly exempted for "continuing".
        allSpawns.push({ date: entry.day.date, letter: m[1] });
      }
    }

    let maxSub = 0;
    for (const entry of wtfTrace) {
      for (const e of entry.events) {
        const bm = /^BAR\(([^)]+)\)$/.exec(e);
        if (bm && bm[1].split(".")[0] === sl2.letter) {
          const n = parseInt(bm[1].split(".")[1] ?? "0", 10);
          if (n > maxSub) maxSub = n;
        }
      }
    }

    // Tracks whether the lineage currently has an open reinterpreted
    // window as each spawn is processed in chronological order -- a
    // spawn landing while the PRIOR reinterpreted window is still alive
    // is not a fresh formation at all (there is no room for one; the
    // existing window just keeps continuing through it), only noise to
    // suppress. Confirmed real-data (DIXON.NS): the orphaned, one-week
    // "TZ GREEN(C)" on 2023-05-15 lands while A.6 (formed 2023-02-27) is
    // still alive -- it produces no window of its own at all, not even
    // an open-ended one; A.6 keeps running uninterrupted (its own BAR 2
    // then confirms a week later, 2023-05-22, per deriveReinterpretedBar2Date).
    let openWindowEndDate: string | null | undefined = undefined; // undefined = no window yet
    // True right after a spawn's own synthetic continuation
    // (simulateBarLadderContinuation) reaches a FRESH BAR SL2 of its own
    // that never confirms SAR 2 -- as opposed to never reaching a fresh
    // BAR SL2 at all (still genuinely, indefinitely open). In that case
    // the chain is NOT "still open" in the sense that blocks the next
    // spawn from getting its own window: per the user's own rule, this
    // one failed exactly the same way the FIRST one did, so the NEXT
    // raw sibling spawn deserves its own fresh postBarSl2Race/
    // reinterpretPostBarSl2Spawn-equivalent treatment (its own
    // spawnFormations/window/continuation), not a one-day noise-only
    // suppression -- see this loop's own `simulateBarLadderContinuation`
    // branch below, and tarTbar.ts's module comment on scoping this to
    // "one level" (the gap this flag closes). Consumed (reset to false)
    // the moment the next spawn is processed, whether or not it ends up
    // using this path.
    let chainAwaitingFreshSpawn = false;

    for (const spawn of allSpawns) {
      const priorWindowStillOpen =
        !chainAwaitingFreshSpawn &&
        (openWindowEndDate === null || (openWindowEndDate !== undefined && spawn.date <= openWindowEndDate));
      chainAwaitingFreshSpawn = false;
      // An orphaned spawn with no window of its own (priorWindowStillOpen)
      // bounds its own suppression to just this one date -- confirmed
      // real-data bug (DIXON.NS): without this bound, the raw engine's
      // UNRELATED, much-later reuse of the same letter (TZ GREEN(C) in
      // 2025 and 2026, completely disconnected from this 2023 episode)
      // was wrongly suppressed forever by an open-ended rule meant only
      // for a letter that genuinely keeps continuing the misclassified
      // structure (like letter B here, which never resolves at all).
      //
      // Otherwise, the bound is `sar2Date` when it is a real, finite date
      // (not null): once THIS BAR SL2's own SAR cycle decisively confirms
      // SAR 2, the misclassification regime it governs is OVER -- any
      // LATER reuse of this exact same letter (which letter-recycling
      // makes inevitable over a long enough dataset) belongs to whatever
      // the raw engine legitimately does next, not to this chain.
      // Confirmed real-data bug (DIXON.NS): BAR SL2(B.3)'s own SAR 2
      // confirms 2025-12-26, so an open-ended suppression of every future
      // "letter C" wrongly also swallowed an unrelated branch's own
      // genuine reuse of letter C starting 2026-02-02.
      misclassifiedLetters.push({ letter: spawn.letter, sinceDate: spawn.date, untilDate: priorWindowStillOpen ? spawn.date : sar2Date });
      if (priorWindowStillOpen) {
        continue; // prior window still open (or not yet ended) at this spawn's date -- noise only
      }

      // Every "TZ GREEN(spawn.letter)"/"TZ GREEN SL(spawn.letter)" from
      // this spawn onward is a reinterpreted BAR/BAR SL reform
      // continuing `sl2.letter`'s own lineage -- same two-tier window
      // logic as findWindows above, just reading a different pair of
      // event-name patterns. Each explicit "TZ GREEN SL(" already ends one
      // leg and the very next "TZ GREEN(" of the same letter is read as
      // the next leg, regardless of whether the raw engine's own pid
      // churned underneath (an SL frees that id, and the very next
      // candle's reform can get the SAME id straight back) -- confirmed
      // real-data (DIXON.NS letter B itself): 2022-05-30/06-13, 06-27/
      // 2023-01-23, 02-27 is read as ONE continuing reinterpreted chain,
      // exactly as already verified against real price action, even
      // though the raw engine's own id bookkeeping underneath may not be
      // one continuous pid end to end.
      //
      // What DOES need bounding is ownership (see
      // `owningSl2DateForLetter`'s own comment): once THIS SAME BAR SL2's
      // own SAR cycle has decisively confirmed SAR 2, OR ownership has
      // passed to a different (chronologically closer) BAR SL2 for this
      // same letter, the reinterpretation regime THIS group governs is
      // OVER for that date -- any letter-reuse there (even of
      // `spawn.letter` itself) belongs to whatever the raw engine
      // legitimately does next, not to this chain. `continue`, not
      // `break`: ownership can revert back to this same group on a LATER
      // date once an intervening group's own regime concludes (see that
      // same comment), so a later entry in this scan may belong to this
      // group again even after an earlier one did not. Confirmed
      // real-data bug (DIXON.NS): without this check, the 2025-06-30
      // TZ GREEN(C) window kept scanning straight through SAR 2's own
      // 2025-12-26 confirmation and wrongly swallowed an unrelated LATER
      // branch's own reuse of letter "C" on 2026-02-02 as if it were the
      // same window still continuing.
      const spawnFormMatch = new RegExp(`^TZ GREEN\\(${spawn.letter}\\)$`);
      const spawnSlMatch = new RegExp(`^TZ GREEN SL\\(${spawn.letter}\\)$`);
      const spawnFormations: { date: string; formationHigh: number; formationLow: number }[] = [];
      const spawnSls: { date: string }[] = [];
      for (const entry of wtfTrace) {
        if (entry.day.date < spawn.date) continue;
        if (sar2Date !== null && entry.day.date >= sar2Date) break;
        if (owningSl2DateForLetter(sl2.letter, entry.day.date) !== sl2.date) continue;
        for (const e of entry.events) {
          if (spawnFormMatch.test(e)) spawnFormations.push({ date: entry.day.date, formationHigh: entry.day.h, formationLow: entry.day.l });
          if (spawnSlMatch.test(e)) spawnSls.push({ date: entry.day.date });
        }
      }

      for (let i = 0; i < spawnFormations.length; i++) {
        const f = spawnFormations[i];
        const nextFormation = spawnFormations[i + 1] ?? null;
        const matchingSl = spawnSls.find((sl) => sl.date > f.date && (nextFormation === null || sl.date < nextFormation.date));
        const subLabel = `${sl2.letter}.${maxSub + 1}`;
        maxSub += 1;
        const windowEndDate = matchingSl?.date ?? nextFormation?.date ?? null;
        const bar2Date = deriveReinterpretedBar2Date(wtfDays, f.date, f.formationHigh, windowEndDate);
        if (matchingSl) {
          windows.push({ wtfLabel: subLabel, formationDate: f.date, endDate: matchingSl.date, endReason: "BAR SL", formationHigh: f.formationHigh, bar2Date });
          openWindowEndDate = matchingSl.date;
        } else if (nextFormation) {
          windows.push({ wtfLabel: subLabel, formationDate: f.date, endDate: nextFormation.date, endReason: "new BAR", formationHigh: f.formationHigh, bar2Date });
          openWindowEndDate = nextFormation.date;
        } else {
          // No explicit SL/reform TEXT ends this window -- but that does
          // NOT mean nothing happens to it. The raw engine's own REAR
          // takeover (now correctly voided, see invalidRearWindows) was
          // standing in for this window's OWN BAR 2 continuing to climb;
          // once REAR is out of the picture, this window's BAR1/BAR 2
          // ladder is still live underneath and keeps running on the
          // same weekly candles, same rules, same as every other BAR
          // lineage -- it is simulated directly here rather than left
          // open. See simulateBarLadderContinuation's own comment.
          const continuation = simulateBarLadderContinuation(wtfDays, dtfDays, wtfTrace, f.date, f.formationHigh, f.formationLow);
          if (continuation.freezeDate !== null) {
            windows.push({
              wtfLabel: subLabel,
              formationDate: f.date,
              endDate: continuation.freezeDate,
              endReason: "SAR 2 confirmed",
              formationHigh: f.formationHigh,
              bar2Date,
              continuationEvents: continuation.wtfEvents,
              continuationSar: continuation.sarCycles,
              chainResolutionDate: continuation.barSl2FreezeDate,
            });
            openWindowEndDate = continuation.freezeDate;
          } else {
            // Genuinely unresolved within the available data -- continuation
            // events (if any) are still reported, just with no freeze date.
            windows.push({
              wtfLabel: subLabel,
              formationDate: f.date,
              endDate: null,
              endReason: null,
              formationHigh: f.formationHigh,
              bar2Date,
              continuationEvents: continuation.wtfEvents,
              continuationSar: continuation.sarCycles,
              chainResolutionDate: continuation.barSl2FreezeDate,
            });
            openWindowEndDate = null;
            // Distinguish "genuinely still open, nothing decisive has
            // happened yet" (data ran out, or price just kept climbing)
            // from "this continuation's OWN fresh BAR SL2 fired and
            // failed to confirm SAR 2 either" -- only the latter means
            // the chain failed again THE SAME WAY the original one did,
            // which is exactly when the NEXT raw sibling spawn deserves
            // its own window/continuation rather than one-day noise
            // suppression (see chainAwaitingFreshSpawn's own comment).
            chainAwaitingFreshSpawn = continuation.wtfEvents.some((e) => e.label === "BAR SL2");
          }
        }
      }
    }
  }

  // Chain-resolution fix: a misclassifiedLetters entry whose OWN
  // originating BAR SL2 never confirms SAR 2 in isolation (untilDate:
  // null) is NOT necessarily open forever -- the SAME continuing
  // lineage can re-arm a FRESH BAR SL2 further downstream (either a
  // later real one, already its own barSl2Events entry and thus its
  // own later misclassifiedLetters/window, or a synthetic one found by
  // this SAME window's own simulateBarLadderContinuation), and THAT one
  // confirming SAR 2 is what actually ends the whole chain's provisional
  // status -- not the original 2022 reference price, frozen forever.
  // Confirmed real-data (DIXON.NS): BAR SL2(A.2) 2022-05-09 on its own
  // never confirms SAR 2 (reaches INVALID SAR ENTRY 2023-05-23 and stays
  // there) -- by that reading alone, the misclassifiedLetters entry for
  // the engine's own internal id "B" (the 2022-05-30 spawn this BAR SL2
  // licensed -- see branchLabel's own note: this id has no theoretical
  // standing, it is A's own continuing lineage throughout) would never
  // resolve. But the SAME chain re-arms twice more downstream: BAR
  // SL2(B.3) 2025-06-16 (SAR 2 2025-12-26), then a further fresh BAR SL2
  // 2025-12-08 found only by this window's own continuation simulation
  // (SAR 2 2025-12-30). The chain's TRUE resolution is the LATEST of
  // these -- 2025-12-30 -- not null. Confirmed: "[the second, genuinely
  // independent lineage] has never got activated. [It] was activated
  // for the 1st time as on 02/02/26" (which the engine's own internal
  // bookkeeping assigns to a REUSE of a different internal id, "C", not
  // "B" -- the two are unrelated ids) -- this already produces that
  // either way (nothing spawns between 2025-12-30 and 2026-02-02 in the
  // real data), but leaving id "B"'s own entry open-ended forever is a
  // latent bug: on different price data, where the SAME internal id got
  // reused immediately after the chain's own true resolution, an
  // open-ended untilDate would wrongly keep suppressing it forever.
  for (const entry of misclassifiedLetters) {
    if (entry.untilDate !== null) continue;
    let latest: string | null = null;
    for (const w of windows) {
      // Only a window's own chainResolutionDate (a FRESH BAR SL2's own
      // SAR 2) resolves the chain -- a window's plain `endDate` from a
      // "BAR SL"/"new BAR" text match just marks where THAT window's
      // own text ended, unrelated to whether the lineage's exit is
      // validated.
      const resolution = w.chainResolutionDate;
      if (resolution === null || resolution === undefined) continue;
      if (w.formationDate < entry.sinceDate) continue;
      if (latest === null || resolution > latest) latest = resolution;
    }
    if (latest !== null) entry.untilDate = latest;
  }

  // Promoted from the scratch verification table into a real engine
  // constant: the vocabulary a misclassified letter's own raw ladder
  // keeps producing that is NOT noise -- it is the SAME continuing
  // lineage's own BAR/REAR-theory events, just computed under the wrong
  // bookkeeping label. Confirmed real-data (DIXON.NS): 31/07/23 "BAR"
  // and 16/10/23 "BAR 2" under letter B are real, fresh A-lineage events.
  const BAR_VOCAB_PASSTHROUGH = new Set([
    "BAR", "BAR SL", "BAR SL2", "BAR 2", "BAR 2 SL", "INVALID BAR SL",
    "REAR", "REAR SL", "REAR 2", "REAR 2 SL", "REAR RE-ENTER", "REAR RE-ENTER 2", "REAR RE-ENTER SL", "REAR RE-ENTER 2 SL",
    "RED1", "RED2", "INVALID RED1",
  ]);
  // Backend-true pass-through events a misclassified letter's own
  // formation/escalation produced but that never reached visible
  // output at all (a sub-lineage born while its branch is dormant has
  // its WHOLE existence withheld, not just BAR SL2 -- see
  // hiddenEventLog's own comment in tzEngineWtf.ts). Confirmed
  // real-data (DIXON.NS, the hidden internal sub-lineage "B.3"): BAR 2025-04-15,
  // BAR 2 2025-04-21, RED1 2025-05-05, RED2 2025-05-26, BAR SL
  // 2025-06-09 -- all real, none of it ever shown until this.
  const hiddenPassthroughEvents: { date: string; label: string }[] = [];
  const hiddenCandidates: { letter: string; label: string | null; date: string; event: string }[] = [
    ...hiddenEventLog,
    // BAR SL2 confirmations belong on this SAME pass-through filter --
    // barSl2BackendLog already carries them (used above for the
    // misclassification detection itself), they just were never also
    // checked against BAR_VOCAB_PASSTHROUGH for display. Confirmed
    // real-data (DIXON.NS): BAR SL2(B.3) 2025-06-16 never shown either.
    ...barSl2Events.map((e) => ({ letter: e.letter, label: e.label, date: e.date, event: "BAR SL2" })),
  ];
  for (const e of hiddenCandidates) {
    if (!BAR_VOCAB_PASSTHROUGH.has(e.event)) continue;
    const isMisclassified = misclassifiedLetters.some(
      (m) => m.letter === e.letter && e.date >= m.sinceDate && (m.untilDate === null || e.date <= m.untilDate)
    );
    if (!isMisclassified) continue;
    // Already reached visible output via the ordinary wtfTrace-text
    // route (not everything born under a misclassified letter is
    // bornDormant) -- skip, this only needs to fill in what was
    // entirely withheld.
    const eventText = e.label !== null ? `${e.event}(${e.label})` : `${e.event}(${e.letter})`;
    const traceEntry = wtfTrace.find((t) => t.day.date === e.date);
    if (traceEntry && traceEntry.events.includes(eventText)) continue;
    hiddenPassthroughEvents.push({ date: e.date, label: e.event });
  }

  // EVERY RED2's own DTF SAR checkpoint cycle -- hidden or visible alike
  // -- computed independently of any WtfInstance's own endDate.
  // `computePrimeTrendCheckpoints`/`simulateDtfAll` anchor this watch
  // INSIDE a specific WtfInstance's own tracked window, which ends the
  // moment that instance's OWN unrelated terminal event fires (e.g. a
  // DIFFERENT sub-lineage's "BAR SL2") -- but a RED2's own SAR watch is
  // independent of that: per the user's own rule, "ONLY SAR 2 kills the
  // RED2 SAR tracking for that particular RED2" -- nothing else ends it
  // early, and nothing (short of a fresh BAR 2, the kill-switch below)
  // stops it running past whatever else happens to that letter's WTF
  // structure in the meantime. Confirmed real-data (DIXON.NS, RED2(A)
  // 2022-01-24): the instance itself ends 2022-05-09 (`BAR SL2(A.2)`,
  // an unrelated sub-lineage's own event), but this RED2's own SAR
  // cycle genuinely continues one day further, to its own real SAR 2 on
  // 2022-05-10 -- `computePrimeTrendCheckpoints`'s own instance-bounded
  // version cuts it off the day before, silently losing the real
  // terminal event. This is the SAME postBarSl2Race mechanism
  // hiddenEventLog's own hidden-sub-lineage RED2s already use (one
  // level up: here it covers ALL RED2s for a letter, not just the
  // hidden ones) -- confirmed real-data (DIXON.NS, hidden RED2(B.3)
  // 2025-05-26): 2025-06-03 SAR, 2025-06-04 SAR SL, 2025-06-05 SAR HH,
  // 2025-06-13 SAR (a fresh re-arm, NOT "SAR 2" -- see
  // InvalidSarState.sarSlSinceLastSar's own comment in primeTrend.ts),
  // 2025-06-16 SAR HH + SAR LL, 2025-06-19 SAR 2. postBarSl2Race is the
  // identical mechanism regardless of anchor event (generalized there
  // to accept a "RED2(" endEvent too).
  const hiddenRed2SarCheckpoints: { letter: string; date: string; label: string; price: number; level?: number; red2Date: string }[] = [];
  const firstSarByGroup: { letter: string; red2Date: string; firstSarDate: string }[] = [];
  for (const e of hiddenEventLog) {
    if (e.event !== "RED2") continue;
    // A RED2 that itself forms while this SAME letter's own lineage is
    // "concluded" (see letterLineageConcludedWindows' own comment) is
    // noise -- the raw engine's own top-level tracker producing it at
    // all is the bug this gate exists for; it must not arm a SAR/SAR 2
    // race of its own either. Confirmed real-data (MAZDOCK.NS): RED2(A)
    // 2026-05-11 forms well inside the 2026-02-24..2026-09-15 concluded
    // window (BAR SL2(A.1) 2026-01-19's own SAR 2 already confirmed
    // 2026-02-24) -- without this, its own SAR/SAR 2 race still ran to
    // completion (SAR 2026-06-10, SAR 2 2026-06-11) and, landing on the
    // SAME calendar dates as the legitimate 2026-02-23 group's own tail
    // end, silently merged into it in the displayed ledger as if it
    // were one continuing, genuine ladder.
    if (
      letterLineageConcludedWindows.some(
        (w) => w.letter === e.letter && e.date >= w.sinceDate && (w.untilDate === null || e.date < w.untilDate)
      )
    ) {
      continue;
    }
    // RED1/RED2 are tracked per top-level letter, never a sub-numbered
    // label (unlike BAR/BAR 2) -- `label` is always null here; the
    // letter alone is both this event's identity and its visible-text
    // argument ("RED2(B)"), confirmed via hiddenEventLog's own push site
    // in tzEngineWtf.ts.
    const anchorDay = wtfDays.find((d) => d.date === e.date);
    if (anchorDay === undefined) continue;
    const inst: WtfInstance = {
      family: "TZ BUY 2",
      letter: e.letter,
      formationDate: wtfDays[0].date,
      endDate: e.date,
      endEvent: `RED2(${e.letter})`,
      endPrice: anchorDay.l,
    };
    // A fresh WTF "BAR(" forming for this SAME lineage after this RED2
    // permanently KILLS this RED2's own SAR watch -- not merely pauses
    // it -- regardless of what state the watch is currently in (even
    // mid-INVALID-SAR-ENTRY or waiting to reactivate). The user's own
    // rule: "once a BAR-BAR2 occurs after a RED2, SAR-SAR2 cannot occur
    // below the previous RED2" -- a fresh RED1->RED2 is what re-opens
    // SAR eligibility again, not a continuation of this one. Confirmed
    // real-data (DIXON.NS): RED2(B.3) 2025-03-10's own SAR watch must
    // die at BAR 2(B.3) 2025-04-21 -- without this cap it instead
    // wrongly ran all the way to a SAR 2 on 2025-12-29, through an
    // entire SEPARATE RED1->RED2 cycle (2025-05-05/2025-05-26) that
    // should have taken over SAR-watching duty instead. A bare BAR
    // (tier 1, never escalating) is NOT enough on its own -- confirmed
    // real-data (DIXON.NS): RED2(A) 2022-01-24's own BAR(A) formed but
    // never escalated to BAR 2 before SL'ing, and that SAR watch's own
    // later SAR 2 is genuine, nothing kills it. The fresh BAR 2 itself
    // can be JUST as hidden as the RED2 that unlocked it (same
    // bornDormant withholding -- confirmed real-data, DIXON.NS: BAR
    // 2(B.3) 2025-04-21 never reaches visible wtfTrace text either), so
    // this scan must check hiddenEventLog too, not just the visible
    // trace.
    const freshBar2Pattern = new RegExp(`^BAR 2\\(${e.letter}(?:\\.\\d+)?\\)$`);
    let bar2KillDate: string | null = null;
    for (const entry of wtfTrace) {
      if (entry.day.date <= e.date) continue;
      if (entry.events.some((ev) => freshBar2Pattern.test(ev))) {
        bar2KillDate = entry.day.date;
        break;
      }
    }
    for (const h of hiddenEventLog) {
      if (h.event !== "BAR 2" || h.letter !== e.letter || h.date <= e.date) continue;
      if (bar2KillDate === null || h.date < bar2KillDate) bar2KillDate = h.date;
    }
    // A FRESH RED2 (same letter) forming after this one supersedes it
    // UNCONDITIONALLY, escalated or not -- unlike a fresh BAR 2 (a
    // different, uptrend-continuation signal that does NOT invalidate
    // an already-escalated INVALID SAR/INVALID SAR ENTRY downtrend
    // watch, see escapedBeforeKill below), a fresh RED2 is the SAME
    // kind of signal, just newer, and fully retires the earlier one's
    // own tracking -- including its own reactivation-after-SL watch.
    // Confirmed real-data (BSE.NS): RED2(2024-01-23)'s own INVALID SAR
    // ENTRY (2024-03-26) SL's 2024-07-22 and would otherwise reactivate
    // 2024-09-16 -- but RED2(2024-07-01) already formed in between
    // (independently confirming its OWN SAR 2 on 2024-07-09), so by
    // 2024-09-16 the 2024-01-23 chain is dead, not dormant; that
    // reactivation must never show.
    // Per the user's own rule (2026-12-05): "IF RED 1 - RED 2 - SAR - WTF
    // BAR - WTF BAR 2 - RED 1 - RED 2 CONFIRMS THEN ONLY INVALID SAR cannot
    // occur" -- a bare WTF BAR -> BAR SL -> BAR re-form keeps this ladder
    // alive; only a new RED2 formed after a WTF BAR 2 ends it.
    let freshRed2KillDate: string | null = null;
    for (const h of hiddenEventLog) {
      if (h.event !== "RED2" || h.letter !== e.letter || h.date <= e.date) continue;
      if (bar2KillDate === null || bar2KillDate >= h.date) continue;
      if (freshRed2KillDate === null || h.date < freshRed2KillDate) freshRed2KillDate = h.date;
    }
    // Per the user's own rules (2026-12-05/06): once BAR -> BAR 2 -> a new
    // RED 1 -> RED 2 has completed after this RED2, its ladder is cut at the
    // new RED2 -- a re-armed SAR of this ladder cannot give INVALID SAR /
    // INVALID SAR ENTRY any more. "HOWEVER, BAR THEORY CAN OCCUR FOR NEW BAR
    // AND INVALID SAR CAN OCCUR ABOVE THE RATCHET HIGH OF THE LATEST INVALID
    // SAR OR INVALID SAR ENTRY BEFORE THE RED 2 CONFIRMED ... SO BAR THEORY
    // OR INVALID SAR WHICH CONFIRMS FIRST." So, from the first WTF BAR after
    // the new RED2, this ladder comes back only at an INVALID SAR whose day
    // clears that ratchet high (high by the threshold, close above it); a
    // newer RED2's own SAR still ends it (supersededFrom, computeTarTbar).
    // Confirmed real-data (ICICIBANK.NS, letter F): after RED2 03/11/2025
    // the ratchet high is 1445 (INVALID SAR ENTRY 16/10/2025), so INVALID
    // SAR 11/11/2025 (1360.40) and 06/01/2026 (1413.60) do not come back.
    let reopenFrom: string | null = null;
    if (freshRed2KillDate !== null) {
      const barPattern = new RegExp(`^BAR\\(${e.letter}(?:\\.\\d+)?\\)$`);
      for (const entry of wtfTrace) {
        if (entry.day.date <= freshRed2KillDate) continue;
        if (entry.events.some((ev) => barPattern.test(ev))) { reopenFrom = entry.day.date; break; }
      }
      for (const h of hiddenEventLog) {
        if (h.event !== "BAR" || h.letter !== e.letter || h.date <= freshRed2KillDate) continue;
        if (reopenFrom === null || h.date < reopenFrom) reopenFrom = h.date;
      }
    }
    // Inclusive of killDate itself -- that WTF week's own decisive
    // daily breakout is what CONFIRMS the BAR 2, so excluding it too
    // would retroactively erase a same-day SAR-mechanism event that
    // genuinely fired before/alongside it. Confirmed real-data
    // (DIXON.NS, hidden RED2(B) 2024-01-15): BAR 2(B.2) is dated
    // 2024-02-19 (that week's own Monday), the SAME day 2024-02-19's
    // daily breakout (High 6810, Close 6743.85) decisively confirms
    // "INVALID SAR ENTRY" too -- excluding that day outright silently
    // dropped a real, already-earned event.
    // The BAR-2-based kill-switch only governs the PLAIN "SAR -> SAR 2"
    // tier (the user's own rule: "SAR - SAR 2 cannot occur BELOW the
    // previous RED2") -- once this race has already escalated past
    // that, into INVALID SAR/INVALID SAR ENTRY, a LATER fresh BAR 2
    // does not kill it: that escalated tier's own reactivation (rule f
    // -- INVALID SAR/INVALID SAR ENTRY reactivating above the highest
    // ref. high seen since INVALID SAR ENTRY) is a different,
    // independent watch. Confirmed real-data (BSE.NS, RED2(A)
    // 2026-02-23): INVALID SAR already fires 2026-03-05, long before
    // BAR 2(A) forms 2026-04-06 -- capping there would silently erase
    // the real 2026-04-08 INVALID SAR / 2026-04-09 INVALID SAR ENTRY
    // reactivation that follows. The fresh-RED2 kill has NO such
    // exception (see its own comment above).
    // Single uncapped simulation -- both kill rules below are applied
    // as filters on its own checkpoints array afterward (only
    // `.checkpoints` is read from `sarResult` anywhere past this point,
    // so this is equivalent to re-simulating against truncated daily
    // data, without needing two different truncation strategies to
    // agree inside one re-simulated run).
    const fullResult = postBarSl2Race(dtfDays, wtfTrace, inst, stage1ActiveAtFor(e.letter));
    if (fullResult === null) continue;
    let checkpoints = fullResult.checkpoints;
    // Inclusive ("<="), not strict ("<"): the WTF week's own BAR 2
    // formation date and the DTF day's own INVALID SAR confirmation can
    // legitimately land on the exact same calendar date (weekly vs daily
    // granularity coincidence) -- that is still "already escalated past
    // the plain SAR -> SAR 2 tier before this BAR 2 formed", not evidence
    // it hadn't. Confirmed real-data (ICICIBANK.NS, RED2(C) 2005-10-10):
    // INVALID SAR confirms 2005-11-14, the SAME day BAR 2(C.3) forms -- a
    // strict "<" wrongly failed to escape the kill, silently erasing the
    // real 2005-11-16 INVALID SAR ENTRY, 2005-11-21 SL, and 2005-12-12
    // reactivation that follow.
    const escapedBar2Kill = bar2KillDate !== null && checkpoints.some((c) => c.label === "INVALID SAR" && c.date <= (bar2KillDate as string));
    // Per the user's own direct answer: a RED 2 ladder that had ALREADY
    // reached SAR 2 before the fresh BAR 2 keeps running its INVALID SAR
    // -> INVALID SAR ENTRY steps (the RED 2 ladder is non-terminal at SAR
    // 2) -- the BAR 2 only stops a fresh SAR / SAR 2 from forming below
    // this RED2 ("once a BAR-BAR2 occurs after a RED2, SAR-SAR2 cannot
    // occur below the previous RED2"). Confirmed real-data (ICICIBANK.NS,
    // letter F): RED2 19/12/2022, SAR 2 27/01/2023, BAR 2(F.5) 27/03/2023
    // -- INVALID SAR 03/04/2023 and its ladder still show.
    // Per the user's own rule (2026-12-05, reconfirmed 2026-12-15): "IF RED
    // 1 - RED 2 - SAR - WTF BAR - WTF BAR 2 - RED 1 - RED 2 CONFIRMS THEN
    // ONLY INVALID SAR cannot occur" -- once this RED2 has fired its SAR,
    // a fresh WTF BAR 2 alone stops only a new SAR / SAR 2 below it; the
    // INVALID SAR side keeps running (a newer RED2 ends it, above).
    // Confirmed real-data (BHARTIARTL, letter B): RED2 14/07/2025, SAR
    // 08/08/2025, BAR 2(B.6) 15/09/2025 -- INVALID SAR 19/09/2025.
    const sar2BeforeBar2Kill =
      bar2KillDate !== null &&
      !escapedBar2Kill &&
      checkpoints.some((c) => (c.label === "SAR 2" || c.label === "SAR") && c.date <= (bar2KillDate as string));
    if (sar2BeforeBar2Kill) {
      checkpoints = checkpoints.filter((c) => c.date <= (bar2KillDate as string) || (c.label !== "SAR" && c.label !== "SAR 2"));
    } else if (bar2KillDate !== null && !escapedBar2Kill) {
      checkpoints = checkpoints.filter((c) => c.date <= (bar2KillDate as string));
    }
    if (freshRed2KillDate !== null) {
      // Unlike the BAR-2 kill's own blunt date cutoff, a fresh RED2
      // must NOT retroactively erase the natural close of a position
      // that was already open before it formed -- only a FRESH
      // escalation/reactivation starting after the kill date is
      // blocked. Confirmed real-data (BSE.NS): INVALID SAR ENTRY SL on
      // 2024-07-22 (closing the SAME position opened 2024-03-26, well
      // before RED2(2024-07-01) ever formed) is real and must stay;
      // only the LATER "INVALID SAR ENTRY REACTIVATED" (2024-09-16, a
      // genuinely NEW escalation) is what the fresh RED2 kills.
      let openSinceBeforeKill = false;
      for (const c of checkpoints) {
        if (c.date > freshRed2KillDate) break;
        if (c.label === "INVALID SAR ENTRY") openSinceBeforeKill = true;
        else if (c.label === "INVALID SAR ENTRY SL") openSinceBeforeKill = false;
      }
      const cutIdx = checkpoints.findIndex((c) => {
        if (c.date <= freshRed2KillDate) return false;
        if (openSinceBeforeKill) {
          if (c.label === "INVALID SAR ENTRY SL") {
            openSinceBeforeKill = false;
            return false; // let this natural close itself through, cut starts AFTER it
          }
          return false;
        }
        return true; // nothing was open at the kill date -- cut the very first thing after it
      });
      if (cutIdx !== -1) {
        // The ratchet high of the latest INVALID SAR (and its INVALID SAR
        // ENTRY, if one followed) as it stood when the new RED2's week
        // closed.
        const red2WeekEnd = wtfDays.find((d) => d.date > (freshRed2KillDate as string))?.date ?? "9999-12-31";
        const before = fullResult.checkpoints.filter((c) => c.date < red2WeekEnd);
        let lastInvalidSarIdx = -1;
        before.forEach((c, i) => { if (c.label === "INVALID SAR") lastInvalidSarIdx = i; });
        let ratchetHigh: number | null = null;
        if (lastInvalidSarIdx !== -1) {
          for (const c of before.slice(lastInvalidSarIdx)) {
            if (c.label === "INVALID SAR" || c.label === "INVALID SAR HH" || c.label === "INVALID SAR ENTRY" || c.label === "INVALID SAR ENTRY HH") {
              if (ratchetHigh === null || c.price > ratchetHigh) ratchetHigh = c.price;
            }
          }
        }
        let reopened: typeof checkpoints = [];
        if (reopenFrom !== null && ratchetHigh !== null) {
          const rh = ratchetHigh;
          const startIdx = fullResult.checkpoints.findIndex((c) => {
            if (c.date < (reopenFrom as string) || c.date < red2WeekEnd || c.label !== "INVALID SAR") return false;
            const day = dtfDays.find((d) => d.date === c.date);
            return day !== undefined && day.h - rh >= THRESH - EPS && day.c > rh;
          });
          if (startIdx !== -1) reopened = fullResult.checkpoints.slice(startIdx);
        }
        checkpoints = [...checkpoints.slice(0, cutIdx), ...reopened];
      }
    }
    const sarResult = { ...fullResult, checkpoints };
    // Gating this RED2's own chain on "ever escalated" needs BAR
    // THEORY's own TAR ENTRY history too, which isn't known yet at this
    // point in the pipeline (it's computed per-window, after `windows`
    // itself is finalized) -- recorded here, ungated, and filtered
    // afterward by the caller (see `everEscalatedDates`'s own comment
    // and computeTarTbar's own post-filter).
    const firstSar = sarResult.checkpoints.find((c) => c.label === "SAR");
    if (firstSar !== undefined) firstSarByGroup.push({ letter: e.letter, red2Date: e.date, firstSarDate: firstSar.date });
    for (const c of sarResult.checkpoints) {
      hiddenRed2SarCheckpoints.push({ letter: e.letter, date: c.date, label: c.label, price: c.price, level: c.level, red2Date: e.date });
    }
  }

  // Every WTF RED2 (visible or hidden), per letter, outside a concluded
  // lineage -- used by computeTarTbar's weekly-RED2 void (see
  // simulateWindow's voidFrom).
  const wtfRed2Dates: { letter: string; date: string }[] = [];
  for (const e of hiddenEventLog) {
    if (e.event !== "RED2") continue;
    if (letterLineageConcludedWindows.some((w) => w.letter === e.letter && e.date >= w.sinceDate && (w.untilDate === null || e.date < w.untilDate))) continue;
    wtfRed2Dates.push({ letter: e.letter, date: e.date });
  }
  return { windows, misclassifiedLetters, invalidRearWindows, hiddenPassthroughEvents, hiddenRed2SarCheckpoints, firstSarByGroup, everEscalatedDates, letterLineageConcludedWindows, barSl2SarCheckpoints, wtfRed2Dates };
}

// Additive helper (session of 2026-10-22), NOT yet verified beyond
// PAYTM.NS. For a WTF "BAR(" that a REINTERPRETATION layer (see
// lib/primeTrend.ts's reinterpretPostBarSl2Spawn) determined SHOULD
// have formed but doesn't actually appear as text in the real WTF
// trace (the live engine spawned a new sibling lineage instead, per
// its own unmodified rules -- this never changes). Reuses
// `simulateWindow` verbatim -- same TAR/BAR1-BAR2 simulation as
// `computeTarTbar`'s own per-window loop, just skipping `findWindows`'s
// text-pattern scan and taking the window's formationDate/label
// directly from the caller instead. Always an OPEN window (no known
// endDate) -- a hypothetical reinterpreted BAR has no real "BAR SL("
// text to bound it either.
export function computeTarTbarForWindow(
  dtfRows: OhlcRow[],
  wtfLabel: string,
  formationDate: string,
  formationHigh: number
): { results: TarTbarResult[]; live: TarTbarLiveStatus[] } {
  const dtfDays: Day[] = dtfRows.map((r) => ({ date: r.date, o: r.o, h: r.h, l: r.l, c: r.c }));
  const startIdx = dtfDays.findIndex((d) => d.date > formationDate);
  if (startIdx <= 0) return { results: [], live: [] };
  const results: TarTbarResult[] = [];
  const live = simulateWindow(dtfDays, startIdx, dtfDays.length, wtfLabel, formationDate, formationHigh, results);
  return { results, live };
}

export function computeTarTbar(
  wtfRows: OhlcRow[],
  dtfRows: OhlcRow[]
): {
  windows: TarTbarWindow[];
  results: TarTbarResult[];
  live: TarTbarLiveStatus[];
  // Every raw-trace letter confirmed to be a misclassified continuation
  // of an earlier lineage (see findReinterpretedWindows), with the date
  // its own noise starts from -- callers building a WTF event ledger
  // from the raw trace need this to suppress that letter's entire
  // downstream existence too, not just the windows this function itself
  // already drops.
  misclassifiedLetters: { letter: string; sinceDate: string; untilDate: string | null }[];
  // REAR-family text ("REAR(", "REAR 2(", "REAR SL(", "REAR 2 SL(", and
  // the REAR RE-ENTER variants) for this letter in this date range is
  // ALSO invalid, for the same underlying reason -- see
  // findReinterpretedWindows's own comment. Independent of
  // misclassifiedLetters: it can apply to a letter that is not itself
  // misclassified, since REAR's own gating is a property of the BAR SL2
  // it forms off, not of whether a new sibling letter spawned.
  invalidRearWindows: { letter: string; sinceDate: string; untilDate: string | null }[];
  // Backend-true BAR/BAR 2/BAR SL/RED1/RED2/INVALID RED1 events a
  // misclassified letter's own hidden (bornDormant) sub-lineage
  // produced -- see findReinterpretedWindows' own comment. A caller
  // building a WTF event ledger adds these the same way it adds any
  // other pass-through event, keyed only by date and event-type label.
  hiddenPassthroughEvents: { date: string; label: string }[];
  // A hidden RED2's own DTF SAR/INVALID SAR/SAR 2 checkpoint cycle -- see
  // findReinterpretedWindows' own comment. Tagged by letter only; a
  // caller merges these into its DTF ledger the same way it already
  // merges a visible RED2's own checkpoints (computePrimeTrendCheckpoints),
  // just tagged by whatever convention it uses for that anchor.
  hiddenRed2SarCheckpoints: { letter: string; date: string; label: string; price: number; level?: number; red2Date: string }[];
  // Backend-true TAR/TAR SL + its nested RED1/RED2 tracker, per window
  // -- see LevelState.checkpoints' own comment. No row is ever pushed
  // for a bare TAR that never escalates to TAR ENTRY (same Filter rule
  // Stage 1's own TZ BUY/TZ BUY SL in primeTrend.ts gets), so this is
  // the only place these ever surface.
  barTheoryCheckpoints: { wtfLabel: string; date: string; label: string; price: number; displaySuppressed?: boolean }[];
  // Per-(letter, triggering RED2) "INVALID SAR ENTRY active" windows --
  // see this field's own comment at its computation site below.
  invalidSarEntryActiveWindows: { letter: string; red2Date: string; sinceDate: string; untilDate: string | null }[];
  // Same as invalidSarEntryActiveWindows, for the BAR-SL2-anchored
  // ladder instead of the RED2-anchored one -- see this field's own
  // comment at its computation site below.
  invalidSarEntryActiveWindowsBarSl2: { letter: string; barSl2Date: string; sinceDate: string; untilDate: string | null }[];
  // Which RED2 governs each BAR-theory window -- see this field's own
  // comment at its computation site below.
  windowGoverningRed2: { wtfLabel: string; formationDate: string; red2Date: string | null }[];
  // Which BAR SL2 governs each BAR-theory window -- see this field's own
  // comment at its computation site below.
  windowGoverningBarSl2: { wtfLabel: string; barSl2Date: string | null }[];
  // Per-window "BAR currently holds active display status" intervals
  // (BAR-side only, never TAR) -- see this field's own comment at its
  // computation site below.
  barTheoryActiveWindows: { wtfLabel: string; sinceDate: string; untilDate: string | null }[];
  // Per-letter "a BAR THEORY entry is currently open" intervals -- see
  // this field's own comment at its computation site below.
  barTheoryOpenIntervals: { letter: string; sinceDate: string; untilDate: string | null }[];
  // Per-letter "this letter's own governing BAR SL2 already confirmed
  // SAR 2, race begins" windows -- see this field's own comment at its
  // computation site inside findReinterpretedWindows above. A caller's
  // WTF ledger must drop this letter's own RED1/RED2/BAR-family text
  // (never REAR) for this stretch, same as a misclassified sibling's.
  letterLineageConcludedWindows: { letter: string; sinceDate: string; untilDate: string | null }[];
  // Every BAR SL2's own BAR-SL2-anchored SAR ladder (SAR/.../SAR 2), the
  // exact backend result findReinterpretedWindows already computes to
  // decide letterLineageConcludedWindows -- exposed for display. Covers
  // every backend BAR SL2, displayed or not; a caller shows a ladder only
  // when its own WTF "BAR SL2(label)" row is itself displayed.
  barSl2SarCheckpoints: { letter: string; barSl2Label: string; barSl2Date: string; date: string; label: string; price: number; level?: number }[];
  // A standalone, fresh top-level TZ GREEN/RED/TZ BUY ladder simulated
  // over each letterLineageConcludedWindows stretch -- see this field's
  // own computation site below for the full derivation. A caller's WTF
  // ledger adds these in place of (not alongside) the blank noise it
  // already drops for that same letter/date range.
  letterLineageConcludedSimEvents: { letter: string; date: string; label: string }[];
  // Per the user's own rule: "As soon as WTF or DTF event exceeds a
  // level further ... all the Junior cycles should be terminated" --
  // across the combined WTF+DTF tier ladder (TZ GREEN < RED < TZ BUY <
  // TZ BUY 2 < DTF TZ BUY < DTF BAR ENTRY), the moment a SENIOR cycle
  // (earlier bornDate, same or different letter) reaches a tier
  // strictly above where a JUNIOR (later bornDate) currently sits, that
  // junior is terminated outright from that date on -- direction is
  // one-way, senior-over-junior only, never the reverse (a junior that
  // races ahead never terminates a senior; the senior simply stays
  // dormant/unaffected, per the user's own direct confirmation). Only a
  // junior that is still GENUINELY RUNNING is eligible -- one that
  // already died naturally (its own TZ GREEN SL/TZ BUY SL/TZ BUY 2 SL)
  // is excluded entirely, never a termination target: it is already
  // gone on its own terms, and its letter is immediately free to reuse
  // (confirmed real-data bug, ICICIBANK.NS: without this exclusion,
  // seven unrelated, decades-dead 2002-era spans all got wrongly swept
  // into "terminated" the instant any senior reached a high tier years
  // later, purely because they had never been marked dead). Confirmed
  // real-data (ICICIBANK.NS): TZ GREEN(E) 26/11/12 terminated the
  // moment D's own DTF TZ BUY (Stage 1) confirms 04/12/12 -- D (TZ
  // GREEN 02/01/12) is senior, already at WTF TZ BUY 2 by then, and
  // DTF TZ BUY is a tier higher than E's own TZ GREEN. A caller's WTF
  // ledger must drop this letter+bornDate instance's own events from
  // terminatedAt onward.
  wtfJuniorTerminations: { letter: string; bornDate: string; terminatedAt: string }[];
  // Every WTF spawn's own effective end date (natural SL or a
  // wtfJuniorTerminations hit, whichever is earlier; null if still
  // genuinely alive) -- see this field's own comment at its
  // computation site above. A caller rebuilding the displayed letter
  // sequence (so a freed letter is reused immediately, matching the
  // user's own "simple flow: A, then B only once A frees up" rule)
  // needs this; the raw engine's own lowestFreeId has no idea a
  // termination ever happened.
  wtfSpanLifetimes: { letter: string; bornDate: string; effectiveDeathDate: string | null }[];
} {
  const wtfDays: Day[] = wtfRows.map((r) => ({ date: r.date, o: r.o, h: r.h, l: r.l, c: r.c }));
  const dtfDays: Day[] = dtfRows.map((r) => ({ date: r.date, o: r.o, h: r.h, l: r.l, c: r.c }));
  // Per the user's own rule: "BAR THEORY can only occur if BAR ENTRY
  // (PRIME TREND) is active" -- narrower than DTF TZ BUY (Stage 1) alone;
  // see barEntryActiveIntervals' own comment. Computed once per letter,
  // reused by every window/anchor that letter governs, everywhere in
  // this file (still named stage1Intervals/stage1ActiveAtFor at every
  // call site below -- only what feeds this one gate changed).
  const stage1Intervals = barEntryActiveIntervals(wtfRows, dtfRows);
  function stage1ActiveAtFor(letter: string): (date: string) => boolean {
    const intervals = stage1Intervals.get(letter) ?? [];
    return (date: string) => intervals.some((iv) => date >= iv.sinceDate && (iv.untilDate === null || date < iv.untilDate));
  }
  const { windows: reinterpretedWindows, misclassifiedLetters, invalidRearWindows, hiddenPassthroughEvents, hiddenRed2SarCheckpoints: hiddenRed2SarCheckpointsUngated, firstSarByGroup, everEscalatedDates, letterLineageConcludedWindows, barSl2SarCheckpoints: barSl2SarCheckpointsBackend, wtfRed2Dates } = findReinterpretedWindows(wtfDays, dtfDays, stage1ActiveAtFor);
  // Drop any raw-trace window for a misclassified letter, from its own
  // spawn date onward -- its ENTIRE downstream existence (not just the
  // "TZ GREEN(" tier reinterpretedWindows already covers) is noise,
  // fully subsumed by the reinterpreted window already continuing; see
  // findReinterpretedWindows's own comment. Confirmed real-data
  // (DIXON.NS): without this, the raw engine's own later "BAR(B.1)"
  // (formed off letter B's unmodified TZ BUY 2->RED1->RED2 escalation)
  // would otherwise be double-counted as a second, genuine, parallel
  // family alongside the reinterpreted window already covering that
  // same stretch.
  // Same drop, for the GOVERNING letter's own raw "BAR(" formations once
  // its own lineage has concluded (see letterLineageConcludedWindows'
  // own comment) -- a raw window produced here feeds simulateWindow's
  // own TAR/RED1/RED2/BAR DTF tracking regardless of what the WTF-ledger
  // text display itself shows, so suppressing just the ledger text (as
  // every merge script now does) is NOT enough on its own. Confirmed
  // real-data (MAZDOCK.NS): BAR SL2(A.1) 2026-01-19's own SAR 2 confirms
  // 2026-02-24, yet "BAR(A.8)" 2026-08-03 (formed well after, with no
  // newer BAR SL2 in between) was still producing a real BAR-theory
  // "TAR"/"RED1"/"RED2"/"BAR"/"BAR SL" DTF cascade.
  const rawWindows = findWindows(wtfDays, dtfDays).filter(
    (w) =>
      !misclassifiedLetters.some(
        (m) => w.wtfLabel.split(".")[0] === m.letter && w.formationDate >= m.sinceDate && (m.untilDate === null || w.formationDate <= m.untilDate)
      ) &&
      !letterLineageConcludedWindows.some(
        (c) => w.wtfLabel.split(".")[0] === c.letter && w.formationDate >= c.sinceDate && (c.untilDate === null || w.formationDate < c.untilDate)
      )
  );
  const windows = [...rawWindows, ...reinterpretedWindows].sort((a, b) =>
    a.formationDate < b.formationDate ? -1 : a.formationDate > b.formationDate ? 1 : 0
  );

  // SAR (the FIRST breach after RED2, not SAR 2) is an exit for ANY
  // currently-open BAR-theory entry (TAR ENTRY or the nested BAR1->BAR2
  // route's own "BAR ENTRY"), not just PRIME TREND's own BAR ENTRY
  // ladder -- per the user's own rule: "SAR is actually exit for any
  // PRIME TREND theory or BAR theory entry. All the re entry will be
  // again through BAR THEORY" -- later briefly changed to a SAR-2-only
  // exit, then EXPLICITLY REVERTED back to this original first-SAR rule:
  // "I want to go back to EXIT FOR PRIME TREND ENTRY and BAR THEORY
  // entry at SAR and not SAR 2," with INVALID SAR ENTRY (reactivation of
  // the same BAR ENTRY) possible afterward unless SAR 2 confirms (PRIME
  // TREND's own analogous exit in primeTrend.ts's simulateDtfAll uses
  // the identical first-SAR gate). Built here, ONCE per letter, from
  // EVERY "SAR" firing this letter's own lineage ever produces --
  // RED2-anchored (hiddenRed2SarCheckpointsUngated; the UNGATED list,
  // not the later `everEscalatedBefore`-filtered one, since that filter
  // answers a different question -- whether to DISPLAY this RED2's own
  // SAR mechanism at all -- and is computed too late in this pipeline
  // besides (it depends on `results`, which this feeds) -- a SAR that
  // fires is a real price event regardless, and if nothing was open at
  // that moment this lookup is simply never consulted) AND BAR-SL2-
  // anchored (recomputed here directly, same shape the merge scripts'
  // own standalone `barSl2Events` loop already uses; per the user's own
  // rule D, the exit for whichever is active post-BAR-SL2 is likewise
  // the FIRST SAR after the BAR SL2, not SAR 2). Confirmed real-data
  // (IRCTC.NS, letter D): TAR ENTRY 2023-04-18, left open through window
  // D.3's own "new BAR" end (2024-07-08) -- RED2 (2024-06-03)'s own
  // watch fires SAR 2024-10-22; that first SAR is the real exit.
  const wtfTrace = runWtfTrace(wtfDays);
  const sarExitsByLetter = new Map<string, { date: string; price: number }[]>();
  function addSarExit(letter: string, date: string, price: number) {
    const list = sarExitsByLetter.get(letter);
    if (list) list.push({ date, price });
    else sarExitsByLetter.set(letter, [{ date, price }]);
  }
  for (const c of hiddenRed2SarCheckpointsUngated) {
    if (c.label === "SAR") addSarExit(c.letter, c.date, c.level ?? c.price);
  }
  // One BAR-SL2-anchored SAR ladder for the whole module: the exact one
  // findReinterpretedWindows already computes (DTF-aware trace) to decide
  // letterLineageConcludedWindows -- previously recomputed here a second
  // time off this function's own DTF-UNAWARE `wtfTrace`, which can assign
  // a letter to a different branch and so disagree with the first copy.
  // Restricted to BAR SL2s that actually appear in the DTF-aware trace
  // (the backend log also carries silent dormant-sub-lineage BAR SL2s
  // that never reach the WTF ledger at all), same set this block used.
  const barSl2Events: { letter: string; label: string; date: string; low: number }[] = [];
  for (const { day, events } of runWtfTrace(wtfDays, undefined, undefined, dtfDays)) {
    for (const e of events) {
      const m = /^BAR SL2\(([^)]+)\)$/.exec(e);
      if (m) barSl2Events.push({ letter: m[1].split(".")[0], label: m[1], date: day.date, low: day.l });
    }
  }
  const visibleBarSl2Labels = new Set(barSl2Events.map((e) => e.label));
  // This same BAR-SL2-anchored SAR cycle's FULL checkpoint ladder
  // (every label, not just "SAR"), kept per {letter, barSl2Date} so
  // `invalidSarEntryActiveWindowsBarSl2` below can be built from it the
  // same way `invalidSarEntryActiveWindows` is built from the RED2
  // ladder -- see that field's own comment. Per the user's own rule
  // ("INVALID SAR/INVALID SAR ENTRY WILL WIN OVER TAR/TAR ENTRY...
  // BAR/BAR ENTRY IF OCCURS BUT INVALID SAR ENTRY IS ACTIVE THAN [it]
  // will be recorded [at the backend]"), this must apply whichever
  // ladder (RED2-anchored or BAR-SL2-anchored) is currently active, not
  // only the RED2 one.
  const barSl2SarCheckpoints = barSl2SarCheckpointsBackend.filter((c) => visibleBarSl2Labels.has(c.barSl2Label));
  for (const c of barSl2SarCheckpoints) {
    if (c.label === "SAR") addSarExit(c.letter, c.date, c.level ?? c.price);
  }
  for (const list of sarExitsByLetter.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  // Per the user's own rule: once a letter's lineage has concluded (its
  // governing BAR SL2's own SAR 2 confirmed, per letterLineageConcludedWindows)
  // and REAR is not active, the raw engine's own RED1/RED2/BAR-family
  // vocabulary for that letter is noise (already suppressed by callers,
  // via letterLineageConcludedWindows) -- but something real is still
  // happening on the chart: "TZ GREEN Occurrence if REAR IS NOT ACTIVE
  // after BAR SL2-SAR2. We cannot have another BAR below the active BAR
  // SL2." The correct reading of that stretch is a BRAND NEW top-level
  // TZ GREEN/RED/TZ BUY ladder, exactly as if a fresh TZEngine had
  // started from that moment -- so that is literally what this computes:
  // a standalone TZEngine run over the weekly series SLICED to start at
  // the weekly candle containing `sinceDate`, through (not including)
  // `untilDate` (the real reengagement -- REAR/fresh TZ BUY 2 -- which
  // takes back over from there; open-ended if untilDate is null). Only
  // non-HH/LL milestone events are kept (same convention the real WTF
  // ledger display already uses), re-tagged under the REAL governing
  // letter regardless of which fresh letter(s) the isolated simulation
  // itself assigns internally -- this is a pure read-only observer, like
  // reinterpretPostBarSl2Spawn above; it never touches the live engine
  // or its own buy/lineage objects. Confirmed real-data (ICICIBANK.NS,
  // letter C): sliced from 2008-06-30 (BAR SL2(C.5)'s own SAR 2 date)
  // produces TZ GREEN(A) 2008-07-21, 2008-11-03, 2008-12-08, 2009-02-09,
  // 2009-03-16 -- the user's own given correct dates -- climbing all the
  // way to TZ BUY(A) 2010-04-05, the SAME date the corrected
  // REAR(C) (tzEngineWtf.ts's own rearWinnerLabel fix) takes back over,
  // so that final TZ BUY(A)/TZ BUY SL(A) pair is correctly cut off by
  // the window boundary below and never shown.
  const letterLineageConcludedSimEvents: { letter: string; date: string; label: string }[] = [];
  // Populated further below, after wtfSpanLifetimes is computed -- the
  // letter this simulated ladder gets tagged under needs that same
  // natural-death-or-termination occupancy model (see that field's own
  // comment), not a from-scratch one.

  function sarExitAtFor(wtfLabel: string, formationDate: string, endDate: string | null): (date: string) => number | null {
    const letter = wtfLabel.split(".")[0];
    const sars = sarExitsByLetter.get(letter) ?? [];
    const byDate = new Map<string, number>();
    for (const sar of sars) {
      if (sar.date > formationDate && (endDate === null || sar.date <= endDate)) byDate.set(sar.date, sar.price);
    }
    return (date: string) => byDate.get(date) ?? null;
  }

  const results: TarTbarResult[] = [];
  const live: TarTbarLiveStatus[] = [];
  const barTheoryCheckpoints: { wtfLabel: string; date: string; label: string; price: number; displaySuppressed?: boolean }[] = [];
  // Per-window "BAR currently holds active display status" intervals
  // (BAR-side only, never TAR) -- see markBarTheoryDisplaySides' own
  // comment at its return site. `untilDate` here is EXCLUSIVE (unlike
  // invalidSarEntryActiveWindows' own inclusive convention): it is the
  // date the active side's own death frees the window back to
  // "nobody", which is itself never part of the active interval.
  const barTheoryActiveWindows: { wtfLabel: string; sinceDate: string; untilDate: string | null }[] = [];
  // Window-level eligibility gate: a WTF BAR's own TAR/BAR ENTRY (and
  // the whole RED1/RED2/BAR/BAR ENTRY nested cascade under it) can only
  // be "considered" if its OWN governing RED2 had ALREADY confirmed a
  // SAR 2 strictly before this window's own formation -- per the
  // user's own rule: "BAR THEORY, i.e. TAR/BAR ENTRY after WTF BAR can
  // occur only if SAR 2 confirms after RED 2... BAR THEORY will not be
  // considered till SAR 2 confirms after RED 2," later made fully
  // concrete: "BAR as on 14/03 is without SAR 2, hence BAR THEORY entry
  // cannot occur unless a BAR OCCURS AFTER SAR 2... 10/05/22, SAR 2
  // occurs. Now next BAR can have a BAR THEORY ENTRY." The WTF BAR
  // itself (and its own BAR 2/BAR SL, etc.) is UNCONDITIONAL and always
  // recorded -- only the DTF-side TAR/BAR ENTRY cascade is gated here,
  // same "continue" shape (zero output, not even backend) as
  // stage1ActiveAtFor's own gate just below. Once a RED2 has its own
  // SAR 2 confirmed, EVERY later window still governed by that SAME
  // RED2 (no fresher RED2 has superseded it) stays eligible -- "AFTER
  // 1ST SAR 2... BAR THEORY CAN OCCUR MULTIPLE TIMES... AS LONG AS BAR
  // SL2->SAR->SAR2 DOES NOT OCCUR" -- a BAR-SL2-anchored SAR 2 ends
  // eligibility by spawning a genuinely NEW lineage (a different
  // letter), already handled by `shouldBeBar`/`misclassifiedLetters`
  // elsewhere, not by this per-letter gate. Built from
  // `hiddenRed2SarCheckpointsUngated` (independent of `results`/`live`,
  // so safe to use before the main loop runs) rather than re-deriving
  // RED2 dates from wtfTrace text, since a RED2 can be hidden
  // (bornDormant) and never reach visible text at all. Confirmed
  // real-data (DIXON.NS, letter A): RED2 2022-02-24 never gets its own
  // SAR 2 (killed by this lineage's own later escalation) -- the BAR
  // formed 2022-03-14 under it must produce ZERO TAR/RED1/RED2(BAR
  // THEORY)/BAR ENTRY output; RED2 2022-05-?? on (SAR 2 confirming
  // 2022-05-10) opens eligibility for the NEXT fresh BAR (2022-05-30)
  // onward.
  const red2DatesByLetterForGate = new Map<string, string[]>();
  const sar2DateByRed2Group = new Map<string, string>();
  for (const c of hiddenRed2SarCheckpointsUngated) {
    const list = red2DatesByLetterForGate.get(c.letter);
    if (list) { if (!list.includes(c.red2Date)) list.push(c.red2Date); }
    else red2DatesByLetterForGate.set(c.letter, [c.red2Date]);
    if (c.label === "SAR 2" && !sar2DateByRed2Group.has(`${c.letter}|${c.red2Date}`)) {
      sar2DateByRed2Group.set(`${c.letter}|${c.red2Date}`, c.date);
    }
  }
  for (const list of red2DatesByLetterForGate.values()) list.sort();
  function governingRed2For(letter: string, formationDate: string): string | null {
    const dates = red2DatesByLetterForGate.get(letter) ?? [];
    let governing: string | null = null;
    for (const d of dates) { if (d < formationDate) governing = d; else break; }
    return governing;
  }
  // Per the user's own rule: "Once SAR 2 POST RED 2 confirms for the
  // earlier BAR then BAR THEORY FOR THE EARLIER BAR THEORY CANNOT
  // OCCUR... Earlier BAR LINEAGE CANNOT HAVE BAR ENTRY once SAR 2 is
  // confirmed after RED 2 for earlier Lineage... BAR THEORY ENTRY CAN
  // OCCUR FOR NEW BAR only." Distinct from `governingRed2For`'s own
  // ELIGIBILITY check (a ONE-TIME test at the window's OWN formation,
  // whether ITS OWN governing RED2 already had SAR 2 by then): this is
  // an ONGOING cutoff for a window that was already eligible at
  // formation but is still alive when a FRESHER RED2 (same letter,
  // dated after this window's own governing RED2) goes on to confirm
  // ITS OWN SAR 2 -- confirmed real-data (DIXON.NS, letter A): window
  // formed 2025-06-30 is governed by RED2 2025-05-26 (SAR 2 already
  // confirmed 2025-06-19, so eligible at formation); it opens its own
  // TAR ENTRY 2025-07-09, TAR ENTRY SL 2025-10-24 (unlocking the nested
  // BAR1->BAR2 route) -- but by then a FRESH top-level RED2 has already
  // formed 2025-10-20, and ITS OWN SAR 2 confirms 2025-11-06. From that
  // date on, this (now-superseded) window's own BAR THEORY ladder must
  // produce ZERO further entries -- the nested route's own "BAR ENTRY"
  // on 2025-11-12 must not occur at all; only a genuinely NEW WTF BAR
  // formed after 2025-11-06 may produce a fresh BAR THEORY ENTRY.
  // Returns the EARLIEST such fresher-RED2 SAR-2 date for this letter
  // strictly after `governingRed2`, or null if none (not yet
  // superseded). Combined with `stage1ActiveAtFor` via the SAME freeze
  // mechanism simulateWindow already uses for Stage-1-inactive
  // stretches -- once superseded, the freeze never lifts again (the
  // cutoff date never changes), so this window's simulation halts there
  // permanently rather than merely pausing.
  function theorySupersededFrom(letter: string, governingRed2: string | null): string | null {
    if (governingRed2 === null) return null;
    const dates = red2DatesByLetterForGate.get(letter) ?? [];
    let earliest: string | null = null;
    for (const d of dates) {
      if (d <= governingRed2) continue;
      const sar2 = sar2DateByRed2Group.get(`${letter}|${d}`);
      if (sar2 !== undefined && (earliest === null || sar2 < earliest)) earliest = sar2;
    }
    return earliest;
  }
  // Per-letter "is an EARLIER TAR ENTRY/BAR ENTRY (BAR THEORY) still
  // open" tracker -- per the user's own rule: "Unless there is no exit
  // for earlier BAR THEORY, new BAR ENTRY will not be possible... No
  // new TAR ENTRY/BAR ENTRY until then." A fresh WTF BAR's own window
  // is genuinely INELIGIBLE (not merely display-suppressed -- same
  // "continue" shape as stage1ActiveAtFor's own gate just below, zero
  // output, not even backend) for its entire life if its own formation
  // falls while an earlier window's own TAR ENTRY (same letter) is
  // still open. `undefined` = no TAR ENTRY has ever opened for this
  // letter yet; `null` = one opened and has no known exit anywhere in
  // the given data (blocks every later window forever); a date string
  // = blocks only window formations strictly before that date.
  // Confirmed real-data (MAZDOCK.NS, letter A): TAR ENTRY 2023-04-21
  // stays open until SAR 2 2024-08-20 -- the WTF BAR(2024-04-01)/BAR
  // 2(2024-04-22) cascade's own window forms 2024-04-01, well before
  // that, so its entire TAR/RED1/RED2/BAR/BAR ENTRY output (and their
  // own SL/exit events) must not occur at all.
  // First daily date after the weekly candle of the earliest WTF RED2
  // (same letter) dated after this window's own BAR formation -- see
  // simulateWindow's voidFrom. null when no later RED2 exists.
  const wtfDateList = wtfDays.map((d) => d.date);
  function weeklyRed2VoidFrom(letter: string, formationDate: string): string | null {
    let first: string | null = null;
    for (const r of wtfRed2Dates) {
      if (r.letter !== letter || r.date <= formationDate) continue;
      if (first === null || r.date < first) first = r.date;
    }
    if (first === null) return null;
    const next = wtfDateList.find((d) => d > (first as string));
    return next ?? "9999-12-31";
  }
  const openTarEntryUntilByLetter = new Map<string, string | null>();
  const openNested: { entryDate: string; entryPrice: number; hh: number; hhDate: string; refLow: number }[] = [];
  // PRIME TREND's own entries (BAR ENTRY, INVALID SAR ENTRY), per letter,
  // for the "no active entry" condition of the user's rule 2 below.
  const primeTrendEntries = computePrimeTrend(wtfDays, dtfDays).map((r) => ({
    letter: r.letter,
    entryDate: r.entryDate,
    exitDate: r.exitDate as string | null,
  }));
  function primeTrendEntryOpenAt(letter: string, date: string): boolean {
    return primeTrendEntries.some((r) => r.letter === letter && r.entryDate <= date && (r.exitDate === null || date < r.exitDate));
  }
  for (const w of windows) {
    const gateLetter = w.wtfLabel.split(".")[0];
    const governingRed2 = governingRed2For(gateLetter, w.formationDate);
    // Per the user's own rule (2026-11-29): "SAR - SAR 2 cannot come once
    // BAR 1 - BAR 2 is confirmed after WTF RED 1 - RED 2. However, SAR -
    // SAR 2 can occur after the BARE BAR. SAR 2 once confirmed before the
    // BAR 1 - BAR 2 opens the door for TAR - TAR ENTRY AND BAR - BAR
    // ENTRY." So the governing RED2's SAR 2 may come before OR after this
    // WTF BAR's own formation (a SAR 2 after a BAR 2 cannot exist -- the
    // RED 2 ladder's BAR-2 kill already stops it). When it comes after,
    // TAR cannot form until the day after that SAR 2 (entriesFrom).
    // Per the user's own rules (2026-12-05): "Once NEW RED 1 - RED 2 has
    // confirmed without any SAR and earlier INVALID SAR has been
    // deactivated and there is no active entry than TAR and BAR theory can
    // occur after the new WTF BAR" and "In case any new RED 1 - RED 2
    // confirms with any SAR than INVALID SAR AND INVALID SAR ENTRY ALONG
    // WITH BAR THEORY can occur again" -- the governing RED2 no longer
    // needs its own SAR 2 for this window to be eligible. Confirmed
    // real-data (ICICIBANK.NS, letter F): BAR(F.10) 27/01/2025 (TAR
    // 04/02/2025 ... BAR ENTRY 17/03/2025) and BAR(F.12) 10/11/2025.
    // Per the user's own rule (2026-12-05): "SAR 2 has no value now. BAR
    // THEORY SHOULD BE ALLOWED AFTER SAR IT SELF" -- no waiting for the
    // governing RED2's SAR 2 any more (this replaces the 2026-11-29 wait).
    // Confirmed real-data (ICICIBANK.NS): BAR(F.12) 02/02/2026 -> TAR
    // 12/02/2026, before RED2 27/01/2026's SAR 2 (09/03/2026).
    const entriesFrom: string | null = null;
    // "...and there is no active entry": a fresh WTF BAR gets BAR THEORY
    // only while no PRIME TREND entry of this letter is still open (an open
    // TAR ENTRY / BAR ENTRY of BAR THEORY is the openTarEntryUntilByLetter
    // gate just below).
    if (primeTrendEntryOpenAt(gateLetter, w.formationDate)) continue;
    const openUntil = openTarEntryUntilByLetter.get(gateLetter);
    if (openUntil !== undefined && (openUntil === null || w.formationDate < openUntil)) continue;
    // Window-level eligibility gate, per the user's own correction: "We
    // cannot have TAR or BAR along with TZ BUY. TZ BUY needs to be active
    // in DTF. Later, once RED 1/ RED 2 OCCURS IN WTF followed by BAR, TAR
    // /BAR CAN OCCUR FOR THAT BAR THEORY. In nutshell BAR THEORY is
    // possible ONLY for the BAR that after TZ BUY is validated." This is a
    // ONE-TIME check at the window's own formation -- unlike
    // stage1ActiveAtFor's per-candle freeze inside simulateWindow below
    // (which only suppresses stepping while TZ BUY is INACTIVE, resuming
    // the moment it reactivates), this decides whether the window is
    // eligible AT ALL: a WTF BAR that formed while TZ BUY was NOT yet
    // active (or sitting SL'd) produces ZERO TAR/TAR ENTRY/RED1/RED2/
    // BAR/BAR ENTRY output for its entire life, even if TZ BUY happens to
    // reactivate later while this same window is still nominally open.
    // Confirmed real-data (IRCTC.NS): the WTF cascade BAR(26/04/21) ->
    // BAR SL(03/05/21) -> BAR(17/05/21) -> BAR 2(24/05/21) formed entirely
    // while TZ BUY sat SL'd (18/03/21 TZ BUY SL -> 07/06/21 TZ BUY
    // reactivation) -- the OLD per-candle-only freeze still let this
    // window produce a 07/06/21 "TAR" (BAR THEORY) and a 05/07/21 "BAR
    // ENTRY" (BAR THEORY) once TZ BUY happened to reactivate mid-window,
    // running in parallel with PRIME TREND's OWN "TZ BUY"/"BAR ENTRY" on
    // the exact same dates -- wrong: the user's own hand-derived event
    // list for this window has ONLY the single PRIME TREND ladder, no BAR
    // THEORY at all. A LATER, fresh WTF BAR formation (e.g. BAR(11/07/22),
    // once TZ BUY has stayed active since 07/06/21 with no intervening SL)
    // is unaffected and remains eligible, exactly as given.
    if (!stage1ActiveAtFor(w.wtfLabel.split(".")[0])(w.formationDate)) continue;

    let startIdx = dtfDays.findIndex((d) => d.date > w.formationDate);
    if (startIdx <= 0) continue;
    // For a decisive "BAR SL" ending, the daily candle landing ON the
    // weekly invalidation date itself must still be fed through the
    // nested simulation -- excluded (">=") it never ran, leaving any
    // still-open BAR ENTRY dangling with no SL ever recorded. Confirmed
    // real-data (DIXON.NS, window A.3): weekly "BAR SL(A.3)" fires
    // 2022-05-02; that SAME day's daily Low (3967.85, a huge gap down)
    // also breaches the still-open nested BAR ENTRY's own reference low
    // -- "BAR ENTRY SL" belongs on that exact date. A "new BAR"/null
    // ending keeps the old exclusive cut: that boundary date is the
    // NEXT window's own formation date and must not be double-processed.
    // Per the user's own rule (2026-12-12): a window ending at a weekly BAR
    // SL stays open until the END of that BAR SL's week (its last daily
    // candle, normally Friday) -- the weekly BAR SL is only confirmed at
    // the week's close. Confirmed real-data (NAUKRI, window A.6): BAR SL(A.6)
    // week of 17/01/2022; TAR(A.6)'s own TAR SL comes 18/01/2022.
    const barSlWeekEnd =
      w.endReason === "BAR SL" && w.endDate !== null ? wtfDays.find((d) => d.date > (w.endDate as string))?.date ?? null : null;
    let endIdx =
      w.endDate === null
        ? dtfDays.length
        : dtfDays.findIndex((d) =>
            w.endReason === "BAR SL"
              ? barSlWeekEnd === null ? false : d.date >= barSlWeekEnd
              : d.date >= (w.endDate as string)
          );
    if (endIdx === -1) endIdx = dtfDays.length;
    if (endIdx <= startIdx) continue;
    const resultsBefore = results.length;
    const checkpointsBefore = barTheoryCheckpoints.length;
    const supersededFrom = theorySupersededFrom(gateLetter, governingRed2);
    const baseActiveAt = stage1ActiveAtFor(w.wtfLabel.split(".")[0]);
    const eligibleAt = supersededFrom === null ? baseActiveAt : (date: string) => baseActiveAt(date) && date < supersededFrom;
    const windowLive = simulateWindow(
      dtfDays,
      startIdx,
      endIdx,
      w.wtfLabel,
      w.formationDate,
      w.formationHigh,
      results,
      barTheoryCheckpoints,
      eligibleAt,
      sarExitAtFor(w.wtfLabel, w.formationDate, w.endDate),
      weeklyRed2VoidFrom(gateLetter, w.formationDate),
      entriesFrom,
      openNested,
      w.endReason === "new BAR" ? sarExitAtFor(w.wtfLabel, w.formationDate, null) : undefined
    );
    // The extra days of the BAR SL week (after its Monday) only CLOSE what
    // was already open at the end of that Monday -- per the user's own rule
    // (2026-12-12): nothing new forms there (no RED1/RED2, BAR, TAR or
    // entry); only the open TAR's TAR SL, the open nested BAR's BAR SL and
    // the exits of entries already open are kept.
    if (w.endReason === "BAR SL" && w.endDate !== null) {
      const cut = w.endDate;
      const winCps = barTheoryCheckpoints.slice(checkpointsBefore);
      const lastOf = (labels: string[]) => winCps.filter((c) => c.date <= cut && labels.includes(c.label)).pop()?.label ?? null;
      const tarOpen = lastOf(["TAR", "TAR SL"]) === "TAR";
      const nestedBarOpen = lastOf(["BAR", "BAR SL"]) === "BAR";
      let tarSlKept = false;
      let barSlKept = false;
      const keptCps = winCps.filter((c) => {
        if (c.date <= cut) return true;
        if (c.label === "TAR SL" && tarOpen && !tarSlKept) return (tarSlKept = true);
        if (c.label === "BAR SL" && nestedBarOpen && !barSlKept) return (barSlKept = true);
        return false;
      });
      barTheoryCheckpoints.splice(checkpointsBefore, winCps.length, ...keptCps);
      const winRes = results.slice(resultsBefore);
      const keptRes = winRes.filter((r) => r.entryDate <= cut);
      results.splice(resultsBefore, winRes.length, ...keptRes);
      for (let i = windowLive.length - 1; i >= 0; i--) if (windowLive[i].since > cut) windowLive.splice(i, 1);
    }
    const activeIntervals = markBarTheoryDisplaySides(results.slice(resultsBefore), barTheoryCheckpoints.slice(checkpointsBefore), windowLive);
    for (const iv of activeIntervals) barTheoryActiveWindows.push({ wtfLabel: w.wtfLabel, ...iv });
    // A nested BAR ENTRY left open by a "new BAR" ending exits at the next
    // SAR of this letter -- the same rule the still-open TAR ENTRY below
    // follows ("SAR is actually exit for any PRIME TREND theory or BAR
    // theory entry"). Confirmed real-data (ICICIBANK.NS, window F.3): BAR
    // ENTRY 04/07/2022, window ended by BAR(F.4) 03/10/2022, SAR 06/01/2023.
    // Until then it counts as an open BAR THEORY entry for later windows.
    // How long this window's still-open nested BAR ENTRY holds later
    // windows back (null = open to the end of the data).
    let nestedHold: string | null | undefined = undefined;
    for (const o of openNested.splice(0)) {
      const laterSar = (sarExitsByLetter.get(gateLetter) ?? []).find((x) => x.date > o.entryDate);
      const cp = barTheoryCheckpoints
        .slice(checkpointsBefore)
        .find((c) => c.label === "BAR ENTRY" && c.date === o.entryDate);
      if (laterSar !== undefined) {
        results.push({
          wtfLabel: w.wtfLabel,
          wtfFormationDate: w.formationDate,
          side: "BAR ENTRY",
          entryDate: o.entryDate,
          entryPrice: o.entryPrice,
          exitType: "BAR EXIT",
          exitDate: laterSar.date,
          exitPrice: laterSar.price,
          highestHigh: o.hh,
          highestHighDate: o.hhDate,
          displaySuppressed: cp?.displaySuppressed ?? false,
        });
      }
      // Per the user's own finding (2026-12-16): a nested BAR ENTRY still
      // open with no later SAR is a live position -- reported like a still
      // open TAR ENTRY, not dropped. Confirmed real-data (SUNPHARMA, window
      // B.4): BAR ENTRY 29/04/2026, open at the end of the data.
      if (laterSar === undefined) {
        live.push({
          wtfLabel: w.wtfLabel,
          wtfFormationDate: w.formationDate,
          side: "BAR ENTRY",
          since: o.entryDate,
          activationPrice: o.entryPrice,
          stopLoss: o.refLow,
          highestHigh: o.hh,
          highestHighDate: o.hhDate,
          displaySuppressed: cp?.displaySuppressed ?? false,
        });
      }
      const until = laterSar !== undefined ? laterSar.date : null;
      if (nestedHold === undefined || until === null || (nestedHold !== null && until > nestedHold)) nestedHold = until;
      const prevUntil = openTarEntryUntilByLetter.get(gateLetter);
      if (prevUntil === undefined || (prevUntil !== null && (until === null || until > prevUntil))) openTarEntryUntilByLetter.set(gateLetter, until);
    }
    // Feed THIS window's own TAR ENTRY open/close status into the
    // gate above, for whatever LATER window (same letter) comes next.
    // A within-window close (results) already correctly reflects a
    // SAR 2 that fell inside this window's own bound (simulateWindow's
    // own sarExitAtFor); one that falls AFTER this window's own bound
    // is picked up here via the same unbounded `sarExitsByLetter` the
    // later live-widening pass below also uses.
    // The LATEST TAR ENTRY of this window (a reactivation after an SL is a
    // later row) decides how long it stays open.
    const thisWindowTarEntry = results
      .slice(resultsBefore)
      .filter((r) => r.side === "TAR ENTRY")
      .sort((a, b) => (a.entryDate < b.entryDate ? -1 : a.entryDate > b.entryDate ? 1 : 0))
      .pop();
    const thisWindowTarEntryLive = windowLive.find((l) => l.side === "TAR ENTRY");
    // A TAR ENTRY that SL'd and then reactivated is still open: its live
    // (latest) state wins over the earlier closed row. Confirmed real-data
    // (ICICIBANK.NS, window F.5): TAR ENTRY 03/04/2023, SL 10/04/2023,
    // reactivated 12/04/2023 and open until the SAR of 13/01/2025 -- no
    // new BAR THEORY entry for F.6 .. F.9 in between.
    if (thisWindowTarEntry !== undefined && thisWindowTarEntryLive === undefined) {
      openTarEntryUntilByLetter.set(gateLetter, thisWindowTarEntry.exitDate);
    } else if (thisWindowTarEntryLive !== undefined) {
      const laterSar = (sarExitsByLetter.get(gateLetter) ?? []).find((s) => s.date > thisWindowTarEntryLive.since);
      openTarEntryUntilByLetter.set(gateLetter, laterSar ? laterSar.date : null);
    }
    // Per the user's own rule ("Unless there is no exit for earlier BAR
    // THEORY, new BAR ENTRY will not be possible"): this window's
    // still-open nested BAR ENTRY keeps holding later windows back even
    // when this window's own TAR ENTRY closed earlier. Confirmed real-data
    // (SUNPHARMA, window B.4): TAR ENTRY SL 02/04/2026, BAR ENTRY
    // 29/04/2026 still open -- BAR(B.5) 15/06/2026 gets no BAR THEORY.
    if (nestedHold !== undefined) {
      const cur = openTarEntryUntilByLetter.get(gateLetter);
      if (cur === undefined || nestedHold === null || (cur !== null && nestedHold > cur)) openTarEntryUntilByLetter.set(gateLetter, nestedHold);
    }
    // Live status is suppressed only when THIS window's own TAR/TAR
    // ENTRY genuinely died with it -- "BAR SL"/"SAR 2 confirmed" are
    // decisive WTF-side failures, same "once WTF fails, DTF tracking
    // freezes" principle as everywhere else. A fresh "new BAR" reform
    // is NOT that: it only means a separate, new window starts
    // governing future position-openings -- it says nothing about
    // whether THIS window's own already-open TAR ENTRY actually closed.
    // Confirmed real-data bug (BSE.NS): the 2023-04-03 window's own TAR
    // ENTRY (opened 2023-04-26) was still open, uninterrupted, every
    // single day through the window's own end (2024-01-29, superseded
    // by a fresh BAR) -- 9 months of a genuinely live position reported
    // nowhere at all, because this check only ever looked at
    // `endDate === null`.
    if (w.endDate === null || w.endReason === "new BAR") live.push(...windowLive);
  }

  // A TAR ENTRY left "live" above (window superseded by a fresh "new
  // BAR", per that branch's own comment -- NOT a decisive WTF failure,
  // so the position's own DTF tracking does not freeze) can still have
  // a REAL SAR exit waiting for it, dated AFTER this window's own
  // endDate -- `sarExitAtFor` above is bounded to `[formationDate,
  // w.endDate]`, the same bound `simulateWindow` itself runs under, so
  // a SAR firing later (off either a FRESH RED2's own watch, or a
  // BAR-SL2-anchored one from a later WTF BAR/BAR2/BAR SL2 cascade) is
  // never even looked up for this window, let alone applied. Per the
  // user's own rule: "the exit [for a TAR ENTRY still open when a new
  // BAR forms] will be either TAR ENTRY SL or next RED2->SAR->SAR2 or
  // RED2->BAR->BAR2->BAR SL2->SAR->SAR2." `sarExitsByLetter` is already
  // the UNBOUNDED, whole-letter list (same one `sarExitAtFor` reads
  // from) -- this just re-consults it without the window's own cutoff.
  // Confirmed real-data (IRCTC.NS, letter D): TAR ENTRY 2023-04-18 is
  // left "live" through window D.3's own "new BAR" end (2024-07-08,
  // that fresh BAR's own bare SL 2024-07-15, no SAR 2 -- no entry from
  // IT at all), but RED2(2024-06-03)'s OWN SAR watch (never killed by a
  // fresh BAR 2, since that RED2's own BAR never escalated past BAR 1)
  // fires SAR 2024-10-22 -> SAR 2 2024-10-23 -- THAT is the real exit
  // for the 2023-04-18 TAR ENTRY, not "still open" forever.
  for (let li = live.length - 1; li >= 0; li--) {
    const l = live[li];
    if (l.side !== "TAR ENTRY") continue;
    const letter = l.wtfLabel.split(".")[0];
    const laterSar = (sarExitsByLetter.get(letter) ?? []).find((s) => s.date > l.since);
    if (laterSar === undefined) continue;
    live.splice(li, 1);
    results.push({
      wtfLabel: l.wtfLabel,
      wtfFormationDate: l.wtfFormationDate,
      side: "TAR ENTRY",
      entryDate: l.since,
      entryPrice: l.activationPrice,
      exitType: "TAR EXIT",
      exitDate: laterSar.date,
      exitPrice: laterSar.price,
      highestHigh: l.highestHigh,
      highestHighDate: l.highestHighDate,
      displaySuppressed: l.displaySuppressed,
    });
  }

  // Fold BAR THEORY's own TAR ENTRY dates into the SAME per-letter
  // "ever escalated" map `findReinterpretedWindows` seeded with Stage
  // 2's own BAR ENTRY/PBAR ENTRY -- only available now that `results`/
  // `live` are known (see that map's own comment). A real BAR-theory
  // TAR ENTRY is just as genuine an escalated position as Stage 2's,
  // on a different track -- confirmed real-data (DIXON.NS, RED2(A)
  // 2022-01-24): letter A's own BAR-theory TAR ENTRY ran 2021-10-01 to
  // 2022-01-27, three weeks before this RED2's first SAR (2022-02-18);
  // Stage 2 alone (last closed 2021-08-23) would have wrongly failed
  // this gate.
  for (const r of results) {
    if (r.side !== "TAR ENTRY") continue;
    const letter = r.wtfLabel.split(".")[0];
    const list = everEscalatedDates.get(letter);
    if (list) list.push(r.entryDate);
    else everEscalatedDates.set(letter, [r.entryDate]);
  }
  for (const l of live) {
    if (l.side !== "TAR ENTRY") continue;
    const letter = l.wtfLabel.split(".")[0];
    const list = everEscalatedDates.get(letter);
    if (list) list.push(l.since);
    else everEscalatedDates.set(letter, [l.since]);
  }
  function everEscalatedBefore(letter: string, date: string): boolean {
    const list = everEscalatedDates.get(letter);
    if (!list) return false;
    return list.some((d) => d <= date);
  }
  const gatedOutGroups = new Set<string>();
  for (const g of firstSarByGroup) {
    if (!everEscalatedBefore(g.letter, g.firstSarDate)) gatedOutGroups.add(`${g.letter}|${g.red2Date}`);
  }
  // Per the user's own rule: "BAR SL2 takes precedence" when a RED2 and
  // a BAR SL2 confirm for the SAME letter on the SAME date -- the
  // RED2's own SAR watch (which keeps running past SAR 2, per Rule 1)
  // is suppressed entirely in favor of the BAR-SL2-anchored watch
  // (which stays terminal at SAR 2, per the user's own correction).
  // Confirmed real-data (ICICIBANK.NS, letter C): 2008-06-02 BAR SL2
  // and RED2 coincide -- the SAR/SAR 2 that follows (06-27/06-30) must
  // stop there, not continue into INVALID SAR/INVALID SAR ENTRY.
  const barSl2DateSetByLetter = new Map<string, Set<string>>();
  for (const sl2 of barSl2Events) {
    const set = barSl2DateSetByLetter.get(sl2.letter);
    if (set) set.add(sl2.date);
    else barSl2DateSetByLetter.set(sl2.letter, new Set([sl2.date]));
  }
  const coincidedWithBarSl2 = new Set<string>();
  for (const g of firstSarByGroup) {
    if (barSl2DateSetByLetter.get(g.letter)?.has(g.red2Date)) {
      gatedOutGroups.add(`${g.letter}|${g.red2Date}`);
      coincidedWithBarSl2.add(`${g.letter}|${g.red2Date}`);
    }
  }
  // Per the user's own rule: once a NEWER red2/BAR-SL2-anchored episode's
  // own SAR confirms for a letter, any OLDER episode's still-running SAR
  // watch for that SAME letter is superseded from that date onward --
  // its own ladder (including an already-open INVALID SAR ENTRY) can no
  // longer produce a real event, including its own eventual SL.
  // Confirmed real-data (ICICIBANK.NS, letter C): RED2(2006-04-10)'s own
  // INVALID SAR ENTRY (opened 2006-07-31) must not SL on 2008-07-15 --
  // the 2008-06-02 BAR SL2's own fresh SAR already confirmed on
  // 2008-06-27, superseding the older episode from that date.
  const supersededFrom = new Map<string, string>();
  for (const older of firstSarByGroup) {
    for (const newer of firstSarByGroup) {
      if (newer.letter !== older.letter || newer.red2Date <= older.red2Date) continue;
      const key = `${older.letter}|${older.red2Date}`;
      const existing = supersededFrom.get(key);
      if (existing === undefined || newer.firstSarDate < existing) supersededFrom.set(key, newer.firstSarDate);
    }
  }
  // Per the user's own rules (2026-12-03): a NEWER BAR SL2's own first
  // SAR supersedes an older RED2 ladder of the same letter the same way a
  // newer RED2's does ("If RED 2 - SAR or BAR SL 2 - SAR occurs than later
  // INVALID SAR ENTRY SL should not occur"); and once a BAR SL2's own SAR
  // 2 confirms, "Any earlier INVALID SAR ENTRY, OR BAR ENTRY, OR TAR ENTRY
  // WILL BE TERMINATED ONCE SAR 2 CONFIRMS" -- every RED2 ladder of that
  // letter formed before it ends there. A same-day SAR the RED2 ladder
  // itself also fires is the same event, not a newer one.
  {
    const ownSarDates = new Map<string, Set<string>>();
    for (const c of hiddenRed2SarCheckpointsUngated) {
      if (c.label !== "SAR") continue;
      const key = `${c.letter}|${c.red2Date}`;
      const set = ownSarDates.get(key);
      if (set) set.add(c.date);
      else ownSarDates.set(key, new Set([c.date]));
    }
    const barSl2FirstSar = new Map<string, { letter: string; barSl2Date: string; date: string }>();
    for (const c of barSl2SarCheckpoints) {
      if (c.label !== "SAR" || barSl2FirstSar.has(c.barSl2Label)) continue;
      barSl2FirstSar.set(c.barSl2Label, { letter: c.letter, barSl2Date: c.barSl2Date, date: c.date });
    }
    const groups = new Set(hiddenRed2SarCheckpointsUngated.map((c) => `${c.letter}|${c.red2Date}`));
    for (const key of groups) {
      const [letter, red2Date] = key.split("|");
      let cut: string | null = null;
      for (const f of barSl2FirstSar.values()) {
        if (f.letter !== letter || f.barSl2Date <= red2Date || f.date <= red2Date) continue;
        if (ownSarDates.get(key)?.has(f.date)) continue;
        if (cut === null || f.date < cut) cut = f.date;
      }
      for (const w of letterLineageConcludedWindows) {
        if (w.letter !== letter || w.sinceDate <= red2Date) continue;
        // Strictly after the SAR 2 day itself.
        const after = dtfDays.find((d) => d.date > w.sinceDate)?.date ?? null;
        if (after !== null && (cut === null || after < cut)) cut = after;
      }
      if (cut === null) continue;
      const existing = supersededFrom.get(key);
      if (existing === undefined || cut < existing) supersededFrom.set(key, cut);
    }
  }
  const hiddenRed2SarCheckpoints = hiddenRed2SarCheckpointsUngated
    .filter((c) => {
      if (gatedOutGroups.has(`${c.letter}|${c.red2Date}`)) return false;
      const supersedeDate = supersededFrom.get(`${c.letter}|${c.red2Date}`);
      return supersedeDate === undefined || c.date < supersedeDate;
    })
    .concat(
      // The BAR-SL2-anchored watch takes the suppressed RED2's place for
      // display, under the SAME {letter, red2Date} key so every other
      // consumer (invalidSarEntryActiveWindows, supersession above) sees
      // one consistent ladder rather than a gap.
      barSl2SarCheckpoints
        .filter((c) => coincidedWithBarSl2.has(`${c.letter}|${c.barSl2Date}`))
        .map((c) => ({ letter: c.letter, date: c.date, label: c.label, price: c.price, level: c.level, red2Date: c.barSl2Date }))
    );

  // Per-(letter, triggering RED2) "INVALID SAR ENTRY active" windows,
  // derived from hiddenRed2SarCheckpoints -- per the user's own rule:
  // "once INVALID SAR ENTRY IS CONFIRMED THEN TAR ENTRY CANNOT OCCUR FOR
  // THE BAR that has occurred after the RED 2 for which SAR - INVALID
  // SAR - INVALID SAR ENTRY IS ACTIVE. However, it is important to
  // record. But at the backend." Scoped to the SPECIFIC RED2 that
  // produced it (`red2Date`), NOT blanket by letter -- the user's own
  // correction: a letter can have several sequential RED2 cycles over
  // time, and an active INVALID SAR ENTRY from ONE of them must only
  // mute the ONE BAR-theory window that formed after THAT RED2, not
  // every other sub-window the same letter ever produces. A caller
  // matches a given BAR-theory window to its own governing RED2 (the
  // latest RED2(letter) dated before that window's own formation --
  // see `barTheorySuppressed`'s own comment at its call sites) rather
  // than matching on letter alone. BAR THEORY's own TAR/TAR ENTRY/BAR/
  // BAR ENTRY (and their own SLs/RED1/RED2) stay fully computed
  // (barTheoryCheckpoints/results/live above are untouched) -- only a
  // caller building the display ledger drops their text for this
  // stretch.
  const invalidSarEntryActiveWindows: { letter: string; red2Date: string; sinceDate: string; untilDate: string | null }[] = [];
  {
    const byGroup = new Map<string, { date: string; label: string }[]>();
    for (const c of hiddenRed2SarCheckpoints) {
      const key = `${c.letter}|${c.red2Date}`;
      const list = byGroup.get(key);
      if (list) list.push(c);
      else byGroup.set(key, [c]);
    }
    for (const [key, list] of byGroup) {
      const [letter, red2Date] = key.split("|");
      list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      let openSince: string | null = null;
      for (const c of list) {
        if (c.label === "INVALID SAR ENTRY") {
          if (openSince === null) openSince = c.date;
        } else if (c.label === "INVALID SAR ENTRY SL" && openSince !== null) {
          invalidSarEntryActiveWindows.push({ letter, red2Date, sinceDate: openSince, untilDate: c.date });
          openSince = null;
        }
      }
      if (openSince !== null) invalidSarEntryActiveWindows.push({ letter, red2Date, sinceDate: openSince, untilDate: null });
    }
  }

  // The SAME "INVALID SAR ENTRY active" tracking as above, just for the
  // OTHER ladder: BAR-SL2-anchored (`barSl2SarCheckpoints`, built above
  // from the identical postBarSl2Race checkpoints `sarExitsByLetter`
  // already reads) rather than RED2-anchored. Per the user's own rule,
  // both ladders independently win over TAR/TAR ENTRY and BAR/BAR ENTRY
  // the same way -- a window governed by a BAR SL2 (not a RED2) must be
  // muted the identical way while THAT BAR SL2's own INVALID SAR ENTRY
  // is active. Scoped to {letter, barSl2Date}, mirroring
  // invalidSarEntryActiveWindows' own {letter, red2Date} scoping.
  const invalidSarEntryActiveWindowsBarSl2: { letter: string; barSl2Date: string; sinceDate: string; untilDate: string | null }[] = [];
  {
    const byGroup = new Map<string, { date: string; label: string }[]>();
    for (const c of barSl2SarCheckpoints) {
      const key = `${c.letter}|${c.barSl2Date}`;
      const list = byGroup.get(key);
      if (list) list.push(c);
      else byGroup.set(key, [c]);
    }
    for (const [key, list] of byGroup) {
      const [letter, barSl2Date] = key.split("|");
      list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      let openSince: string | null = null;
      for (const c of list) {
        if (c.label === "INVALID SAR ENTRY") {
          if (openSince === null) openSince = c.date;
        } else if (c.label === "INVALID SAR ENTRY SL" && openSince !== null) {
          invalidSarEntryActiveWindowsBarSl2.push({ letter, barSl2Date, sinceDate: openSince, untilDate: c.date });
          openSince = null;
        }
      }
      if (openSince !== null) invalidSarEntryActiveWindowsBarSl2.push({ letter, barSl2Date, sinceDate: openSince, untilDate: null });
    }
  }

  // Which RED2 governs each BAR-theory window -- "the BAR that occurred
  // after the RED 2" (the user's own phrase): the LATEST RED2(letter)
  // dated strictly before this window's own formation. A caller matches
  // each BAR-theory event to its OWN window's governing RED2 date, then
  // to that SPECIFIC RED2's own invalidSarEntryActiveWindows entry --
  // never by letter alone (see invalidSarEntryActiveWindows' own
  // comment). RED2 dates are read off hiddenRed2SarCheckpoints itself
  // (every RED2 whose SAR watch passed the Point 1 PRIME-TREND-active
  // gate produces at least one checkpoint, even a bare ratchet) rather
  // than re-deriving them from the raw trace a second time.
  const red2DatesByLetter = new Map<string, string[]>();
  for (const c of hiddenRed2SarCheckpoints) {
    const list = red2DatesByLetter.get(c.letter);
    if (list) {
      if (!list.includes(c.red2Date)) list.push(c.red2Date);
    } else {
      red2DatesByLetter.set(c.letter, [c.red2Date]);
    }
  }
  for (const list of red2DatesByLetter.values()) list.sort();
  // Carries the window's own formationDate: a wtfLabel (e.g. "C.3") is
  // recycled across decades, so label alone does not identify a window.
  const windowGoverningRed2: { wtfLabel: string; formationDate: string; red2Date: string | null }[] = [];
  for (const w of windows) {
    const letter = w.wtfLabel.split(".")[0];
    const dates = red2DatesByLetter.get(letter) ?? [];
    let governing: string | null = null;
    for (const d of dates) {
      if (d < w.formationDate) governing = d;
      else break;
    }
    windowGoverningRed2.push({ wtfLabel: w.wtfLabel, formationDate: w.formationDate, red2Date: governing });
  }

  // Which BAR SL2 governs each BAR-theory window -- the mirror of
  // `windowGoverningRed2` above, for the OTHER anchor a window's own
  // INVALID SAR ENTRY suppression can come from (see
  // invalidSarEntryActiveWindowsBarSl2's own comment). The LATEST
  // BAR-SL2(letter) dated strictly before this window's own formation --
  // excluding any BAR SL2 that is itself noise (formed with no genuine
  // REAR/Stage-1-restart reengagement after this letter's own prior
  // conclusion -- see letterLineageConcludedWindows' and
  // owningSl2DateForLetter's own comments, same consistency fix applied
  // here): a window can only ever have FORMED outside such a gap to
  // begin with (rawWindows/reinterpretedWindows already exclude a
  // formation inside one), so a noise BAR SL2 sitting inside that same
  // gap must never be picked as "governing" it either.
  const barSl2DatesByLetter = new Map<string, string[]>();
  for (const sl2 of barSl2Events) {
    const isNoise = letterLineageConcludedWindows.some(
      (c) => c.letter === sl2.letter && sl2.date >= c.sinceDate && (c.untilDate === null || sl2.date < c.untilDate)
    );
    if (isNoise) continue;
    const list = barSl2DatesByLetter.get(sl2.letter);
    if (list) {
      if (!list.includes(sl2.date)) list.push(sl2.date);
    } else {
      barSl2DatesByLetter.set(sl2.letter, [sl2.date]);
    }
  }
  for (const list of barSl2DatesByLetter.values()) list.sort();
  const windowGoverningBarSl2: { wtfLabel: string; barSl2Date: string | null }[] = [];
  for (const w of windows) {
    const letter = w.wtfLabel.split(".")[0];
    const dates = barSl2DatesByLetter.get(letter) ?? [];
    let governing: string | null = null;
    for (const d of dates) {
      if (d < w.formationDate) governing = d;
      else break;
    }
    windowGoverningBarSl2.push({ wtfLabel: w.wtfLabel, barSl2Date: governing });
  }

  // Per-letter "a BAR THEORY entry (TAR ENTRY or the nested BAR1->BAR2
  // route's own BAR ENTRY) is currently open" intervals -- EITHER track,
  // OR'd together, across every window this letter's own lineage ever
  // produces. Per the user's own rule: "If BAR THEORY entry is in
  // progress and has occurred before the PRIME TREND BAR ENTRY then
  // PRIME TREND entry cannot overlap the BAR ENTRY." A caller (currently
  // only computePrimeTrend, via its own optional `barTheoryOpenAt`
  // parameter) uses this to hold PRIME TREND's own BAR/BAR ENTRY ladder
  // back from escalating into a real BAR ENTRY while BAR THEORY already
  // holds an older, still-open position for the SAME letter -- "the BAR
  // ENTRY higher high will keep rising" (climbing quietly, never
  // escalating) until that BAR THEORY position itself closes, whether
  // naturally or via SAR (which, per postBarSl2Race's own SAR-exit rule,
  // then also permanently retires PRIME TREND's own ladder for the rest
  // of this instance anyway -- "new entry will be from the BAR THEORY").
  // Confirmed real-data (ICICIBANK.NS, letter C): TAR ENTRY opens
  // 2004-09-21 and is still open when PRIME TREND's own BAR/BAR ENTRY
  // ladder would otherwise have escalated on 2004-12-24 and again on
  // 2005-03-02/03 -- both must stay suppressed (quiet climb only) for as
  // long as this TAR ENTRY (or whatever BAR-theory position eventually
  // takes over its own active-display slot) remains open.
  const barTheoryOpenIntervals: { letter: string; sinceDate: string; untilDate: string | null }[] = [];
  {
    type Ev = { date: string; letter: string; delta: 1 | -1 };
    const events: Ev[] = [];
    for (const r of results) {
      if (r.side !== "TAR ENTRY" && r.side !== "BAR ENTRY") continue;
      const letter = r.wtfLabel.split(".")[0];
      events.push({ date: r.entryDate, letter, delta: 1 });
      events.push({ date: r.exitDate, letter, delta: -1 });
    }
    for (const l of live) {
      if (l.side !== "TAR ENTRY") continue;
      events.push({ date: l.since, letter: l.wtfLabel.split(".")[0], delta: 1 });
      // No matching -1 -- still open through the end of this data.
    }
    const byLetter = new Map<string, Ev[]>();
    for (const e of events) {
      const list = byLetter.get(e.letter);
      if (list) list.push(e);
      else byLetter.set(e.letter, [e]);
    }
    for (const [letter, list] of byLetter) {
      // Opens (+1) sort before closes (-1) on the SAME date -- a position
      // that both opens and closes the same day as another track's own
      // open/close must never register a false "both closed" gap.
      list.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : b.delta - a.delta));
      let depth = 0;
      let openSince: string | null = null;
      for (const e of list) {
        const wasOpen = depth > 0;
        depth += e.delta;
        const isOpen = depth > 0;
        if (!wasOpen && isOpen) openSince = e.date;
        else if (wasOpen && !isOpen) {
          barTheoryOpenIntervals.push({ letter, sinceDate: openSince as string, untilDate: e.date });
          openSince = null;
        }
      }
      if (openSince !== null) barTheoryOpenIntervals.push({ letter, sinceDate: openSince, untilDate: null });
    }
  }

  // --- wtfJuniorTerminations: senior-over-junior tier-escalation gate,
  // spanning WTF and DTF tiers together -- see this field's own comment
  // on the return type above. ---
  const wtfJuniorTerminations: { letter: string; bornDate: string; terminatedAt: string }[] = [];
  const wtfSpanLifetimes: { letter: string; bornDate: string; effectiveDeathDate: string | null }[] = [];
  {
    // Race-aware trace (DTF-informed), matching the one computeStage1Checkpoints/
    // computePrimeTrend themselves use internally (via prepare()) and the
    // one the real WTF ledger displays -- the plain wtfTrace above (no
    // dtfDays) does not show every sibling the race mechanism produces
    // (confirmed real-data: TZ GREEN(E) 26/11/12 is invisible in the
    // plain trace, only the race-aware one shows it), so matching
    // formationDate/letter against it here would silently miss spans.
    const raceAwareTrace = runWtfTrace(wtfDays, undefined, undefined, dtfDays);
    type Span = { letter: string; bornDate: string; tier: number; diedAt: string | null; greenSlDate: string | null; tierDates: { tier: number; date: string; endDate?: string | null }[] };
    const spans: Span[] = [];
    const spansByLetter = new Map<string, Span[]>();
    for (const entry of raceAwareTrace) {
      for (const e of entry.events) {
        const spawnMatch = /^TZ GREEN\(([A-Za-z0-9]+)\)$/.exec(e);
        if (spawnMatch) {
          const letter = spawnMatch[1];
          const span: Span = { letter, bornDate: entry.day.date, tier: 1, diedAt: null, greenSlDate: null, tierDates: [{ tier: 1, date: entry.day.date }] };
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
          // A "TZ BUY(letter)" landing while this span is already
          // marked dead is evalBuy's own reactivation branch firing,
          // not the original formation -- clear diedAt, the same way
          // the real Buy object resets its own internal state on
          // reactivation. Without this, a span that died once (e.g.
          // D's own 2013-07-29 TZ BUY SL) stays "dead" here forever,
          // even after genuinely reactivating and climbing again --
          // confirmed real-data (ICICIBANK.NS, letter D): without this
          // reset, D's own later BAR ENTRY (2014-07-01) was silently
          // skipped as a termination trigger entirely.
          if (kind !== "RED" && span.diedAt !== null) span.diedAt = null;
          const tier =
          kind === "RED" ? 2 : kind === "TZ BUY" ? 3 : kind === "REAR" || kind === "REAR RE-ENTER" ? 3.5 : kind === "TZ BUY 2" ? 4 : 4.5;
          span.tierDates.push({ tier, date: entry.day.date });
          continue;
        }
        // Natural death (for tier/termination purposes only) -- this
        // specific span is done trying to climb from here on, regardless
        // of what tier it reached, and is never a termination TARGET
        // again. This does NOT by itself free the letter for a brand-new
        // spawn: per the user's own rule, "TZ BUY SL/TZ BUY 2 SL etc,
        // whether before or after PRIME TREND activation, should not
        // allow spawn eligibility to reuse the same letter" -- only a
        // literal TZ GREEN SL (tracked separately below as greenSlDate)
        // or senior-over-junior termination releases the letter itself.
        const dm = /^(?:TZ GREEN SL|TZ BUY SL|TZ BUY 2 SL)\(([A-Za-z0-9]+)\)$/.exec(e);
        if (dm) {
          const list = spansByLetter.get(dm[1]);
          const span = list && list.length > 0 ? list[list.length - 1] : undefined;
          if (span !== undefined && span.diedAt === null) span.diedAt = entry.day.date;
        }
        const gsl = /^TZ GREEN SL\(([A-Za-z0-9]+)\)$/.exec(e);
        if (gsl) {
          const list = spansByLetter.get(gsl[1]);
          const span = list && list.length > 0 ? list[list.length - 1] : undefined;
          if (span !== undefined && span.greenSlDate === null) span.greenSlDate = entry.day.date;
        }
      }
    }
    // DTF TZ BUY (Stage 1, tier 5) -- matched to its owning span by exact
    // formationDate (that span's own "TZ BUY 2" date), never by bare
    // letter alone (recycled across decades). EVERY "TZ BUY" checkpoint
    // in this instance's own ladder is its own termination trigger, not
    // just the first -- a later reconfirmation (after an intervening
    // "TZ BUY SL") is just as real a tier-5 escalation as the original.
    // Confirmed real-data (ICICIBANK.NS, letter D): DTF TZ BUY confirms
    // 2010-08-19, SL's 2010-08-27, reconfirms 2010-09-06 -- the SAME day
    // TZ GREEN(E) spawns -- so E must be terminated same-day (same-day
    // senior-precedence) off this reconfirmation, not left alive until
    // D's later BAR ENTRY (2010-09-13) is reached instead.
    for (const inst of computeStage1Checkpoints(wtfRows, dtfRows)) {
      const owner = (spansByLetter.get(inst.letter) ?? []).find((s) => s.tierDates.some((td) => (td.tier === 4 || td.tier === 4.5) && td.date === inst.formationDate));
      if (owner === undefined) continue;
      inst.checkpoints.forEach((c, i) => {
        if (c.label === "TZ BUY") owner.tierDates.push({ tier: 5, date: c.date, endDate: stage1TzBuyEndDate(inst.checkpoints, i) });
      });
    }
    // DTF BAR ENTRY (tier 6) -- same exact-formationDate match, from
    // computePrimeTrend's own TZ BUY 2 family, level-0 "BAR ENTRY" rows.
    // DTF BAR (tier 5.5): Stage 2's own BAR, ended by its own bare SL.
    for (const inst of computeDtfBarEvents(wtfRows, dtfRows)) {
      const owner = (spansByLetter.get(inst.letter) ?? []).find((sp) => sp.tierDates.some((td) => (td.tier === 4 || td.tier === 4.5) && td.date === inst.formationDate));
      if (owner === undefined) continue;
      inst.events.forEach((e, i) => {
        if (e.open) return;
        const end = inst.events.slice(i + 1).find((x) => x.open);
        owner.tierDates.push({ tier: 5.5, date: e.date, endDate: end !== undefined ? end.date : null });
      });
    }
    for (const r of computePrimeTrend(wtfRows, dtfRows)) {
      if (r.side !== "BAR ENTRY" || r.level !== 0) continue;
      const owner = (spansByLetter.get(r.letter) ?? []).find((s) => s.tierDates.some((td) => (td.tier === 4 || td.tier === 4.5) && td.date === r.wtfFormationDate));
      if (owner === undefined) continue;
      owner.tierDates.push({ tier: 6, date: r.entryDate, endDate: r.exitType !== "still open" ? r.exitDate : null });
    }
    // ...and PRIME TREND's own BAR / BAR ENTRY that re-forms after its SAR.
    // Confirmed real-data (LT, E): BAR 15/07/2021, BAR ENTRY 22/07/2021 end
    // junior F (TZ BUY 12/07/2021).
    for (const inst of computePrimeTrendCheckpoints(wtfRows, dtfRows)) {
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
    const allTierEvents: { span: Span; tier: number; date: string; endDate: string | null }[] = [];
    for (const s of spans) for (const td of s.tierDates) allTierEvents.push({ span: s, tier: td.tier, date: td.date, endDate: td.endDate ?? null });
    allTierEvents.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.tier - b.tier));

    const wtfDatesForWeekCheck = wtfDays.map((d) => d.date);
    for (const ev of allTierEvents) {
      if (terminated.has(ev.span)) continue;
      if (ev.span.diedAt !== null && ev.span.diedAt <= ev.date) continue;
      if (ev.tier > ev.span.tier) ev.span.tier = ev.tier;
      const dtfWeekStart = ev.tier >= 5 ? containingWeekStart(wtfDatesForWeekCheck, ev.date) : null;
      for (const other of spans) {
        if (other === ev.span || terminated.has(other)) continue;
        if (other.bornDate <= ev.span.bornDate) continue; // only senior-over-junior
        if (other.bornDate > ev.date) continue; // other not yet spawned as of this event
        if (other.diedAt !== null && other.diedAt <= ev.date) continue; // already dead on its own terms
        // Shared rule with the engine's own gate (primeTrend.ts's
        // juniorEndedBySenior): a senior escalating ABOVE the level the
        // junior has reached ends it at once on any date (ICICIBANK.NS:
        // TZ BUY(C) 14/07/2003 terminates TZ GREEN(D) 12/05/2003); a
        // junior at or above the senior's new level ends only on the SAME
        // day; a senior DTF escalation in the junior's own birth week
        // counts only if still standing at that week's close.
        if (juniorEndedBySenior(ev, other, dtfWeekStart, wtfDatesForWeekCheck)) {
          terminated.add(other);
          wtfJuniorTerminations.push({ letter: other.letter, bornDate: other.bornDate, terminatedAt: ev.date });
        }
      }
    }

    // Per the user's own rule: "unless a particular cycle's TZ GREEN SL
    // [triggers], its LETTER cannot be used again" -- TZ BUY SL / TZ BUY
    // 2 SL, whether before or after PRIME TREND activation, do NOT
    // release the letter for a brand-new spawn; only a literal TZ GREEN
    // SL (greenSlDate) or senior-over-junior termination does. A caller
    // that wants to DISPLAY the corrected next-available letter (not
    // just suppress a terminated junior's own events) needs each span's
    // own effective end date, whichever of those two came first.
    for (const s of spans) {
      const terminatedEntry = wtfJuniorTerminations.find((t) => t.letter === s.letter && t.bornDate === s.bornDate);
      const effectiveDeathDate =
        s.greenSlDate !== null && (terminatedEntry === undefined || s.greenSlDate <= terminatedEntry.terminatedAt)
          ? s.greenSlDate
          : terminatedEntry?.terminatedAt ?? null;
      wtfSpanLifetimes.push({ letter: s.letter, bornDate: s.bornDate, effectiveDeathDate });
    }
  }

  // Per the user's own rule: re-tagging a letterLineageConcludedWindows
  // simulated ladder under the SAME governing letter (w.letter) is
  // wrong -- that letter's own cycle can still reactivate (BAR SL2 only
  // starts a race toward REAR, it does not kill the buy), so if its own
  // real events and this simulated ladder's events ever land on the
  // same date, they would collide under one label. "The letter for
  // cycle which faces BAR SL2 will not be used for next cycle unless
  // its TZ GREEN SL also triggers" -- this simulated ladder needs its
  // OWN fresh letter: the lowest one not currently occupied as of
  // `sinceDate`, same convention as the live engine's own lowestFreeId,
  // and same natural-death-or-termination occupancy model as
  // wtfSpanLifetimes above (a dormant junior that was superseded via
  // wtfJuniorTerminations but never literally hit its own "TZ GREEN SL"
  // must count as free, not occupied forever -- confirmed real-data,
  // ICICIBANK.NS: a from-scratch model keyed only on literal "TZ GREEN
  // SL" text wrongly walked all the way to letter J here, since B/D/E/
  // F/G/H/I were all historically terminated/superseded letters that
  // never produced that literal text). `wtfSpanLifetimes` already
  // captures exactly this ("is this letter+bornDate's own life over,
  // whichever of natural death or termination came first"), computed
  // just above -- reused here rather than rebuilt from scratch.
  {
    const wtfDates = wtfDays.map((d) => d.date);
    const rearOrRestartPattern = (letter: string) => new RegExp(`^REAR(?: RE-ENTER)?(?: 2)?(?: SL)?\\(${letter}\\)$|^TZ BUY 2\\(${letter}\\)$`);
    const reengagementTrace = runWtfTrace(wtfDays, undefined, undefined, dtfDays);
    function firstReengagementAfter(letter: string, fromExclusive: string): string | null {
      const pattern = rearOrRestartPattern(letter);
      for (const entry of reengagementTrace) {
        if (entry.day.date <= fromExclusive) continue;
        if (entry.events.some((e) => pattern.test(e))) return entry.day.date;
      }
      return null;
    }
    const realOccupancy = new Map<string, { start: string; end: string | null }[]>();
    for (const s of wtfSpanLifetimes) {
      const list = realOccupancy.get(s.letter) ?? [];
      list.push({ start: s.bornDate, end: s.effectiveDeathDate });
      realOccupancy.set(s.letter, list);
    }
    const simOccupancy = new Map<string, { start: string; end: string | null }[]>();
    function isOccupied(letter: string, date: string): boolean {
      const real = realOccupancy.get(letter) ?? [];
      if (real.some((iv) => date >= iv.start && (iv.end === null || date < iv.end))) return true;
      const sim = simOccupancy.get(letter) ?? [];
      return sim.some((iv) => date >= iv.start && (iv.end === null || date < iv.end));
    }
    function lowestFreeLetterAt(date: string): string {
      let n = 1;
      while (isOccupied(branchLabel(n), date)) n += 1;
      return branchLabel(n);
    }
    const sortedWindows = [...letterLineageConcludedWindows].sort((a, b) => (a.sinceDate < b.sinceDate ? -1 : a.sinceDate > b.sinceDate ? 1 : 0));
    for (const w of sortedWindows) {
      const startDate = containingWeekStart(wtfDates, w.sinceDate);
      if (startDate === null) continue;
      const startIdx = wtfDays.findIndex((d) => d.date === startDate);
      if (startIdx === -1) continue;
      const realUntil = firstReengagementAfter(w.letter, w.sinceDate);
      // DTF-aware, per the user's own rule applied the same way as the
      // real engine: this isolated simulation must ALSO deactivate a
      // junior branch the moment a senior's DTF escalation happens, not
      // run blind to DTF entirely. Without this, the simulation kept
      // producing fabricated events (e.g. "RED1"/"TZ GREEN SL" mapped to
      // an external letter) representing a branch that should have been
      // terminated, the same bug the real engine had before this fix.
      const simTrace = runWtfTrace(wtfDays.slice(startIdx), undefined, undefined, dtfDays);
      // Per the user's own rule: the isolated simulation is a REAL
      // TZEngine run with its own ordinary spawn-eligibility logic, so
      // it can legitimately spawn its OWN distinct sibling letter
      // within this same window (e.g. "TZ GREEN - RED - TZ GREEN B"
      // once a RED fires with no buy formed yet) -- flattening every
      // internal letter it ever produces into ONE external tag would
      // silently merge two genuinely different cycles under one label.
      // Confirmed real-data (ICICIBANK.NS): the simulation's own
      // internal "B" spawning 2008-09-01 (after internal "A"'s own RED
      // 2008-08-18, with A's buy still null) must get its own fresh
      // external letter (E), not reuse A's (D). Each internal top-level
      // letter the simulation ever introduces gets mapped, on first
      // sight, to its own lowest-free external letter as of that exact
      // date -- the SAME internal letter reusing its own slot later
      // (dying and respawning within this window, same as the live
      // engine's own ordinary reuse) keeps the SAME external mapping.
      const internalToExternal = new Map<string, string>();
      for (const entry of simTrace) {
        if (realUntil !== null && entry.day.date >= realUntil) break;
        for (const e of entry.events) {
          const base = e.replace(/\([^)]*\)$/, "");
          if (/HH$/.test(base) || /LL$/.test(base)) continue;
          const letterMatch = /\(([A-Za-z0-9]+)\)$/.exec(e);
          const internalLetter = letterMatch !== null ? letterMatch[1].split(".")[0] : "A";
          let extLetter = internalToExternal.get(internalLetter);
          if (extLetter === undefined) {
            extLetter = lowestFreeLetterAt(entry.day.date);
            internalToExternal.set(internalLetter, extLetter);
          }
          const list = simOccupancy.get(extLetter) ?? [];
          const last = list.length > 0 ? list[list.length - 1] : undefined;
          // Reopen this external letter's own occupancy on a respawn --
          // the SAME internal letter dying (closing it) and later
          // reforming within this same window is a fresh life, same as
          // the live engine's own ordinary letter reuse.
          if (last === undefined || last.end !== null) {
            list.push({ start: entry.day.date, end: null });
            simOccupancy.set(extLetter, list);
          }
          letterLineageConcludedSimEvents.push({ letter: extLetter, date: entry.day.date, label: base });
          if (base === "TZ GREEN SL") {
            const cur = simOccupancy.get(extLetter) as { start: string; end: string | null }[];
            cur[cur.length - 1].end = entry.day.date;
          }
        }
      }
    }
  }

  return {
    windows,
    results,
    live,
    misclassifiedLetters,
    invalidRearWindows,
    hiddenPassthroughEvents,
    hiddenRed2SarCheckpoints,
    barTheoryCheckpoints,
    invalidSarEntryActiveWindows,
    invalidSarEntryActiveWindowsBarSl2,
    windowGoverningRed2,
    windowGoverningBarSl2,
    barTheoryActiveWindows,
    barTheoryOpenIntervals,
    letterLineageConcludedWindows,
    barSl2SarCheckpoints,
    letterLineageConcludedSimEvents,
    wtfJuniorTerminations,
    wtfSpanLifetimes,
  };
}

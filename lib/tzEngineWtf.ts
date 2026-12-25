// TZ BUY -- the TZ ENGINE state machine, extended with TZ BUY 2 / BAR 2 /
// REAR 2 / REAR RE-ENTER 2.
//
// Direct, line-for-line TypeScript port of tz_engine_wtf.py (Python dev
// branch claude/epic-darwin-pxs5s3). This is the theory documented in
// WTF_RULEBOOK.md and is the ONLY engine that has been rigorously verified
// against real OHLC data across many real scrips (KALYANKJIL.NS, PAYTM.NS,
// MAXESTATES.NS, BBOX.NS x3, NSEI, EICHERMOT.NS, ADANIENT.NS, ICICIBANK.NS)
// and repeatedly corrected against real, hand-traced events. It replaces
// both of the site's previous engines (lib/tzEngineBar2Variant.ts, ported
// from an earlier ancestor validated only against a single 2020 dataset,
// and lib/tzEngineNewTheory.ts, an entirely separate, abandoned
// experimental theory that was never verified against real data at all).
//
// Ported faithfully, not reinterpreted -- every condition, ordering, and
// mutation matches the Python original exactly, including its exact
// dict-iteration-order semantics (replicated here via Map, which preserves
// insertion order the same way a Python dict does). See WTF_RULEBOOK.md
// for the full rationale behind every rule. Do not "clean up" or
// re-order anything here without re-verifying byte-for-byte against the
// Python engine on the same inputs.

export const THRESH = 0.2;
export const ANY = 0.01;
export const EPS = 1e-9; // float-precision guard for boundary comparisons

export function branchLabel(nIn: number): string {
  // 1 -> A, 2 -> B, ..., 26 -> Z, 27 -> AA, ... (spreadsheet-column style)
  //
  // IMPORTANT for every comment/example in this file (and in
  // lib/primeTrend.ts, lib/tarTbar.ts) that names a letter like "B" or
  // "C" for a concrete real-data case: that letter is ONLY this
  // function's own bookkeeping id, assigned the moment this engine's
  // (theory-incomplete) spawn rule fires -- canSpawn only ever checks
  // "has a BAR SL2 been confirmed," never whether its own SAR 2 ever
  // arrived. It carries NO theoretical standing by itself. Confirmed
  // real-data (DIXON.NS): "TZ GREEN(B)" stamped 2022-05-30 the moment
  // BAR SL2(A.2) confirmed, but that BAR SL2's own SAR 2 never arrives
  // (reaches INVALID SAR ENTRY 2023-05-23 and stays there) -- so "B" is
  // not a second lineage at all, start to finish; every event under
  // "B"/"B.1"/"B.2"/"B.3" (RED, TZ BUY, TZ BUY 2, RED1/RED2, BAR, BAR 2,
  // BAR SL, BAR SL 2 included) is A's OWN continuing price action,
  // mislabeled by this one bookkeeping bug. A comment that says "letter
  // B's own BAR SL2" below is naming which internal object a date came
  // from, exactly the way a line number names where code lives -- not
  // asserting that a "B lineage" exists.
  let n = nIn;
  let s = "";
  while (n > 0) {
    n -= 1;
    const r = n % 26;
    n = Math.floor(n / 26);
    s = String.fromCharCode(65 + r) + s;
  }
  return s;
}

export interface Day {
  date: string;
  o: number;
  h: number;
  l: number;
  c: number;
}

// ---------------------------------------------------------------------
// State classes -- one per tier, mirroring the Python dataclasses exactly.
// ---------------------------------------------------------------------

export class Red1 {
  active = true;
  constructor(public refHigh: number, public refLow: number) {}
}

/** The "2" confirmation gate, reused identically at every tier: BAR 2,
 * REAR 2, REAR RE-ENTER 2, TZ BUY 2. */
export class Bar2 {
  slActive = false;
  dormant = false; // REAR 2 / REAR RE-ENTER 2 only
  reentryThreshold: number | null = null; // TZ BUY 2 only
  constructor(public refHigh: number, public refLow: number) {}
}

export class BarSL {
  sl2 = false;
  invalidated = false;
  constructor(public refHigh: number, public refLow: number) {}
}

export class BarLineage {
  red1Since = false;
  refHighAtRed1 = 0;
  sl: BarSL | null = null;
  red2Ever = false;
  bar2: Bar2 | null = null;
  // True when this lineage was formed while its branch was dormant (raced
  // out by an actively-leading sibling). Its own HH/LL/SL/SL2/2/2 HH
  // events must keep computing at the backend -- exactly like REAR/REAR 2
  // already do for a raced-out branch -- but stay invisible until the
  // branch legitimately wakes, never surfacing just because an SL/LL-type
  // event happens to be on the always-visible-while-dormant allowlist
  // (that allowlist exists for a lineage that was already visible before
  // going dormant, not one with no prior visible existence at all).
  bornDormant = false;
  // Per the user's own rule (RELIANCE A.5, 13/12/2010): set once this
  // escalated (BAR 2) lineage's BAR SL has had an INVALID BAR SL. It stays
  // dormant below its BAR SL reference low and can re-confirm BAR SL and
  // then BAR SL 2, until a NEWER BAR confirms its own BAR 2.
  revived = false;
  constructor(public label: string, public refHigh: number, public refLow: number) {}
}

export class RearSL {
  entryThreshold = 0;
  constructor(public refLow: number) {}
}

export class Rear {
  red1Since = false;
  refHighAtRed1 = 0;
  sl: RearSL | null = null;
  dormant = false;
  red2Ever = false;
  rear2: Bar2 | null = null;
  constructor(public refHigh: number, public refLow: number) {}
}

export class RearReenterSL {
  entryThreshold = 0;
  constructor(public refLow: number) {}
}

export class RearReenter {
  red1Since = false;
  refHighAtRed1 = 0;
  sl: RearReenterSL | null = null;
  dormant = false;
  red2Ever = false;
  rre2: Bar2 | null = null;
  constructor(public refHigh: number, public refLow: number) {}
}

export class Buy {
  active = true;
  // Dynamic lower bound for the spawn-eligibility check's own "has BAR
  // ENTRY ever been active" question -- starts null (meaning "use
  // this branch's own bornDate," matching the pc's whole lifetime),
  // and gets set to the reactivation candle's own date every time the
  // reactivation branch in evalBuy fires. Without this, a stale "BAR
  // ENTRY was active once, years ago" signal from a PREVIOUS life
  // wrongly keeps spawn eligibility open even while THIS life's own
  // buy is freshly, actively climbing again (TZ BUY 2 just confirmed,
  // buy.active=true) -- confirmed real-data (ICICIBANK.NS, letter D,
  // 12/05/14): TZ GREEN(E) spawned that week purely because BAR ENTRY
  // was once active back in 2013, even though D's CURRENT life (since
  // reactivating 24/03/14) had never reached BAR ENTRY at all yet.
  currentLifeSince: string | null = null;
  red1Ever = false;
  // Per the user's own rule: "TZ GREEN - RED - TZ GREEN B: SPAWN
  // ELIGIBILITY IF RED OCCURS ... Any Green after the RED is always
  // regarded for SPAWN ELIGIBILITY" -- `red1Ever` itself is the wrong
  // signal for this: it toggles back to false the moment INVALID RED1
  // fires (resetRed1Regime), even though RED1 genuinely fired at some
  // point in this buy's current life. This field never resets on
  // invalidation -- only where red1Ever itself resets on a genuine new
  // life (TZ BUY SL / reactivation) -- so spawn eligibility can see
  // "RED1 has happened in this life" even after it is later
  // invalidated. Confirmed real-data (ICICIBANK.NS, letter D): RED1(D)
  // fires 2012-10-08, INVALID RED1(D) fires 2012-10-22 on the SAME
  // candle TZ GREEN(E) tries to spawn -- using red1Ever directly
  // wrongly blocked it.
  everHadRed1ThisLife = false;
  refHighAtRed1 = 0;
  red1: Red1 | null = null;
  tzBuy2: Bar2 | null = null;
  tzBuy2HhMuted = false;
  barLineages: BarLineage[] = [];
  barSubCounter = 0;
  barDeadLabels = new Set<number>();
  // The FIRST lineage (by label) under this buy to confirm genuine BAR
  // SL2 since the last fresh BAR/BAR 2 window -- "winner takes all":
  // per evalBarLineagesProgress's own docstring, whichever lineage's
  // SL2 condition fires first wins, and every OTHER lineage terminates
  // immediately -- REAR forms off the WINNER's own reference, never a
  // later lineage's. Confirmed real-data (ICICIBANK.NS, letter C): BAR
  // SL2(C.5) 2008-06-02 is the winner (reference 176.55); the raw
  // RED1->RED2 unsticking mechanism (see barSl2Log's own comment) keeps
  // mechanically forming more lineages afterward (C.6, C.7, C.8) to
  // avoid permanently jamming the top-level RED1 tracker, and C.6 even
  // reaches its OWN genuine BAR SL2 (2009-02-24) -- but without this
  // field, the REAR-eligibility check treated C.6 as independently
  // eligible too, off its own far lower 97.93 reference, firing a
  // spurious REAR(C) 2009-05-18 that should not have been possible
  // until 176.55 itself cleared. Reset to null everywhere a genuinely
  // fresh BAR/BAR 2 numbering window starts (same sites that reset
  // barSubCounter/barDeadLabels), so a later, separate TZ BUY 2/REAR
  // 2/REAR RE-ENTER 2 era gets its own winner again.
  rearWinnerLabel: string | null = null;
  barPending = false;
  rear: Rear | null = null;
  rearReenter: RearReenter | null = null;
  barHighPool = 0;
  reentryThreshold: number | null = null;
  // Set true the moment RED2 confirms; cleared only once a lineage
  // actually reaches BAR 2 (tier-2 escalation, not just BAR 1). While
  // true, no new RED1 may attach -- confirmed: "once RED1-RED2 has
  // completed, RED1 cannot occur immediately after RED2 unless there is
  // a new BAR1-BAR2. New RED1 only occurs in 2 cases: RED1-INVALID
  // RED1-RED1, or RED1-RED2-BAR1-BAR2-RED1-RED2." A still-active
  // (not-yet-confirmed-or-invalidated) RED1 is unaffected by this flag;
  // it only gates a FRESH attachment after RED2 has confirmed.
  awaitingBar2SinceRed2 = false;
  // Tracks whether `barTheoryAllowed` was false as of the last time
  // evalBuy ran for this buy -- the edge (false -> true, i.e. DTF BAR
  // ENTRY just reactivated) is what triggers forgetting old BAR-THEORY
  // state, not "BAR ENTRY is currently dead" itself. See evalBuy's own
  // comment on why this must be edge-triggered, not level-triggered.
  barTheoryWasBlocked = false;
  constructor(public refHigh: number, public refLow: number) {}
}

export class ParentCycle {
  active = true;
  dormant = false;
  redEver = false;
  refHighAtRed = 0;
  buy: Buy | null = null;
  // Per the user's own direct correction: `redEver` is a one-time,
  // permanent flag for this branch's whole life -- it answers "has this
  // branch EVER had a RED," not "has there been a RED since this
  // senior's most recent escalation." Spawn eligibility's own RED
  // requirement needs the SECOND question: true only between a RED and
  // this senior's NEXT escalation (TZ BUY/TZ BUY 2 confirming), false
  // again the moment that escalation lands, even if no junior captured
  // the window in between. Confirmed real-data (ICICIBANK.NS): RED(C)
  // 2003-03-03 legitimately opens the window for TZ GREEN(D) 2003-05-12
  // (no senior escalated yet); TZ BUY(C) 2003-07-14 closes it again, so
  // a spawn attempt on 2003-07-28 (no RED since) must NOT fire, even
  // though `redEver` has been permanently true since 2003-03-03.
  redSinceEscalation = false;
  primeTrendWasActive = false;

  // Real-data bug (ICICIBANK.NS hypothetical, confirmed): once this
  // branch's own TZ GREEN HH climb first coincides, on the same candle,
  // with a genuine-BAR-SL2 lineage elsewhere reaching its own INVALID
  // BAR HH, this branch's climb is from then on racing over the exact
  // same ground as that lineage's REAR eligibility -- recording its own
  // HH separately is redundant. Sticky once set: "start it from 14/01"
  // (the first coincidence), not re-checked day by day.
  hhAbsorbedByRear = false;
  // Real-data bug (AUROPHARMA.NS branch B): set when this branch's own
  // milestone loses a same-day leadership clash to a rival's TZ BUY 2
  // (TZ BUY 2 outranks every other family in that clash). PURELY a
  // display-suppression marker, read only by the final visible-output
  // filter in process() -- nothing else in the engine ever reads it, and
  // it is never used to decide `dormant`/`active`/destruction for this
  // or any other branch. That separation is deliberate: every attempt to
  // fold this into the actual dormant/active state (even just skipping
  // one contest-loop comparison) changed which branch is the sole
  // non-dormant "leader" on some later candle, which silently re-synced
  // an unrelated, long-dead branch's reactivation threshold to the new
  // leader's current price and fabricated a fresh event out of nothing
  // (confirmed: ICICIBANK.NS and AUROPHARMA.NS both shifted years of
  // branch letters/thresholds from a change that never touched them on
  // paper). This field changes ONLY which text reaches the output; state
  // transitions for every branch stay byte-identical to the unmodified
  // engine.
  outrankedByTzBuy2Rival: number | null = null;
  // The date THIS specific branch itself first spawned (its own TZ
  // GREEN) -- needed because letters get recycled across completely
  // unrelated branches over a long enough history, but barEntryActiveAt/
  // barEntryEverActiveBefore are keyed by bare letter string. Without
  // this, a brand-new branch reusing an old, unrelated letter would
  // wrongly inherit that OLDER branch's own PRIME TREND history.
  // Confirmed real-data (ICICIBANK.NS): a fresh TZ BUY(D) forming
  // 2012-09-10 -- nothing to do with the 2010-2011 D discussed
  // elsewhere in this project -- was wrongly treated as "PRIME TREND
  // activated and SL'd" off that OLDER D's own 2010-09-13..2011-01-10
  // history, killing a perfectly ordinary TZ BUY 2 escalation.
  constructor(public id: number, public seq: number, public refHigh: number, public refLow: number, public bornDate: string) {}
}

type Stage = Buy | BarLineage | Rear | RearReenter;

// TZ BUY 2 variant: "TZ BUY 2(" is explicitly its own milestone -- unlike
// BAR 2/REAR 2/REAR RE-ENTER 2 (none of which trigger the leadership contest).
const MILESTONE_KEYS = ["TZ BUY(", "TZ BUY 2(", "BAR(", "REAR(", "REAR RE-ENTER("];

const SL_LL_KEYS = [
  "TZ GREEN SL(", "TZ GREEN LL(",
  "TZ BUY SL(", "TZ BUY LL(",
  // A dormant cycle's own TZ BUY 2 SL is a real base-tier SL, visible like
  // TZ BUY SL (INDIGO, letter B: TZ BUY 2 SL(B) 30/07/2018 went missing
  // once B was dormant behind junior C).
  "TZ BUY 2 SL(",
  "BAR LL(", "BAR SL(", "BAR SL LL(", "BAR SL2(",
  "REAR LL(", "REAR SL(",
  "REAR RE-ENTER LL(", "REAR RE-ENTER SL(",
  // Real-data bug (ETERNAL.NS branch B): REAR 2/REAR RE-ENTER 2's own
  // confirmation and SL are deliberately NOT in MILESTONE_KEYS (escalating
  // within an already-established REAR/REAR RE-ENTER shouldn't re-trigger
  // the cross-branch leadership contest) -- but that same omission also
  // made them invisible whenever this branch is dormant (confirmed:
  // REAR 2(B) SL'd 22/09/25 and re-entered 06/10/25 both went missing
  // from output once another branch's own milestone made B dormant).
  // Visible-while-dormant and contest-triggering are different concerns;
  // this list (already carrying the escalation-like "BAR SL2(" above)
  // is the right one for passthrough-only.
  "REAR 2(", "REAR 2 SL(",
  "REAR RE-ENTER 2(", "REAR RE-ENTER 2 SL(",
];

export function isMilestone(ev: string): boolean {
  return MILESTONE_KEYS.some((key) => ev.startsWith(key));
}

export function isSlOrLl(ev: string): boolean {
  return SL_LL_KEYS.some((key) => ev.startsWith(key));
}

function labelOf(ev: string): string {
  return ev.slice(ev.indexOf("(") + 1, -1);
}

export interface HiddenEventLogEntry {
  letter: string;
  label: string | null;
  date: string;
  event: "BAR" | "BAR 2" | "BAR SL" | "INVALID BAR SL" | "RED1" | "RED2" | "INVALID RED1";
}

export class TZEngine {
  branches = new Map<number, ParentCycle>();
  private seqCounter = 0;
  private preTodayLiveBuy = new Map<number, boolean>();
  private preTodayTzBuy2Active = new Map<number, boolean>();

  // Every genuine BAR SL2 confirmation, backend-true regardless of whether
  // its own text ever reached visible output -- a sub-lineage born while
  // its branch is dormant (bornDormant) has its whole visible existence
  // withheld, SL2 included (see evalBarLineagesProgress's own bornDormant
  // filter), yet the confirmation is just as real for anything that needs
  // to know whether/when a BAR SL2 actually happened (e.g. the misclassified-
  // spawn detection in lib/tarTbar.ts, which otherwise would only ever see
  // a SL2 that happened to be visible). Confirmed real-data (DIXON.NS,
  // the internal sub-lineage object this engine itself labeled "B.3" --
  // see branchLabel's own note on what that letter does and doesn't
  // mean): SL2 fired 2025-06-16 with
  // nothing shown for it at all, yet it is the exact same "provisional
  // until its own SAR 2" event that governs whether a later TZ GREEN(newLetter)
  // is a genuine new lineage or more noise.
  barSl2Log: { label: string; date: string; low: number }[] = [];
  // DTF hook (set by lib/primeTrend.ts's runWtfTrace): the date the DTF
  // "SAR 2" confirmed for the BAR SL2 of week `barSl2Date`, or null if
  // none (yet). Keyed by the BAR SL2's own week, never by letter -- see
  // barFamilyAllowed's halt check.
  sar2DateForBarSl2?: (barSl2Date: string) => string | null;

  // Every BAR/BAR 2 formation and top-level RED1/RED2/INVALID RED1,
  // backend-true regardless of visible output -- same reasoning as
  // barSl2Log above, generalized to the rest of the vocabulary that
  // passes through as a misclassified letter's own continuing-lineage
  // events (lib/tarTbar.ts's own BAR_VOCAB_PASSTHROUGH). A sub-lineage
  // born while its branch is dormant has its ENTIRE visible existence
  // withheld -- not just its SL2 -- so its own formation, escalation,
  // and RED1/RED2 history is otherwise invisible to anything that needs
  // to know it happened. Confirmed real-data (DIXON.NS, the internal
  // sub-lineage object this engine itself labeled "B.3" -- see
  // branchLabel's own note): BAR 2025-04-15, BAR 2 2025-04-21, RED1
  // 2025-05-05, RED2 2025-05-26, BAR SL 2025-06-09 -- none of it ever
  // shown, all of it real, and none of it "B's" own history -- it is
  // A's, per the same letter-has-no-standing rule. `label` is the specific BarLineage's own
  // label for a BAR/BAR 2/BAR SL event (lineage-specific), null for a
  // RED1/RED2/INVALID RED1 (buy/branch-level, not tied to one lineage).
  hiddenEventLog: HiddenEventLogEntry[] = [];


  // REVISION, weekly timeframe only: a BAR lineage that never escalated
  // past BAR 1 (bar2 === null) opens REAR eligibility on its own bare BAR
  // SL, instead of the lineage just reforming unrestricted -- see
  // deepFailureReached/evalBarLineagesProgress/newestIsDead below. Scoped
  // to this flag because TZEngine itself is also run directly on daily,
  // monthly, and yearly data (the Trading Zone page's own Interval
  // selector, the Report page's and BAR Theory page's Time frame
  // selectors, each via a fresh TZEngine instance) -- the revision is
  // specifically a weekly-timeframe theory rule, not a change to the
  // engine's general-purpose behavior on other timeframes. Only
  // lib/primeTrend.ts's runWtfTrace (always weekly, per PRIME TREND's
  // fixed WTF=weekly rule) passes `true` here; every other caller keeps
  // the original, timeframe-agnostic behavior by leaving this false.
  //
  // `barEntryActiveAt` is the DTF-awareness hook for the same new
  // trigger: "is DTF BAR ENTRY (PRIME TREND) currently active for this
  // letter." Only lib/primeTrend.ts's runWtfTrace's own second pass
  // supplies this (derived from the first, DTF-unaware pass) -- every
  // other caller leaves it undefined, in which case this new trigger
  // can never fire and the engine's behavior is byte-for-byte unchanged
  // from before this feature existed.
  //
  // `barEntryEverActiveBefore` is accepted for backward compatibility
  // with existing callers (lib/primeTrend.ts's runWtfTrace still
  // builds and passes it) but is no longer read anywhere in this
  // class -- see evalBuy's own comment: PRIME TREND dying no longer
  // freezes or resets the WTF buy at all, per the user's own direct
  // correction ("BAR ENTRY SL does not terminate PRIME TREND").
  // `sar2EverConfirmedBefore` -- per the user's own rule: "BAR SL 2 - SAR
  // - SAR 2 is mandatory for REAR," i.e. WTF REAR (the climb back above a
  // BAR 2 lineage's own reference high once BAR SL2 has confirmed) only
  // becomes eligible from the date the corresponding DTF SAR 2 (the
  // RED2/BAR-SL2-anchored DTF ladder in lib/primeTrend.ts, seeded off
  // this SAME BAR SL2's own reference low) itself confirms -- never
  // automatically off WTF's own BAR SL2 alone. Since that DTF ladder only
  // watches DTF candles strictly AFTER the WTF BAR SL2 date, SAR 2 (if it
  // ever confirms at all) necessarily lands on a LATER date, never the
  // same candle. Same bootstrap convention as barEntryActiveAt/
  // barEntryEverActiveBefore: only lib/primeTrend.ts's runWtfTrace's own
  // DTF-aware pass supplies this; every other caller leaves it undefined,
  // in which case this gate stays permissive (unconstrained) exactly as
  // before this feature existed.
  constructor(
    private weeklyBarSlRear: boolean = false,
    private barEntryActiveAt?: (letter: string, date: string, bornDate: string) => boolean,
    private barEntryEverActiveBefore?: (letter: string, date: string, bornDate: string) => boolean,
    private sar2EverConfirmedBefore?: (letter: string, date: string, bornDate: string) => boolean,
    // Per the user's own rule: "ALL the junior cycle has to follow the
    // same rule. If senior has higher event then junior cycle will be
    // terminated. It cannot wait for getting SL'd." A senior's DTF-
    // anchored escalation (DTF TZ BUY confirm, DTF BAR ENTRY confirm)
    // must ACTUALLY deactivate a junior branch the moment it happens --
    // not just suppress its later display after the fact. Before this,
    // termination was computed only as a downstream display filter
    // (lib/tarTbar.ts's wtfJuniorTerminations), while the branch itself
    // kept computing internally forever -- confirmed real-data
    // (ICICIBANK.NS): the raw trace still showed "TZ GREEN HH(F)" on
    // 2018-01-22, six days after senior E's DTF TZ BUY confirmed
    // 2018-01-16, i.e. the engine's own real state had a junior still
    // "active" at TZ GREEN while its senior was already active at TZ
    // BUY DTF -- a state the user's own rule says cannot exist. Only
    // lib/primeTrend.ts's runWtfTrace supplies this (derived from the
    // previous round's trace, same fixed-point bootstrap convention as
    // barEntryActiveAt); every other caller leaves it undefined, in
    // which case this trigger can never fire.
    private seniorEscalatedAt?: (letter: string, date: string, bornDate: string) => boolean,
    // Per the user's own rule: "Code should count by the end of the
    // week." Spawn eligibility asks whether the tip's PRIME TREND is
    // active at this weekly candle's close, not on the week's start
    // date. Confirmed real-data (ICICIBANK.NS):
    // D's BAR ENTRY 02/01/2013 (Wednesday) falls inside the weekly
    // candle of 31/12/2012, so no TZ GREEN(E) may form that week. Only
    // runWtfTrace (DTF-aware) supplies it; otherwise barEntryActiveAt on
    // the week's own date is used, as before.
    private primeTrendActiveInWeek?: (letter: string, weekDate: string, bornDate: string) => boolean,
    // Per the user's own rule: a DTF escalation (DTF TZ BUY, DTF BAR
    // ENTRY) is an escalation too -- it closes the door to a new junior,
    // the same as a weekly TZ BUY / TZ BUY 2 / REAR. The door reopens on a
    // RED candle after it, on that DTF event's own SL (the race starts
    // again), or on a PRIME TREND pause/deactivation. Counted by the
    // close of the weekly candle the DTF event falls in: returns false
    // when the last such DTF event of this week is an escalation (door
    // closed), true when it is an SL (door open), undefined when this
    // week has none. Confirmed real-data (ICICIBANK.NS): D's DTF TZ BUY
    // 31/10/2014 is still live at that week's close and no RED follows,
    // so no TZ GREEN may form on 03/11/2014. Only runWtfTrace (DTF-aware)
    // supplies it.
    private dtfDoorAtWeekEnd?: (letter: string, weekDate: string, bornDate: string) => boolean | undefined
  ) {}

  private nextSeq(): number {
    this.seqCounter += 1;
    return this.seqCounter;
  }

  lowestFreeId(): number {
    let n = 1;
    while (this.branches.has(n)) n += 1;
    return n;
  }

  private deepFailureReached(buy: Buy): boolean {
    if (buy.rear !== null && buy.rear.sl !== null) return true;
    if (buy.rearReenter !== null && buy.rearReenter.sl !== null) return true;
    // Sibling-spawn eligibility (canSpawn/eligibleAnchor, below) stays tied
    // exclusively to true deep failure -- BAR SL2 (a lineage that escalated
    // to BAR 2 and then failed there too). A bare BAR SL (BAR 1 alone,
    // never escalated) does NOT open this -- it's simply a dead end
    // (see evalBarLineagesProgress's bar2===null branch): no REAR, no
    // sibling spawn, just a fresh BAR reform.
    return buy.barLineages.some((lin) => lin.sl !== null && lin.sl.sl2);
  }

  private barLineagesRacing(buy: Buy): boolean {
    return buy.barLineages.some((lin) => lin.sl === null || (lin.bar2 !== null && !lin.sl.sl2));
  }

  /** True only when EVERY current lineage is a genuine permanent dead end
   * (its own SL fired with no BAR 2 ever having formed) -- as opposed to
   * having reached BAR SL2 (deep failure, REAR pending confirmation),
   * which is a deliberately DIFFERENT "not currently live" signal (see
   * buyCurrentlyLive) used to open sibling spawn eligibility the instant
   * SL2 fires, before REAR itself has necessarily confirmed. Conflating
   * the two let a buy whose own BAR family had reached genuine deep
   * failure (SL2) wrongly report itself as "still live" by checking
   * straight through to its own TZ BUY 2/REAR 2/REAR RE-ENTER 2 state --
   * exactly the signal that mechanism exists to produce. */
  private barLineagesPermanentDeadEnd(buy: Buy): boolean {
    return buy.barLineages.every((lin) => lin.sl !== null && lin.bar2 === null);
  }

  // Real-data bug (ICICIBANK.NS branch E, 2013): a buy whose TZ BUY 2 was
  // never stopped out AND never even escalated into a BAR (no REAR, no
  // REAR RE-ENTER, no BAR lineage ever attempted) -- i.e. nothing under it
  // is actually racing -- still read as "currently live" forever once the
  // branch went dormant (buried under a more senior sibling), permanently
  // blocking every later branch's own fresh TZ BUY confirmation for years.
  // A buy with real structure underneath (an open REAR/REAR RE-ENTER, or a
  // BAR lineage racing or sitting at genuine deep failure) is deliberately
  // NOT covered by this -- only a buy with literally nothing happening
  // beneath its own un-SL'd TZ BUY 2.
  private buyHasNoRacingStructure(buy: Buy): boolean {
    return buy.rear === null && buy.rearReenter === null && buy.barLineages.length === 0;
  }

  private buyCurrentlyLive(pc: ParentCycle): boolean {
    const buy = pc.buy as Buy;
    if (!buy.active) return false;
    // Real-data bug (ICICIBANK.NS branch F): once a newer sibling has
    // already won the race (racedOutByNewerTzBuy2), this chain's own
    // un-SL'd, not-dormant REAR/REAR RE-ENTER keeps climbing and
    // tracking forever in the backend (see evalRear2's own comment) but
    // must NOT count as "live" for blocking every EVEN NEWER branch's
    // own fresh TZ BUY -- otherwise a raced-out REAR that simply never
    // gets a formal SL (because price keeps climbing with the market)
    // would block every later branch's TZ BUY confirmation
    // indefinitely. Scoped to ONLY that specific "still open, not
    // dormant" claim -- an ALREADY-SL'd REAR/REAR RE-ENTER (checked just
    // below) must keep returning its own correct answer regardless of
    // racedOut, or a dangling un-escalated TZ BUY 2 underneath it would
    // wrongly fall through to the final tzBuy2 check instead.
    const racedOut = this.racedOutByNewerTzBuy2(pc);
    if (buy.rearReenter !== null) {
      if (buy.rearReenter.sl !== null) {
        // Real-data bug (ICICIBANK.NS branch E, 2014): this used to bail
        // out to "not live" the instant REAR RE-ENTER's own SL fired,
        // forever after -- even once a brand new, unrelated BAR cascade
        // had since reformed and was actively racing (confirmed: BAR(E.1)
        // 13/10/2014, BAR 2(E.1) 20/10/2014, weeks after REAR RE-ENTER's
        // own 22/09/2014 SL). That stale "not live" wrongly fed both
        // sibling-spawn eligibility (a new TZ GREEN spawning while E was
        // actually still racing) and the cross-branch TZ BUY gate (a
        // long-dormant branch's own fresh TZ BUY sees no live buy
        // anywhere and wipes E out). Check the CURRENT bar lineage first;
        // only report "not live" once nothing is actually racing there.
        return buy.barLineages.length > 0 && this.barLineagesRacing(buy);
      }
      if (!buy.rearReenter.dormant) {
        if (racedOut) return false;
        if (buy.barLineages.length > 0) {
          if (this.barLineagesRacing(buy)) return true;
          if (!this.barLineagesPermanentDeadEnd(buy)) return false;
        }
        // Real-data bug (MAXESTATES.NS, ICICIBANK.NS): once REAR RE-ENTER
        // 2's own SL fires with no fresh BAR cascade racing beneath it --
        // and no BAR lineage of its own ever reached genuine deep failure
        // (BAR SL2) either -- NOTHING in this buy is actually live any
        // more, but this branch was unconditionally returning true just
        // because REAR RE-ENTER itself hadn't failed, permanently
        // blocking every sibling's own first TZ BUY from ever forming.
        // Symmetric real-data bug (ICICIBANK.NS): a lineage that's SL'd
        // with NO BAR 2 ever formed -- a genuine permanent dead end, not
        // deep failure -- must NOT mask REAR RE-ENTER 2's own live state
        // either.
        return !(buy.rearReenter.rre2 !== null && buy.rearReenter.rre2.slActive);
      }
    } else if (buy.rear !== null) {
      if (buy.rear.sl !== null) {
        // Same fix, one tier up -- see the REAR RE-ENTER comment above.
        return buy.barLineages.length > 0 && this.barLineagesRacing(buy);
      }
      if (!buy.rear.dormant) {
        if (racedOut) return false;
        if (buy.barLineages.length > 0) {
          if (this.barLineagesRacing(buy)) return true;
          if (!this.barLineagesPermanentDeadEnd(buy)) return false;
        }
        // Same fix, one tier up: REAR 2's own SL must also release this
        // gate once nothing is racing beneath it and no lineage reached
        // genuine deep failure.
        return !(buy.rear.rear2 !== null && buy.rear.rear2.slActive);
      }
    }
    if (buy.barLineages.length > 0) {
      if (this.barLineagesRacing(buy)) return true;
      if (!this.barLineagesPermanentDeadEnd(buy)) return false;
    }
    // Real-data bug (ICICIBANK.NS branch D, 2014): TZ BUY 2(D) sat
    // un-SL'd at 289.67 while D's one BAR lineage (a no-BAR-2 dead end)
    // masked that fact, letting REAR RE-ENTER(C) wrongly terminate D
    // outright.
    return !(buy.tzBuy2 !== null && buy.tzBuy2.slActive);
  }

  private newerJuniorHasLiveTzBuy2(pc: ParentCycle): boolean {
    for (const [pid, other] of this.branches) {
      if (pid !== pc.id && other.active && other.seq > pc.seq && (this.preTodayTzBuy2Active.get(pid) ?? false)) return true;
    }
    return false;
  }

  private milestoneBlocked(pc: ParentCycle): boolean {
    for (const [pid, other] of this.branches) {
      if (pid !== pc.id && other.seq > pc.seq && (this.preTodayLiveBuy.get(pid) ?? false)) {
        return true;
      }
    }
    return false;
  }

  // Real-data bug (ICICIBANK.NS branches F/G, 2022): once a NEWER sibling
  // (spawned off this chain's own BAR SL2) has already WON the race by
  // confirming its own TZ BUY 2 -- not merely progressing toward it, which
  // is why this checks yesterday's already-confirmed state rather than
  // reusing milestoneBlocked's broader "any live buy" signal -- this
  // chain's own REAR must not be allowed to hijack in afterward. REAR's
  // reference keeps climbing quietly (via evalBar2's own INVALID BAR HH
  // tracking) but stops being eligible to actually confirm. Deliberately
  // NOT the same check as milestoneBlocked: ETERNAL.NS branch B's REAR
  // confirmed purely off its own reference while a sibling was
  // independently still progressing toward (not yet confirmed at) its own
  // TZ BUY/TZ BUY 2 -- that must keep working.
  private racedOutByNewerTzBuy2(pc: ParentCycle): boolean {
    for (const [pid, other] of this.branches) {
      if (pid !== pc.id && other.seq > pc.seq && (this.preTodayTzBuy2Active.get(pid) ?? false)) {
        return true;
      }
    }
    return false;
  }

  /** True if this buy's current REAR-family ancestor (REAR RE-ENTER if it
   * exists, else REAR) has ALREADY failed at its own SL. */
  private rearAncestorTerminated(buy: Buy): boolean {
    const target: Rear | RearReenter | null = buy.rearReenter !== null ? buy.rearReenter : buy.rear;
    return target !== null && target.sl !== null;
  }

  private rearLog: { letter: string; date: string }[] = [];
  /** REAR family re-entry level: the highest high since the REAR itself, the
   * SL candle's own high included -- never the pre-crash TZ BUY high.
   * Confirmed real-data (LT, A): REAR 2 SL 26/07/2010 (high 866.98) -> REAR 2
   * again 13/09/2010 (high 875.56), not above 2008's 1042.23. */
  private rearTopRef(buy: Buy, cur: Day): number {
    const refs = [cur.h];
    if (buy.rear !== null) {
      refs.push(buy.rear.refHigh);
      if (buy.rear.rear2 !== null) refs.push(buy.rear.rear2.refHigh);
    }
    if (buy.rearReenter !== null) {
      refs.push(buy.rearReenter.refHigh);
      if (buy.rearReenter.rre2 !== null) refs.push(buy.rearReenter.rre2.refHigh);
    }
    return Math.max(...refs);
  }

  /** "Whichever is higher": the MAXIMUM current reference across every
   * tier this buy currently holds state for. */
  private currentTopRef(buy: Buy): number {
    const refs = [buy.refHigh];
    if (buy.tzBuy2 !== null) refs.push(buy.tzBuy2.refHigh);
    for (const lin of buy.barLineages) {
      refs.push(lin.refHigh);
      if (lin.bar2 !== null) refs.push(lin.bar2.refHigh);
    }
    if (buy.rear !== null) {
      refs.push(buy.rear.refHigh);
      if (buy.rear.rear2 !== null) refs.push(buy.rear.rear2.refHigh);
    }
    if (buy.rearReenter !== null) {
      refs.push(buy.rearReenter.refHigh);
      if (buy.rearReenter.rre2 !== null) refs.push(buy.rearReenter.rre2.refHigh);
    }
    return Math.max(...refs);
  }

  /** Reuses the lowest freed dead-end number if one is available, else
   * allocates the next never-used number. */
  private nextBarLabel(buy: Buy, labelId: string): string {
    let n: number;
    if (buy.barDeadLabels.size > 0) {
      n = Math.min(...buy.barDeadLabels);
      buy.barDeadLabels.delete(n);
    } else {
      buy.barSubCounter += 1;
      n = buy.barSubCounter;
    }
    return `${labelId}.${n}`;
  }

  /** The newest lineage for "who's newest" purposes -- NOT necessarily
   * the literal last array element. A lineage that never escalated past
   * BAR 1 and then hit its own bare SL (bar2 === null, sl !== null) is a
   * permanent dead end that can sit at the tail of buy.barLineages for
   * many candles (it's only ever swept by the opportunistic fresh-BAR
   * cleanup). Real-data bug (ETERNAL.NS D.10/D.11): such a dead end must
   * not shadow a still-live lineage sitting right behind it as "not
   * newest" -- confirmed, a bare BAR SL opens the door for that lineage
   * to reform under its own label the moment it recovers, same as if
   * the dead end had already been pruned.
   */
  private newestLiveLineage(lineages: BarLineage[]): BarLineage | null {
    for (let i = lineages.length - 1; i >= 0; i--) {
      const l = lineages[i];
      if (!(l.bar2 === null && l.sl !== null)) return l;
    }
    return null;
  }

  process(prev: Day, cur: Day): string[] {
    const perBranchEvents = new Map<number, string[]>();
    const milestoneAchievers: [ParentCycle, boolean][] = [];
    const greenSlSeqs: number[] = [];

    let anyLiveBuy = false;
    for (const pc of this.branches.values()) {
      // Per the user's own direct correction: "Any Senior ALIVE TZ BUY 2
      // cannot block Junior Lineage to escalate ... As long as Senior is
      // dormant, Junior can escalate" -- a dormant senior's own racing
      // structure (BAR lineages/REAR/REAR RE-ENTER) must not except it
      // from this exemption (the previous, narrower exemption requiring
      // buyHasNoRacingStructure too was itself a bug).
      //
      // Separately, per the user's own escalation rule for a junior
      // ("Is PRIME TREND active? NO ... Spawn eligibility says, if prime
      // trend is not active Junior Lineage can start and escalate"): a
      // senior whose own BAR THEORY (RED1/RED2/BAR/BAR 2) is CURRENTLY
      // computing only in the backend -- PRIME TREND (DTF BAR ENTRY) has
      // died for it and not yet reactivated -- must not block a junior's
      // escalation either, even while that senior is still the active,
      // non-dormant tip and its base TZ BUY 2 has not itself SL'd.
      // Confirmed real-data (ICICIBANK.NS): E's BAR ENTRY SL'd
      // 2020-03-09 and never reactivates; E stays active/non-dormant the
      // whole time (F never reaches a tier that would demote it) with
      // RED1/RED2 still progressing backend-only -- this wrongly blocked
      // F's own genuine TZ BUY breakout 2020-07-20 (high/low/close all
      // clear F's own reference), forcing a fresh spawn (G) instead of
      // F's correct escalation.
      const seniorBarTheoryAllowed = this.barTheoryAllowed(branchLabel(pc.id), cur.date, pc.bornDate);
      if (pc.active && pc.buy !== null && this.buyCurrentlyLive(pc) && !pc.dormant && seniorBarTheoryAllowed) {
        anyLiveBuy = true;
        break;
      }
    }

    // Computed into a local map first, and only swapped into
    // this.preTodayTzBuy2Active once the preTodayLiveBuy loop below has
    // finished reading it -- that loop calls buyCurrentlyLive, which
    // itself reads this.preTodayTzBuy2Active (via racedOutByNewerTzBuy2),
    // so overwriting it mid-loop would mix yesterday's and today's values
    // depending on branch iteration order.
    const newTzBuy2Active = new Map<number, boolean>();
    for (const [pid, pc] of this.branches) {
      newTzBuy2Active.set(pid, pc.buy !== null && pc.buy.tzBuy2 !== null && !pc.buy.tzBuy2.slActive);
    }

    this.preTodayLiveBuy = new Map();
    for (const [pid, pc] of this.branches) {
      this.preTodayLiveBuy.set(
        pid,
        pc.buy !== null &&
          this.buyCurrentlyLive(pc) &&
          !(pc.dormant && this.buyHasNoRacingStructure(pc.buy)),
      );
    }
    this.preTodayTzBuy2Active = newTzBuy2Active;

    if (!anyLiveBuy) {
      // Real-data bug (ICICIBANK.NS branch E): this used to wake up EVERY
      // dormant branch the instant nothing anywhere was live, which let a
      // branch with nothing racing underneath it (see
      // buyHasNoRacingStructure) resume its own stale RED1/BAR formation
      // the moment it was correctly excluded above -- overwriting a
      // sibling's own fresh TZ GREEN/TZ BUY output instead of staying
      // buried. A branch with real structure (REAR/REAR RE-ENTER open, or
      // a BAR lineage) still needs this wake-up to resume watching for its
      // own re-entry/progress; only the no-structure dead ends stay buried.
      for (const pc of this.branches.values()) {
        if (pc.buy !== null && pc.dormant && this.buyHasNoRacingStructure(pc.buy)) continue;
        pc.dormant = false;
      }
    }

    for (const pid of Array.from(this.branches.keys())) {
      const pc = this.branches.get(pid) as ParentCycle;
      if (!pc.active) continue;
      if (this.seniorEscalatedAt !== undefined && this.seniorEscalatedAt(branchLabel(pc.id), cur.date, pc.bornDate)) {
        pc.active = false;
        // Per the user's own rule (2026-11-29): a senior's mid-week DTF
        // escalation ends the junior, and its WTF letter is free from the
        // NEXT week -- this check runs at that next week's start, so the
        // letter is released here, before any new TZ GREEN this week (it
        // used to wait for the end of this step, delaying it a further
        // week). Confirmed real-data (ICICIBANK.NS): E's DTF TZ BUY
        // 27/06/2019 ends F (17/06/2019); no TZ GREEN in the week of
        // 24/06/2019, F is free from 01/07/2019.
        this.branches.delete(pid);
        continue;
      }
      const buyWasNone = pc.buy === null;
      // A DTF escalation this week closes the door BEFORE the week's own
      // RED check (so a RED candle that week reopens it, and shows); a DTF
      // SL this week opens it only AFTER that check, so a RED candle in the
      // same week is still the one that opens the door and is shown.
      // Confirmed real-data (ICICIBANK.NS, letter E): RED 07/08/2017 shows,
      // with E's DTF TZ BUY SL 09/08/2017 in the same week.
      const dtfDoorThisWeek =
        pc.redEver && this.dtfDoorAtWeekEnd !== undefined
          ? this.dtfDoorAtWeekEnd(branchLabel(pc.id), cur.date, pc.bornDate)
          : undefined;
      if (dtfDoorThisWeek === false) pc.redSinceEscalation = false;
      const allEvents = this.evalParent(pc, prev, cur, anyLiveBuy);
      if (dtfDoorThisWeek === true) pc.redSinceEscalation = true;
      if (allEvents.some((e) => /^(TZ BUY|TZ BUY 2|REAR|REAR 2|REAR RE-ENTER|REAR RE-ENTER 2)\(/.test(e))) {
        pc.redSinceEscalation = false;
      }
      perBranchEvents.set(pid, allEvents);

      if (allEvents.some((e) => e.startsWith("TZ GREEN SL("))) {
        greenSlSeqs.push(pc.seq);
      }

      for (const e of allEvents) {
        if (isMilestone(e)) {
          const isFreshBuy = e.startsWith("TZ BUY(") && buyWasNone;
          milestoneAchievers.push([pc, isFreshBuy]);
        }
      }
    }

    // Real-data bug (AUROPHARMA.NS, B vs C, 30/09/2013): mark same-day TZ
    // BUY 2 losers, purely for display suppression -- see
    // outrankedByTzBuy2Rival's own comment on ParentCycle. Deliberately a
    // separate, read-only pass over perBranchEvents rather than folded
    // into the contest loop below: that loop's job is deciding
    // dormant/active/destroyed, and touching it (even just to skip one
    // comparison) changes the sole-non-dormant-leader bookkeeping a few
    // lines down, which is what fabricated an event for an unrelated
    // branch last time. This pass changes nothing but the new field.
    const tzBuy2AchieversToday = Array.from(perBranchEvents.entries()).filter(([, evs]) =>
      evs.some((e) => e.startsWith("TZ BUY 2(")),
    );
    if (tzBuy2AchieversToday.length > 0) {
      for (const [pid, evs] of perBranchEvents) {
        if (evs.some((e) => e.startsWith("TZ BUY 2("))) continue;
        if (!evs.some((e) => isMilestone(e))) continue;
        const rival = tzBuy2AchieversToday.find(([oid]) => oid !== pid);
        if (rival === undefined) continue;
        const pc = this.branches.get(pid);
        if (pc !== undefined) pc.outrankedByTzBuy2Rival = rival[0];
      }
    }

    // Real-data bug (ICICIBANK.NS hypothetical, confirmed): the first
    // candle a sibling's own TZ GREEN HH coincides with some OTHER
    // branch's genuine-BAR-SL2 lineage reaching INVALID BAR HH, that
    // sibling's climb has merged with that lineage's own REAR-eligible
    // ground -- its own HH is retracted THIS candle (it was already
    // pushed above, before this cross-branch check could run) and the
    // sibling is marked so every FUTURE HH stays suppressed too,
    // regardless of whether the exact numbers coincide again later.
    const anyInvalidBarHhToday = Array.from(perBranchEvents.values()).some((events) =>
      events.some((e) => e.startsWith("INVALID BAR HH("))
    );
    if (anyInvalidBarHhToday) {
      for (const [pid, events] of perBranchEvents) {
        if (events.some((e) => e.startsWith("INVALID BAR HH("))) continue;
        if (events.some((e) => e.startsWith("TZ GREEN HH("))) {
          const pcOwner = this.branches.get(pid) as ParentCycle;
          pcOwner.hhAbsorbedByRear = true;
          perBranchEvents.set(pid, events.filter((e) => !e.startsWith("TZ GREEN HH(")));
        }
      }
    }

    const activeBranches = Array.from(this.branches.values()).filter((pc) => pc.active);
    const tip =
      activeBranches.length > 0 ? activeBranches.reduce((a, b) => (b.seq > a.seq ? b : a)) : null;
    const tipDeepFailure =
      tip !== null && tip.buy !== null && this.deepFailureReached(tip.buy) && !this.buyCurrentlyLive(tip);
    const tipTzbuy2Sl =
      tip !== null && tip.buy !== null && tip.buy.tzBuy2 !== null && tip.buy.tzBuy2.slActive;
    const tipRear2Sl =
      tip !== null &&
      tip.buy !== null &&
      tip.buy.rear !== null &&
      tip.buy.rear.rear2 !== null &&
      tip.buy.rear.rear2.slActive;
    const tipRre2Sl =
      tip !== null &&
      tip.buy !== null &&
      tip.buy.rearReenter !== null &&
      tip.buy.rearReenter.rre2 !== null &&
      tip.buy.rearReenter.rre2.slActive;
    // New trigger: WTF TZ BUY 2 (or REAR 2 / REAR RE-ENTER 2) still
    // active, but DTF BAR ENTRY (PRIME TREND) has not become active yet
    // for this episode -- per the user's own rule, this is independent
    // of which WTF-side tier tip currently sits at (not folded into
    // tipTzbuy2Sl/tipRear2Sl/tipRre2Sl above, which all require an
    // explicit SL). No fresh WTF RED is required here -- per the user's
    // own correction: "Once BAR OR BAR ENTRY SL triggers in DTF, race
    // towards BAR OR BAR ENTRY WILL START," no RED needed, same as WTF's
    // own TZ BUY/TZ BUY 2 SL already restarts their own race on the very
    // next green alone. A RED is only required for the FIRST climb out
    // of TZ GREEN (tip.redEver below, unchanged) -- once any tier has
    // been reached and then fails, reforming that same tier never needs
    // one again.
    // Per the user's own simple statement of this rule: "Since PRIME
    // TREND IS NOT ACTIVE, new cycle can occur" -- no buy-active or
    // activation-history qualifier at all. Every narrower version of
    // this flag tried earlier this session (requiring buy inactive,
    // requiring PRIME TREND to have "ever" activated, scoping that to
    // the buy's current life) was chasing the wrong fix for what
    // turned out to be a SEPARATE concern -- same-day senior-vs-junior
    // precedence (see the collision check right after a fresh spawn,
    // below) -- not a narrower spawn-eligibility condition. Confirmed
    // real-data (ICICIBANK.NS, letter D): spawn eligibility is open
    // continuously from 28/04/14 through 30/06/14 (PRIME TREND never
    // active that whole stretch) even while D's own TZ BUY 2 is
    // actively, continuously ratcheting -- TZ GREEN(E) attempting on
    // 05/05/14 (the same day TZ BUY 2(D) confirms) is terminated
    // immediately by the senior-precedence rule, not by spawn
    // eligibility ever having been closed.
    const tipLacksPrimeTrend =
      tip !== null &&
      this.barEntryActiveAt !== undefined &&
      !(this.primeTrendActiveInWeek ?? this.barEntryActiveAt)(branchLabel(tip.id), cur.date, tip.bornDate);
    // Real-data bug (ICICIBANK.NS, 2011-2014): "dormant" only ever clears
    // when the dormant branch produces its own fresh milestone -- but once
    // that branch's own PRIME TREND is confirmed dead, the full reset
    // (evalBuy) freezes it completely, so it can never produce another
    // milestone again, ever. Dormant then became a PERMANENT lock, and
    // since this branch stayed "tip" (highest active seq), it blocked
    // every sibling's own spawn eligibility for years (confirmed: real
    // TZ GREEN/RED/TZ BUY/TZ BUY 2 cycles missing 2011-08-16 to
    // 2014-05-05). A tip whose own PRIME TREND is dead can never clear its
    // own dormant flag, so it must not be allowed to gate spawning either.
    // Per the user's own rule: "TZ GREEN - RED - TZ GREEN B: SPAWN
    // ELIGIBILITY IF RED OCCURS ... Any Green after the RED is always
    // regarded for SPAWN ELIGIBILITY" -- this is RED1 (the BAR-THEORY
    // cascade's own first climb-down marker within tip's CURRENT buy
    // cycle), not the base `tip.redEver` (which is already required
    // separately, below, and stays true for this buy's whole life).
    // Once RED1 has fired for this cycle, a junior spawning after it
    // is eligible regardless of whether tip's own buy is still
    // actively climbing -- confirmed real-data (ICICIBANK.NS, letter
    // D): RED1(D) fires 2012-10-08 (within the TZ BUY 2(D) cycle
    // formed 2012-09-17, still very much active); TZ GREEN(E) spawning
    // 2012-10-22 is legitimate, not a bug tipLacksPrimeTrend's own
    // narrowing should have blocked. Reads `everHadRed1ThisLife`, not
    // the resettable `red1Ever` -- INVALID RED1 fires on the SAME
    // candle here, which would otherwise clear the signal right when
    // it is needed (see that field's own comment).
    const tipHadRed1 = tip !== null && tip.buy !== null && tip.buy.everHadRed1ThisLife;
    // Per the user's own direct, categorical correction: "Spawn
    // eligibility is not allowed only if PRIME TREND IS ACTIVE. PERIOD."
    // -- `tipLacksPrimeTrend` is the SOLE governing condition for whether
    // a brand-new spawn can form under `tip`, not one option among
    // several (tipDeepFailure/tipTzbuy2Sl/tipRear2Sl/tipRre2Sl/tipHadRed1
    // used to each independently grant eligibility even while
    // tipLacksPrimeTrend was false, i.e. even while PRIME TREND was
    // CURRENTLY active for `tip`). Confirmed real-data (ICICIBANK.NS): a
    // senior's own DTF BAR ENTRY (PRIME TREND) activates 2019-11-08; a
    // brand-new junior spawning 2019-11-11 -- three days later, while
    // that PRIME TREND is still active -- is illegitimate ("IF BAR ENTRY
    // is active HOW CAN JUNIOR SPAWN?"), yet the old OR-list let it
    // through because `tipHadRed1` was independently true (this senior's
    // own RED1 had already fired on the way to BAR ENTRY). Dropping the
    // OR-list in favor of the single PERIOD condition does not revisit
    // the historical cases those branches were each added for -- every
    // one of them (tipDeepFailure, tipTzbuy2Sl, tipRear2Sl, tipRre2Sl,
    // tipHadRed1) was confirmed on real data where PRIME TREND had not
    // yet activated at all (tipLacksPrimeTrend already true on its own
    // terms), never on a case requiring it to override a CURRENTLY
    // active PRIME TREND -- that override was always the bug, never the
    // point of any of those fixes.
    // Door open: a RED candle since the tip's last escalation, or the tip
    // escalated but has nothing live any more (e.g. REAR SL) -- per the
    // user's own rule, "no junior or senior cycle active, next green is
    // the start of a new junior cycle."
    const tipNothingLive = tip !== null && tip.redEver && tip.buy !== null && !this.buyCurrentlyLive(tip);
    // Per the user's own rule: "BAR SL 2 - SAR - SAR 2 confirmed the halt
    // in the current cycle. A race will start. PERIOD." -- the halted tip
    // no longer holds anything back: the next green candle is the new
    // cycle's TZ GREEN (unless REAR takes it first). Confirmed real-data
    // (FILATEX, letter C): SAR 2 31/03/2023 -> TZ GREEN 02/05/2023.
    const tipHalted = tip !== null && this.cycleHaltedByBarSl2Race(branchLabel(tip.id), cur.date, tip.bornDate);
    const eligibleAnchor = tip !== null && (tipHalted || ((tip.redSinceEscalation || tipNothingLive) && tipLacksPrimeTrend));
    const canSpawn = eligibleAnchor || tip === null;
    let newBranchId: number | null = null;
    if (canSpawn && cur.l >= prev.l && cur.h > prev.h && cur.h - prev.h >= THRESH - EPS && cur.c >= prev.h) {
      // Per the user's own rule: "Senior cycle event and junior cycle
      // event occurs on same day and senior event is higher or same
      // as junior than junior cycle will terminate ... letter is open
      // for next TZ GREEN." A fresh spawn (tier 1) landing the SAME
      // candle as a GENUINE tier event from the current senior (tip
      // already had to clear redEver to allow spawning at all, so its
      // own tier is structurally >= 1) is terminated immediately --
      // not just not displayed, but destroyed outright, same as
      // wtfJuniorTerminations' senior-over-junior rule, just same-day
      // instead of a later candle. A mere HH/LL continuation/ratchet
      // is NOT a tier event -- it does not represent the senior
      // "having" an event that day in the sense this rule means, only
      // noise on an already-reached tier. Confirmed real-data
      // (ICICIBANK.NS, letter B/C, 2002-06-03): B's own "TZ GREEN
      // HH(B)" that candle must NOT block a brand-new TZ GREEN(C) from
      // spawning; only a genuine fresh tier event (e.g. TZ BUY 2(D)
      // 2014-05-05) does.
      // The comment above says "a GENUINE tier event" -- excluding only
      // HH/LL noise is too broad: it also catches BAR-theory sub-events
      // (RED1/RED2/BAR/INVALID RED1/etc.) that are not tier escalations
      // at all, same-day senior-precedence was never meant to cover
      // those. Scoped to the actual WTF tier ladder this rule and
      // wtfJuniorTerminations both key off (TZ GREEN/RED/TZ BUY/TZ BUY
      // 2 -- DTF tiers never appear in perBranchEvents, which is
      // WTF-only). Confirmed real-data (ICICIBANK.NS, letter D):
      // INVALID RED1(D) 2012-10-22 wrongly blocked TZ GREEN(E) from
      // spawning that same candle (the entry-shape price condition was
      // otherwise satisfied) -- INVALID RED1 is not a tier event.
      const TIER_EVENT_BASES = new Set(["TZ GREEN", "RED", "TZ BUY", "TZ BUY 2"]);
      const tipHasEventToday =
        tip !== null &&
        (perBranchEvents.get(tip.id) ?? []).some((e) => TIER_EVENT_BASES.has(e.slice(0, e.indexOf("("))));
      if (!tipHasEventToday) {
        const nid = this.lowestFreeId();
        const newPc = new ParentCycle(nid, this.nextSeq(), cur.h, cur.l, cur.date);
        this.branches.set(nid, newPc);
        perBranchEvents.set(nid, [`TZ GREEN(${branchLabel(nid)})`]);
        newBranchId = nid;
      }
    }

    for (const seq of greenSlSeqs) {
      for (const other of this.branches.values()) {
        if (other.active && other.seq > seq) other.active = false;
      }
    }

    const collaterallyTerminated = new Set<number>();
    const exemptionBlockedPids = new Set<number>();
    for (const [pc, isFreshBuy] of milestoneAchievers) {
      if (!pc.active) continue;
      let blockedThisAchiever = false;
      for (const [oid, other] of Array.from(this.branches.entries())) {
        if (other === pc || !other.active) continue;
        // Real-data bug (AUROPHARMA.NS, B vs C, 30/09/2013): without this,
        // a rival's TZ BUY 2 reactivating the SAME candle as pc's own
        // milestone gets fully DESTROYED here (collaterallyTerminated),
        // not merely dormant-ed -- confirmed: C's TZ BUY 2(C) vanished
        // entirely, branch and all, the exact candle it should have won
        // outright. "TZ BUY 2 outranks REAR in a same-day clash" means
        // this pass (pc's) must leave a same-day TZ BUY 2 achiever
        // completely alone; its own achiever-pass (its own turn in this
        // same loop) decides pc's fate via the ordinary checks below.
        // Scoped to today's TZ BUY 2 achievement specifically, and to
        // skipping this ONE comparison only -- it changes no dormant/
        // active value for ANY branch beyond what deciding not to
        // destroy `other` already requires, so it cannot be the thing
        // that shifts the sole-non-dormant-leader bookkeeping elsewhere
        // (that was the earlier, broader otherTzBuy2Eligible attempt).
        const otherAchievedTzBuy2Today =
          (perBranchEvents.get(oid) ?? []).some((e) => e.startsWith("TZ BUY 2("));
        const pcAchievedTzBuy2Today =
          (perBranchEvents.get(pc.id) ?? []).some((e) => e.startsWith("TZ BUY 2("));
        if (otherAchievedTzBuy2Today && !pcAchievedTzBuy2Today) continue;
        // Real-data bug (ETERNAL.NS branch B): deepFailureReached (BAR
        // SL2/REAR SL) deliberately makes buyCurrentlyLive report false
        // so it stops BLOCKING a sibling's own TZ BUY/RED1/RED2 progress
        // (see buyCurrentlyLive's own comment) -- but that same "not
        // live" signal was also feeding this exemption check below,
        // which then had nothing to stop it from being fully DESTROYED
        // (not just dormant-ed) the instant any other branch achieved a
        // fresh milestone, even while its own REAR/REAR 2 was actively
        // climbing toward confirmation off its BAR 2 reference high.
        // "Not blocking others" and "safe to delete outright" are
        // different things -- a deep-failure chain survives as dormant,
        // exactly like a lower-seq branch does, never destroyed.
        //
        // Real-data bug (ETERNAL.NS branch B, one tier up): the SAME
        // conflation hits REAR 2's own SL -- buyCurrentlyLive deliberately
        // reports false while REAR 2 sits SL'd-but-recoverable (so it
        // doesn't block a sibling's own progress either), but REAR/REAR
        // RE-ENTER itself (the "2"'s own parent) is still fully alive and
        // watching for its re-entry threshold (confirmed: REAR 2(B) must
        // re-enter on 06/10/25 after its 22/09/25 SL). Protect that the
        // same way: dormant, never destroyed, as long as the REAR/REAR
        // RE-ENTER ladder itself (not necessarily its "2" tier) hasn't
        // failed.
        // Deliberately NOT reusing deepFailureReached -- it also treats
        // any historical REAR's own SL as "deep failure" (true for
        // sibling-spawn eligibility, where that's the intent), which
        // would wrongly protect a branch whose REAR failed long ago and
        // has since moved on to a fresh, unrelated BAR cycle (confirmed
        // real-data case: ICICIBANK.NS branch E, 2014 -- reusing
        // deepFailureReached here kept E alive off its stale 22/09/2014
        // REAR SL, when E should have died normally like the
        // pre-existing code already did). This checks the ONE thing that
        // actually needs protecting: a genuine BAR SL2 on a CURRENT bar
        // lineage.
        const otherDeepFailurePending =
          other.buy !== null && other.buy.barLineages.some((lin) => lin.sl !== null && lin.sl.sl2);
        const otherRearChainAlive =
          other.buy !== null &&
          ((other.buy.rear !== null && other.buy.rear.sl === null) ||
            (other.buy.rearReenter !== null && other.buy.rearReenter.sl === null));
        // Confirmed: TZ BUY 2 is not a dead end once SL'd -- it stays
        // eligible to reactivate above its own reference high, same as
        // BAR/REAR reactivate above theirs, and outranks REAR in a
        // same-day leadership clash. A sibling that still holds a TZ BUY
        // 2 object (SL'd or not) must never be collaterally DESTROYED by
        // another branch's fresh milestone -- only dormant-ed, so its own
        // evalTzBuy2 keeps watching and can retake the lead the moment it
        // genuinely reactivates.
        const otherTzBuy2Eligible = other.buy !== null && other.buy.tzBuy2 !== null;
        if (other.seq < pc.seq || otherDeepFailurePending || otherRearChainAlive || otherTzBuy2Eligible) {
          other.dormant = true;
        } else {
          if (!isFreshBuy && (this.preTodayLiveBuy.get(oid) ?? false)) {
            blockedThisAchiever = true;
            continue;
          }
          other.active = false;
          collaterallyTerminated.add(oid);
        }
      }
      if (blockedThisAchiever) exemptionBlockedPids.add(pc.id);
    }

    const activePcs = Array.from(this.branches.values()).filter((pc) => pc.active);
    const nonDormant = activePcs.filter((pc) => !pc.dormant);
    if (nonDormant.length === 1) {
      const leader = nonDormant[0];
      const leaderTopRef = leader.buy !== null ? this.currentTopRef(leader.buy) : leader.refHigh;
      for (const pc of activePcs) {
        if (pc !== leader && pc.dormant && leader.refHigh > pc.refHigh) {
          pc.refHigh = leader.refHigh;
        }
        if (
          pc !== leader &&
          pc.dormant &&
          pc.buy !== null &&
          !pc.buy.active &&
          pc.buy.reentryThreshold !== null &&
          leaderTopRef > pc.buy.reentryThreshold
        ) {
          pc.buy.reentryThreshold = leaderTopRef;
        }
      }
    }

    const visible: string[] = [];
    for (const [pid, events] of perBranchEvents) {
      const pcNow = this.branches.get(pid);
      if (collaterallyTerminated.has(pid)) continue;
      // Real-data bug (ICICIBANK.NS G): once a newer sibling has already
      // won the race (racedOutByNewerTzBuy2), this chain's ENTIRE REAR
      // family -- not just REAR 2's own confirmation/re-entry, which is
      // all the earlier fix covered -- is backend bookkeeping only: its
      // reference keeps climbing/tracking internally (so state stays
      // correct if the race ever reopens), but none of REAR/REAR 2/REAR
      // RE-ENTER's own HH/LL/SL/2 text should reach the visible output.
      // Confirmed wrong: REAR SL(G) showing on 02/03/2026, the same day
      // TZ BUY 2 SL(H) finally failed -- "no need to show them if the
      // later cycle has won the race."
      const racedOut = pcNow !== undefined && this.racedOutByNewerTzBuy2(pcNow);
      const eligible = racedOut ? events.filter((e) => !e.includes("REAR")) : events;
      // Real-data bug (AUROPHARMA.NS, B vs C): pure text suppression for a
      // branch that lost a same-day clash to a rival's TZ BUY 2, as long
      // as that SAME rival still holds the TZ BUY 2 that won (self-clears
      // the moment it doesn't). Deliberately computed from `eligible` but
      // never fed back into it -- the dormant-flag self-wake check two
      // lines down still reads the ORIGINAL `eligible`, so every branch's
      // dormant/active transition stays byte-identical to the unmodified
      // engine; only which text reaches `visible` changes.
      let outranked = false;
      if (pcNow !== undefined && pcNow.outrankedByTzBuy2Rival !== null) {
        const rival = this.branches.get(pcNow.outrankedByTzBuy2Rival);
        if (rival !== undefined && rival.active && rival.buy !== null && rival.buy.tzBuy2 !== null) {
          outranked = true;
        } else {
          pcNow.outrankedByTzBuy2Rival = null;
        }
      }
      const displayEligible = outranked ? [] : eligible;
      if (pcNow !== undefined && pcNow.dormant && pid !== newBranchId) {
        if (exemptionBlockedPids.has(pid)) continue;
        const shown = displayEligible.filter((e) => isMilestone(e) || isSlOrLl(e));
        // A cycle whose own PRIME TREND is active keeps its BAR family rows
        // even while a sibling's milestone has it dormant: they drive its
        // SAR ladders and its halt. Text only -- no state changes here.
        // Confirmed real-data (LT, letter C): BAR(C.1) 18/08/2014 ... BAR
        // SL2(C.2) 27/04/2015, SAR 2 07/09/2015.
        const L = branchLabel(pcNow.id);
        if (this.barEntryActiveAt !== undefined && this.barEntryActiveAt(L, cur.date, pcNow.bornDate)) {
          const family = /^(RED1|INVALID RED1|RED2|BAR|BAR 2|BAR SL|BAR SL2|BAR 2 SL|INVALID BAR SL)\(/;
          const own = [
            ...displayEligible.filter((e) => family.test(e)),
            ...this.hiddenEventLog.filter((h) => h.letter === L && h.date === cur.date).map((h) => `${h.event}(${h.label ?? h.letter})`),
            ...this.barSl2Log.filter((b) => b.date === cur.date && b.label.split(".")[0] === L).map((b) => `BAR SL2(${b.label})`),
          ];
          for (const e of own) if (family.test(e) && !shown.includes(e)) shown.push(e);
        }
        visible.push(...shown);
        if (eligible.some((e) => isMilestone(e))) pcNow.dormant = false;
      } else {
        visible.push(...displayEligible);
      }
    }

    for (const [pid, pc] of Array.from(this.branches)) {
      if (!pc.active) this.branches.delete(pid);
    }
    return visible;
  }

  // -----------------------------------------------------------------
  private evalParent(pc: ParentCycle, prev: Day, cur: Day, anyLiveBuy: boolean): string[] {
    const ev: string[] = [];
    const label = branchLabel(pc.id);

    const isSl = cur.l <= pc.refLow && pc.refLow - cur.l >= THRESH - EPS && cur.c <= pc.refLow + EPS;
    const hasLiveBuy = pc.buy !== null && pc.buy.active;

    let hh = false;
    let ll = false;
    if (!pc.redEver) {
      if (cur.h > pc.refHigh && cur.h - pc.refHigh >= ANY) {
        pc.refHigh = cur.h;
        hh = true;
      }
    } else {
      const diff = cur.h - pc.refHigh;
      if (cur.h > pc.refHigh && (diff < THRESH - EPS || cur.l < prev.l || cur.c < pc.refHigh)) {
        pc.refHigh = cur.h;
        hh = true;
      }
    }
    if (cur.l < pc.refLow) {
      const gap = pc.refLow - cur.l;
      if ((gap >= THRESH - EPS && cur.c > pc.refLow + EPS) || gap < THRESH - EPS) {
        pc.refLow = cur.l;
        ll = true;
      }
    }

    if (pc.buy !== null && pc.buy.refHigh > pc.refHigh) {
      pc.refHigh = pc.buy.refHigh;
    }

    if (hh && !hasLiveBuy && !isSl && !pc.hhAbsorbedByRear) ev.push(`TZ GREEN HH(${label})`);
    if (ll && !hasLiveBuy) ev.push(`TZ GREEN LL(${label})`);

    if (isSl) {
      ev.push(`TZ GREEN SL(${label})`);
      pc.active = false;
      return ev;
    }

    const redCandle = cur.h <= prev.h && cur.l < prev.l && prev.l - cur.l >= THRESH - EPS && cur.c <= prev.l;
    if (!pc.redEver) {
      if (redCandle) {
        pc.redEver = true;
        pc.redSinceEscalation = true;
        pc.refHighAtRed = pc.refHigh;
        ev.push(`RED(${label})`);
      }
    } else {
      // Per the user's own rule: the moment this cycle's PRIME TREND
      // pauses/deactivates, the door to a new junior is open at once --
      // no RED candle needed, and none recorded.
      const primeTrendNow = this.barEntryActiveAt !== undefined && this.barEntryActiveAt(label, cur.date, pc.bornDate);
      if (pc.primeTrendWasActive && !primeTrendNow) pc.redSinceEscalation = true;
      pc.primeTrendWasActive = primeTrendNow;
      if (redCandle && !pc.redSinceEscalation && !primeTrendNow) {
        pc.redSinceEscalation = true;
        ev.push(`RED(${label})`);
      }
    }

    // Per the user's own rule: a dormant senior wakes up only if its own
    // next event is the same level or higher than every active junior's.
    // A newer cycle holding a live TZ BUY 2 is above a senior's first TZ
    // BUY, so the senior stays dormant and only ratchets -- regardless of
    // that junior's earlier PRIME TREND failure (which anyLiveBuy's own
    // barTheoryAllowed exemption ignores). Confirmed real-data
    // (ICICIBANK.NS): D's TZ BUY 2 05/05/2014 is live on 12/05/2014, so no
    // TZ BUY(A) that day.
    if (pc.redEver && pc.buy === null && !anyLiveBuy && !this.newerJuniorHasLiveTzBuy2(pc)) {
      const refHigh = Math.max(pc.refHigh, pc.refHighAtRed);
      if (cur.l >= prev.l && cur.h > refHigh && cur.h - refHigh >= THRESH - EPS && cur.c >= refHigh) {
        pc.buy = new Buy(cur.h, cur.l);
        pc.redSinceEscalation = false;
        ev.push(`TZ BUY(${label})`);
      }
    }

    if (pc.buy !== null) {
      ev.push(...this.evalBuy(pc, pc.buy, prev, cur));
    }

    return ev;
  }

  // -----------------------------------------------------------------
  private evalBuy(pc: ParentCycle, buy: Buy, prev: Day, cur: Day): string[] {
    let ev: string[] = [];
    const branchLbl = branchLabel(pc.id);

    // Per the user's own rule: once DTF BAR ENTRY (PRIME TREND) dies, WTF
    // BAR-THEORY progress (RED1/RED2, any BAR/BAR 2 lineage, REAR/REAR
    // RE-ENTER) keeps computing in the backend exactly as before -- it
    // must NOT be interrupted or blocked while dead, only kept off the
    // front end (already handled by scripts/eventsTable.ts's own
    // primeTrendActive-gated suppression). What must happen instead is
    // that this accumulated state is FORGOTTEN the moment BAR ENTRY
    // reactivates, so the next RED to form after that is genuinely
    // "RED1" again, not blocked by (or silently continuing) pre-death
    // progress. This is deliberately edge-triggered (false -> true only,
    // via barTheoryWasBlocked) rather than applied continuously while
    // dead -- continuously clearing on every dead day was tried first
    // and pre-empted RED1->RED2 from ever completing while dead at all,
    // which both contradicts "must not stop computing" and, worse,
    // changes what RED1/RED2/BAR text appears in the raw per-letter
    // trace that lib/primeTrend.ts's computeSeniorEscalationGate (the
    // seniorEscalatedAt gate) reads to decide when a SIBLING branch gets
    // terminated -- confirmed real-data (ICICIBANK.NS): continuous
    // clearing silently suppressed RED2(D) 2013-02-11 internally (not
    // just on the front end), which reshuffled E's entire subsequent
    // branch history. Edge-triggering at reactivation only touches state
    // from THIS point forward, after whatever already happened while
    // dead has already been faithfully recorded. Deliberately does NOT
    // touch buy.active/refHigh/refLow/tzBuy2/reentryThreshold -- those
    // are the base WTF TZ BUY/TZ BUY 2 tracking, which the user's own
    // earlier, hard-won correction established BAR ENTRY SL must never
    // freeze or reset (see this function's own note below on "BAR ENTRY
    // SL does not terminate PRIME TREND").
    const barTheoryAllowedNow = this.barTheoryAllowed(branchLbl, cur.date, pc.bornDate);
    if (barTheoryAllowedNow && buy.barTheoryWasBlocked) {
      buy.barPending = false;
      buy.red1 = null;
      buy.barLineages = [];
      buy.barSubCounter = 0;
      buy.barDeadLabels = new Set();
      buy.rearWinnerLabel = null;
      // ...except a REAR still alive: the PRIME TREND that just started grew
      // from it (REAR -> REAR 2 -> DTF TZ BUY -> BAR ENTRY). Confirmed
      // real-data (LT, A): REAR 14/06/2010, BAR ENTRY 27/09/2010.
      const rearAlive = buy.rearReenter !== null ? buy.rearReenter.sl === null : buy.rear !== null && buy.rear.sl === null;
      if (!rearAlive) {
        buy.rear = null;
        buy.rearReenter = null;
      }
      buy.awaitingBar2SinceRed2 = false;
    }
    buy.barTheoryWasBlocked = !barTheoryAllowedNow;

    const hasDeeperActive =
      buy.barLineages.length > 0 || buy.barPending || buy.rear !== null || buy.rearReenter !== null;
    const noBarYet = !hasDeeperActive;
    const red1PreexistingAtBuyLevel = buy.active && noBarYet && buy.red1 !== null && buy.red1.active;
    const preTodayBuyRef = buy.refHigh;

    let reactivatedToday = false;
    // Per the user's own direct correction: "BAR ENTRY SL does not
    // terminate PRIME TREND ... it is not primetrendend. All the SL
    // for a cycle which had PRIME TREND activated should be recorded.
    // Because when the race occurs, it will know the race towards
    // which level." PRIME TREND (DTF BAR ENTRY) dying does NOT freeze
    // or reset this buy at the WTF level at all -- TZ BUY 2 (and, once
    // IT also SL's, bare TZ BUY) keeps ratcheting and tracking its own
    // SL completely normally, exactly as if BAR ENTRY had never
    // existed. The reactivation cascade (BAR ENTRY SL -> BAR SL -> DTF
    // TZ BUY SL -> WTF TZ BUY 2 SL -> WTF TZ BUY SL) falls through
    // these ordinary, unmodified tiers one at a time, each with its
    // own genuine price-based SL -- only once WTF TZ BUY itself SL's
    // does the plain reactivation-above-reference branch below apply,
    // "like the 1st time." Confirmed real-data (ICICIBANK.NS, letter
    // D): TZ BUY 2 SL 2013-07-15 (own ref low ratcheted 2012-11-19,
    // 2013-03-18, 2013-04-01, 2013-04-08), then bare TZ BUY SL
    // 2013-07-29 (new low 2013-07-22) -- a PREVIOUS, now-removed
    // version of this function force-froze buy.active the moment BAR
    // ENTRY SL'd (2013-02-06), silently erasing both of these genuine
    // SLs and the eleven months of real ref-low ratcheting between
    // them.
    if (buy.active) {
      if (buy.barHighPool > buy.refHigh) buy.refHigh = buy.barHighPool;
      const isSl = cur.l <= buy.refLow && buy.refLow - cur.l >= THRESH - EPS && cur.c <= buy.refLow + EPS;
      let hh = false;
      let ll = false;
      if (noBarYet) {
        const red1ClearsToday = red1PreexistingAtBuyLevel && this.red1InvalidatesToday(buy, cur);
        if (!red1PreexistingAtBuyLevel || red1ClearsToday) {
          if (!buy.red1Ever || red1ClearsToday) {
            if (cur.h > buy.refHigh && cur.h - buy.refHigh >= ANY) {
              buy.refHigh = cur.h;
              hh = true;
            }
          } else {
            const diff = cur.h - buy.refHigh;
            if (cur.h > buy.refHigh && (diff < THRESH - EPS || cur.l < prev.l || cur.c < buy.refHigh)) {
              buy.refHigh = cur.h;
              hh = true;
            }
          }
        }
      }
      if (cur.l < buy.refLow) {
        const gap = buy.refLow - cur.l;
        if ((gap >= THRESH - EPS && cur.c > buy.refLow + EPS) || gap < THRESH - EPS) {
          buy.refLow = cur.l;
          ll = true;
        }
      }

      if (hh && buy.tzBuy2 === null) ev.push(`TZ BUY HH(${branchLbl})`);
      if (ll) ev.push(`TZ BUY LL(${branchLbl})`);

      if (isSl) {
        // Per the user's own rule: when the same candle also breaks a live
        // TZ BUY 2's own SL, show both -- "TZ BUY 2 SL, TZ BUY SL".
        // Display only: TZ BUY SL still governs the state below (the cycle
        // resumes from TZ BUY, the last SL'd event). Confirmed real-data
        // (ICICIBANK.NS, letter D): 11/01/2016 breaks TZ BUY 2's 220.95 and
        // TZ BUY's 218.62 together.
        const b2Now = buy.tzBuy2;
        if (
          b2Now !== null &&
          !b2Now.slActive &&
          cur.l < b2Now.refLow &&
          b2Now.refLow - cur.l >= THRESH - EPS &&
          cur.c <= b2Now.refLow + EPS
        ) {
          ev.push(`TZ BUY 2 SL(${branchLbl})`);
        }
        ev.push(`TZ BUY SL(${branchLbl})`);
        buy.reentryThreshold = this.currentTopRef(buy);
        buy.active = false;
        buy.barPending = false;
        buy.red1 = null;
        buy.barLineages = [];
        buy.barSubCounter = 0;
        buy.barDeadLabels = new Set();
        buy.rearWinnerLabel = null;
        buy.rear = null;
        buy.rearReenter = null;
        buy.tzBuy2 = null;
        buy.tzBuy2HhMuted = false;
        // A RED2 that confirmed under this now-dead generation, with its
        // own BAR never escalating to BAR 2 before TZ BUY itself SL'd,
        // must not permanently block every LATER TZ BUY reactivation (or
        // a wholly fresh TZ BUY under this same, reused letter) from ever
        // attaching a new top-level RED1 again -- `buy` is one persistent
        // object across this branch's entire life, reused verbatim across
        // every TZ BUY SL/reactivation, so nothing else ever resets this.
        // Confirmed real-data bug (MAZDOCK.NS, letter A): RED2 confirms
        // 2021-11-22 under the SECOND TZ BUY 2(A) generation, whose own
        // BAR (formed 2021-12-27) never escalates to BAR 2 before TZ BUY
        // 2 itself SL's (2022-02-21) -- the STALE flag that leaves then
        // silently blocked the THIRD generation (TZ BUY 2(A) reforms
        // 2022-08-29) from ever attaching a fresh RED1 again, for the
        // rest of this engine's life: the real 2022-12-12 RED1(A) (and
        // everything downstream of it -- RED2 2022-12-19, SAR/SAR 2 on
        // 2023-03-14/15, and the whole BAR THEORY cascade that follows)
        // never fired at all.
        buy.awaitingBar2SinceRed2 = false;
      }
    } else {
      // Per the user's own rule: "When reactivation occurs, it should
      // work like the 1st time. In case failure has gone till WTF
      // events like TZ BUY 2 or TZ BUY, 1st reactivation will be for
      // WTF followed by DTF events of TZ BUY -> BAR -> BAR ENTRY." Once
      // PRIME TREND has died (the freeze above already fired), WTF TZ
      // BUY reactivates on the SAME ordinary breakout-above-reference
      // shape as any other TZ BUY SL reactivation -- it does NOT wait
      // for DTF BAR ENTRY to come back first (`!primeTrendDead` was
      // the exact bug: BAR ENTRY essentially never reactivates on its
      // own once dead, so that gate made this branch unreachable).
      // Everything above WTF TZ BUY (TZ BUY 2, then DTF TZ BUY, BAR,
      // BAR ENTRY) then escalates again through the ordinary,
      // unmodified machinery below, exactly as a brand-new lineage
      // would -- no separate cascade state needed. Confirmed real-data
      // (ICICIBANK.NS, letter D): TZ BUY(D) must reactivate 2014-03-24
      // above D's own highest high since BAR ENTRY SL'd 2013-02-06.
      const ref = buy.reentryThreshold !== null ? buy.reentryThreshold : preTodayBuyRef;
      if (!this.milestoneBlocked(pc) && !this.newerJuniorHasLiveTzBuy2(pc) && cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref) {
        buy.active = true;
        buy.refHigh = cur.h;
        buy.refLow = cur.l;
        buy.red1Ever = false;
        buy.everHadRed1ThisLife = false;
        buy.currentLifeSince = cur.date;
        buy.red1 = null;
        buy.tzBuy2 = null;
        buy.tzBuy2HhMuted = false;
        buy.reentryThreshold = null;
        pc.redSinceEscalation = false;
        ev.push(`TZ BUY(${branchLbl})`);
        reactivatedToday = true;
      } else if (cur.h > ref && cur.h - ref >= ANY) {
        // Per the user's own rule: a dormant cycle's waiting price
        // ratchets on EVERY higher high, whether or not a newer junior
        // is blocking it -- being blocked only stops it waking up (the
        // milestoneBlocked check on the reactivation above), never stops
        // the ratchet. Same as REAR's own re-entry ratchet. Confirmed
        // real-data (ICICIBANK.NS, letter D 2012): blocked by E from
        // 11/2018, D's level froze at 365.70 while the high reached
        // 552.20, so a stale TZ BUY(D) fired on 24/08/2020.
        buy.reentryThreshold = cur.h;
        ev.push(`INVALID TZ BUY HH(${branchLbl})`);
      }
    }

    if (!reactivatedToday) {
      ev.push(...this.evalTzBuy2(pc, buy, prev, cur, preTodayBuyRef));
    }

    const preTodayLinRef = new Map<string, number>();
    const preTodayBar2Ref = new Map<string, number | null>();
    for (const lin of buy.barLineages) {
      preTodayLinRef.set(lin.label, lin.refHigh);
      preTodayBar2Ref.set(lin.label, lin.bar2 !== null ? lin.bar2.refHigh : null);
    }
    const preTodayRearRef = buy.rear !== null ? buy.rear.refHigh : null;
    const preTodayRreRef = buy.rearReenter !== null ? buy.rearReenter.refHigh : null;
    // Snapshot BEFORE today's dispatch chain runs -- a bare, still-alive
    // lineage can be silently swept from buy.barLineages THIS SAME
    // candle (the "whichever lineage's SL2 fires first wins... every
    // other lineage terminates immediately" rule in
    // evalBarLineagesProgress), with no BAR SL event of its own at all.
    // Reading buy.barLineages AFTER dispatch (as the outer parallel
    // RED1 gate below originally did) would then wrongly see "no bare
    // lineage" and let that gate fire on the EXACT candle the sweep
    // happened. Confirmed real-data bug (MAZDOCK.NS, letter A): BAR(A.6)
    // is bare and alive through 2026-01-12; on 2026-01-19, BAR SL2(A.5)
    // confirms and sweeps A.6 out of the array in the SAME candle --
    // RED1(A) then fired on that very candle, reading the post-sweep
    // state as if A.6 had never been there.
    const hasLiveBareLineageAtStart = buy.barLineages.some((l) => l.bar2 === null && l.sl === null);

    const newestLin = this.newestLiveLineage(buy.barLineages);
    if (newestLin !== null && !this.barHhSuppressedToday(buy, newestLin, prev, cur)) {
      const linHhEv = this.evalBarLineageHh(buy, newestLin, prev, cur);
      // Same backend-vs-visible split: a lineage formed while dormant has
      // no prior visible existence to keep ratcheting HH/LL for.
      if (!(pc.dormant && newestLin.bornDormant)) {
        if (newestLin.bar2 === null) {
          ev.push(...linHhEv);
        } else {
          ev.push(...linHhEv.filter((e) => e.startsWith("BAR LL(")));
        }
      }
    }

    // Real-data bug (INDNIPPON.NS): an older lineage racing in parallel
    // behind the newest one (still pre-SL, not yet dead) never got its own
    // refLow updated at all, since evalBarLineageHh (where "BAR LL(" is
    // computed) was only ever called for newestLin above. Its own SL check
    // further down still runs for every pre-SL lineage, so that SL kept
    // firing against a stale, un-lowered refLow. HH is deliberately NOT
    // extended to older lineages -- that suppression is the documented,
    // intentional rule one tier up; only the LL side needed this fix.
    for (const lin of buy.barLineages) {
      if (lin === newestLin || lin.sl !== null) continue;
      if (cur.l < lin.refLow) {
        const gap = lin.refLow - cur.l;
        if ((gap >= THRESH - EPS && cur.c > lin.refLow + EPS) || gap < THRESH - EPS) {
          lin.refLow = cur.l;
          // Same backend-vs-visible split as evalBarLineagesProgress's own
          // end filter: a lineage formed while its branch was dormant has
          // no prior visible existence to keep showing LL ratchets for.
          if (!(pc.dormant && lin.bornDormant)) ev.push(`BAR LL(${lin.label})`);
        }
      }
    }

    const bar2EvByLabel = new Map<string, string[]>();
    for (const lin of buy.barLineages) {
      bar2EvByLabel.set(lin.label, this.evalBar2(buy, lin, prev, cur, preTodayLinRef.get(lin.label) ?? null));
    }

    if (newestLin !== null && newestLin.bar2 !== null) {
      // Real-data bug (ICICIBANK.NS G.1): a lineage that has already
      // recovered above its own BAR SL reference high (sl.invalidated) has
      // nothing left to track toward -- its own BAR SL 2 is off the table
      // once that recovery happened. Once a newer BAR has reached BAR 2 (a
      // genuine BAR1-BAR2 active elsewhere), such an invalidated lineage is
      // terminated here, same as one that was never SL'd at all; only a
      // still-un-invalidated SL'd lineage keeps its "track toward BAR SL 2"
      // privilege.
      // Per the user's own rule (RELIANCE A.5): "If BAR reformed after the
      // INVALID BAR SL gets BAR 2 than earlier BAR SL will be terminated"
      // -- also once that earlier BAR SL has re-confirmed (revived), as
      // long as it has not reached BAR SL 2.
      const newestIdx = buy.barLineages.indexOf(newestLin);
      const surviving = buy.barLineages.filter(
        (l, i) =>
          l === newestLin ||
          (l.sl !== null && !l.sl.invalidated && !(l.revived && !l.sl.sl2 && i < newestIdx)),
      );
      buy.barLineages = surviving;
      for (const linSurvivor of surviving) {
        ev.push(...(bar2EvByLabel.get(linSurvivor.label) ?? []));
      }
    } else {
      for (const linEv of bar2EvByLabel.values()) ev.push(...linEv);
    }

    if (buy.rear !== null) {
      if (buy.rear.sl === null) {
        let rearEv = this.evalRearHhLl(pc, buy, buy.rear, prev, cur);
        if (buy.rear.dormant) rearEv = rearEv.filter((e) => e.includes("LL("));
        if (buy.rear.rear2 !== null) rearEv = rearEv.filter((e) => !e.startsWith("REAR HH("));
        ev.push(...rearEv);
      }
      ev.push(...this.evalRear2(pc, buy, buy.rear, prev, cur, preTodayRearRef));
    }

    if (buy.rearReenter !== null) {
      if (buy.rearReenter.sl === null) {
        let rreEv = this.evalRearReenterHhLl(pc, buy, buy.rearReenter, prev, cur);
        if (buy.rearReenter.dormant) rreEv = rreEv.filter((e) => e.includes("LL("));
        if (buy.rearReenter.rre2 !== null) {
          rreEv = rreEv.filter((e) => !e.startsWith("REAR RE-ENTER HH("));
        }
        ev.push(...rreEv);
      }
      ev.push(...this.evalRre2(pc, buy, buy.rearReenter, prev, cur, preTodayRreRef));
    }

    const barConfirmsToday =
      buy.barPending &&
      buy.active &&
      buy.barLineages.length === 0 &&
      (buy.rear !== null || buy.rearReenter !== null) &&
      this.barEntryShape(prev, cur);

    if (buy.rearReenter !== null && buy.rearReenter.sl !== null) {
      ev.push(...this.evalRearReenterSlProgress(pc, buy, buy.rearReenter, buy.rearReenter.sl, prev, cur));
    } else if (buy.rearReenter === null && buy.rear !== null && buy.rear.sl !== null) {
      ev.push(...this.evalRearSlProgress(pc, buy, buy.rear, buy.rear.sl, prev, cur));
    } else if (barConfirmsToday) {
      ev = ev.filter((e) => !(e.startsWith("REAR HH(") || e.startsWith("REAR RE-ENTER HH(")));
      ev.push(...this.checkBarPending(pc, buy, prev, cur, false));
    } else if (buy.barLineages.length > 0) {
      // Real-data bug (ICICIBANK.NS hypothetical, confirmed): a sibling
      // lineage's own BAR 2 SL event was already pushed into `ev` ABOVE
      // (the bar2EvByLabel push, before this dispatch even runs) using
      // the lineage array as it stood at the START of today -- so when
      // THIS SAME candle's SL-tier processing below both SL's that
      // sibling at the lineage level AND confirms genuine BAR SL2 for a
      // different lineage, the sibling gets correctly dropped from
      // buy.barLineages, but its earlier-pushed BAR 2 SL text was never
      // retracted. Confirmed wrong: "NO NEED TO RECORD BAR SL A.2 since
      // it automatically got terminated." Any lineage present before
      // this call but gone after it is terminated silently -- strip
      // every event already in `ev` for its label, not just the ones
      // evalBarLineagesProgress itself would have pushed.
      const labelsBefore = new Set(buy.barLineages.map((l) => l.label));
      ev.push(...this.evalBarLineagesProgress(pc, buy, prev, cur, preTodayBar2Ref));
      const labelsAfter = new Set(buy.barLineages.map((l) => l.label));
      const droppedLabels = [...labelsBefore].filter((l) => !labelsAfter.has(l));
      if (droppedLabels.length > 0) {
        ev = ev.filter((e) => !droppedLabels.includes(labelOf(e)));
      }
    } else if (buy.rearReenter !== null && !buy.rearReenter.dormant) {
      ev.push(...this.evalRearReenterProgress(pc, buy, buy.rearReenter, prev, cur));
    } else if (buy.rearReenter === null && buy.rear !== null && !buy.rear.dormant) {
      ev.push(...this.evalRearProgress(pc, buy, buy.rear, prev, cur));
    } else if (buy.barPending && buy.active) {
      ev.push(...this.checkBarPending(pc, buy, prev, cur, true));
    } else if (!buy.active) {
      // pass
    } else {
      ev.push(...this.progressTopLevelRed1(pc, buy, branchLbl, prev, cur));
    }

    // Per the user's own rule: "Once BAR 2 confirms, NEXT RED1-RED2 will
    // open the gate to BAR followed by BAR 2." The dispatch chain above
    // is a single if/else-if, so as long as `buy.barLineages.length >
    // 0` (the branch above this comment), the top-level RED1 tracker
    // above was NEVER reached at all -- not once, for as long as ANY
    // lineage stayed tracked, even one that escalated past BAR 2 years
    // ago and is now just quietly climbing toward its own eventual BAR
    // SL 2. That is the actual gap: it is not that an event fired and
    // got filtered, it is that the code could structurally never reach
    // the attachment check to begin with. This runs the SAME top-level
    // RED1 logic a SECOND time per candle, IN PARALLEL with whatever
    // `evalBarLineagesProgress` just did above -- never instead of it,
    // and never for a lineage that hasn't reached BAR 2 yet (pre-BAR-2,
    // the original gate -- RED1 stays blocked until this lineage either
    // dies or escalates -- is unchanged).
    //
    // `some(l => l.bar2 !== null)` alone is NOT that gate -- it answers
    // "has ANY lineage EVER reached BAR 2 at ANY point in this buy's
    // whole history," which stays true forever the instant it is ever
    // true once (a lineage past BAR 2 is never pruned from
    // buy.barLineages -- see newestLiveLineage's own comment), even
    // while a COMPLETELY SEPARATE, still-bare, still-alive lineage
    // (never escalated, never SL'd) sits in the SAME array right now.
    // Confirmed real-data bug (MAZDOCK.NS, letter A): BAR(A.6) forms
    // 2025-12-22 and is still bare and alive (never reaches its own
    // BAR 2, never SL's) through 2026-01-12 -- unlocked anyway because
    // A.5, a wholly unrelated lineage that escalated and died back in
    // September 2025, still satisfies `bar2 !== null` -- a direct
    // violation of "RED1-RED2 cannot occur for BARE BAR," the exact
    // pre-BAR-2 gate this comment already claims is unchanged. The real
    // condition also requires NO currently bare-and-alive lineage (bar2
    // still null, not yet SL'd either way) anywhere in the array --
    // that lineage's own slot is still "occupied" by an unresolved BAR 1
    // attempt, so the parallel top-level tracker must wait for it to
    // either escalate or die, same as the original gate always
    // required. Reads the PRE-dispatch snapshot
    // (hasLiveBareLineageAtStart), not buy.barLineages as it stands
    // now -- see that snapshot's own comment: A.6 was swept out of the
    // array entirely on this SAME candle (A.5's own BAR SL 2
    // confirming), so checking the post-dispatch array here would see
    // "no bare lineage" one candle too late.
    if (
      buy.active &&
      buy.barLineages.length > 0 &&
      !hasLiveBareLineageAtStart &&
      buy.barLineages.some((l) => l.bar2 !== null)
    ) {
      ev.push(...this.progressTopLevelRed1(pc, buy, branchLbl, prev, cur));
    }

    if (buy.rearReenter !== null && buy.rearReenter.dormant && buy.rearReenter.sl === null) {
      const rre = buy.rearReenter;
      if (cur.l < rre.refLow && rre.refLow - cur.l >= THRESH - EPS && cur.c <= rre.refLow + EPS) {
        ev.push(`REAR RE-ENTER SL(${branchLbl})`);
        const sl = new RearReenterSL(cur.l);
        sl.entryThreshold = this.rearTopRef(buy, cur);
        rre.sl = sl;
        rre.rre2 = null;
        buy.red1 = null;
        buy.barLineages = [];
        buy.barSubCounter = 0;
        buy.barDeadLabels = new Set();
        buy.rearWinnerLabel = null;
        buy.barPending = false;
      }
    } else if (buy.rear !== null && buy.rear.dormant && buy.rear.sl === null) {
      const rear = buy.rear;
      if (cur.l < rear.refLow && rear.refLow - cur.l >= THRESH - EPS && cur.c <= rear.refLow + EPS) {
        ev.push(`REAR SL(${branchLbl})`);
        const sl = new RearSL(cur.l);
        sl.entryThreshold = this.rearTopRef(buy, cur);
        rear.sl = sl;
        rear.rear2 = null;
        buy.barLineages = [];
        buy.barSubCounter = 0;
        buy.barDeadLabels = new Set();
        buy.rearWinnerLabel = null;
        buy.red1 = null;
        buy.barPending = false;
      }
    }

    if (buy.tzBuy2 !== null && !buy.tzBuy2HhMuted) {
      const deeperRefs: number[] = [];
      for (const lin of buy.barLineages) deeperRefs.push(lin.refHigh);
      for (const lin of buy.barLineages) if (lin.bar2 !== null) deeperRefs.push(lin.bar2.refHigh);
      if (buy.rear !== null) {
        deeperRefs.push(buy.rear.refHigh);
        if (buy.rear.rear2 !== null) deeperRefs.push(buy.rear.rear2.refHigh);
      }
      if (buy.rearReenter !== null) {
        deeperRefs.push(buy.rearReenter.refHigh);
        if (buy.rearReenter.rre2 !== null) deeperRefs.push(buy.rearReenter.rre2.refHigh);
      }
      if (deeperRefs.length > 0 && Math.max(...deeperRefs) >= buy.tzBuy2.refHigh) {
        buy.tzBuy2HhMuted = true;
      }
    }
    if (buy.tzBuy2HhMuted) {
      ev = ev.filter((e) => !e.startsWith("TZ BUY 2 HH("));
    }

    // TZ BUY SL is deliberately NOT in this set: per the user's own rule,
    // a same-candle TZ BUY 2 SL is shown alongside TZ BUY SL, not dropped.
    const slLabels = new Set<string>();
    for (const e of ev) {
      if (
        e.startsWith("BAR SL(") ||
        e.startsWith("REAR SL(") ||
        e.startsWith("REAR RE-ENTER SL(")
      ) {
        slLabels.add(labelOf(e));
      }
    }
    if (slLabels.size > 0) {
      ev = ev.filter((e) => {
        const isSuppressible =
          e.startsWith("BAR HH(") ||
          e.startsWith("BAR 2 SL(") ||
          e.startsWith("BAR 2 LL(") ||
          e.startsWith("REAR 2 SL(") ||
          e.startsWith("REAR 2 LL(") ||
          e.startsWith("REAR RE-ENTER 2 SL(") ||
          e.startsWith("REAR RE-ENTER 2 LL(") ||
          e.startsWith("TZ BUY 2 SL(") ||
          e.startsWith("TZ BUY 2 LL(");
        return !(isSuppressible && slLabels.has(labelOf(e)));
      });
    }

    const twoLabels: Record<string, Set<string>> = {
      "BAR HH(": new Set(),
      "REAR HH(": new Set(),
      "REAR RE-ENTER HH(": new Set(),
      "TZ BUY HH(": new Set(),
    };
    const prefixMap: [string, string][] = [
      ["BAR 2(", "BAR HH("], ["BAR 2 ", "BAR HH("],
      ["REAR RE-ENTER 2(", "REAR RE-ENTER HH("], ["REAR RE-ENTER 2 ", "REAR RE-ENTER HH("],
      ["REAR 2(", "REAR HH("], ["REAR 2 ", "REAR HH("],
      ["TZ BUY 2(", "TZ BUY HH("], ["TZ BUY 2 ", "TZ BUY HH("],
    ];
    for (const e of ev) {
      for (const [prefix, underlying] of prefixMap) {
        if (e.startsWith(prefix)) {
          twoLabels[underlying].add(labelOf(e));
        }
      }
    }
    if (Object.values(twoLabels).some((s) => s.size > 0)) {
      ev = ev.filter(
        (e) =>
          !Object.entries(twoLabels).some(
            ([underlying, labels]) => e.startsWith(underlying) && labels.has(e.slice(underlying.length, -1))
          )
      );
    }

    return ev;
  }

  // -----------------------------------------------------------------
  /** Single, shared gate for "is BAR THEORY (RED1/RED2/BAR/BAR 2, and
   * fresh WTF BAR formation generally) allowed to progress for this
   * branch right now" -- per the user's own rule: "IF PRIME TREND IS
   * ACTIVE, then only following weeks can be RED1-RED2-BAR-BAR2 ... If
   * PRIME TREND once got active and later SL'd BUT NOT REACTIVATED at
   * the time when WTF RED1 occurs then WTF RED1 will not be recorded,
   * neither in frontend nor in backend." The one exception is the
   * original scope of this mechanism -- a RED1 (or fresh BAR) that
   * forms BEFORE PRIME TREND has EVER activated for this buy's life
   * serves SPAWN ELIGIBILITY ("TZ GREEN - RED - TZ GREEN B") and is
   * still legitimate. So: allowed when PRIME TREND has never activated
   * before, OR it is currently active right now -- never when it
   * activated-then-died and has not yet reactivated.
   *
   * Every one of RED1's two attach sites (progressTopLevelRed1,
   * attachFreshRed1) and every fresh-WTF-BAR-formation site
   * (checkBarPending, the INVALID-BAR-SL same-lineage reform, and
   * evalBarLineagesProgress's own freshBarReady check) must call
   * through here rather than re-deriving this condition inline --
   * four of those five sites were independently missing this gate at
   * different points in this file's history (each only discovered via
   * its own separate real-data case) specifically because the
   * condition was copied by hand instead of shared. A future change to
   * this rule (or a future site that needs it) only has one place to
   * get right.
   *
   * Confirmed real-data (ICICIBANK.NS, letter D): RED1(D) 08/10/12
   * (PRIME TREND never yet activated) is legitimate; RED1(D) 16/06/14
   * (PRIME TREND activated-and-died 02/01/13-06/02/13, not yet
   * reactivated as of 16/06/14) must not attach at all; BAR(D.1)
   * 2011-02-14 (PRIME TREND died 2011-01-10, not yet reactivated) must
   * not form at all either. */
  // Per the user's own rule (2026-12-12): "Since BAR THEORY cannot occur
  // unless PRIME TREND IS active, RED 1 - RED 2 - BAR - BAR 2 - BAR SL -
  // BAR SL 2 is not needed ... better to not record [them] to avoid the
  // confusion." RED1 and a fresh BAR (and a BAR re-form) are recorded only
  // while this cycle's own PRIME TREND (DTF BAR ENTRY) is active -- not
  // even backend-only before PRIME TREND has ever activated, which is what
  // barTheoryAllowed below still permits for its other callers.
  private barFamilyAllowed(letter: string, date: string, bornDate: string): boolean {
    if (this.cycleHaltedByBarSl2Race(letter, date, bornDate)) return false;
    return this.barEntryActiveAt !== undefined && this.barEntryActiveAt(letter, date, bornDate);
  }

  // Per the user's own rule: "BAR SL 2 - SAR - SAR 2 confirmed the halt in
  // the current cycle. A race will start. PERIOD." Once this branch's own
  // BAR SL2 has its DTF SAR 2 confirmed, the cycle is over: none of its
  // lineages (not even a newer bare BAR) forms or re-forms a BAR / RED1
  // any more -- only REAR or a new cycle's TZ GREEN can follow. Read off
  // this engine's OWN BAR SL2 log (by the BAR SL2's week), never by a
  // letter looked up elsewhere. Confirmed real-data (FILATEX, letter C):
  // BAR SL2(C.1) 13/03/2023, SAR 29/03, SAR 2 31/03/2023 -- 02/05/2023 is
  // TZ GREEN, not BAR(C.2).
  // A REAR after that BAR SL2 restarts the cycle (REAR -> REAR 2 -> DTF TZ
  // BUY -> BAR ENTRY -> RED1 ...), so the halt ends there. `evenAfterRear`
  // is for the old TZ BUY 2, which stays over.
  private cycleHaltedByBarSl2Race(letter: string, date: string, bornDate: string, evenAfterRear = false): boolean {
    if (this.sar2DateForBarSl2 === undefined) return false;
    for (const e of this.barSl2Log) {
      if (e.label.split(".")[0] !== letter || e.date < bornDate || e.date > date) continue;
      if (!evenAfterRear && this.rearLog.some((r) => r.letter === letter && r.date > e.date && r.date <= date)) continue;
      const sar2 = this.sar2DateForBarSl2(e.date);
      if (sar2 !== null && date >= sar2) return true;
    }
    return false;
  }

  private barTheoryAllowed(letter: string, date: string, bornDate: string): boolean {
    const everActivated = this.barEntryEverActiveBefore !== undefined && this.barEntryEverActiveBefore(letter, date, bornDate);
    const currentlyActive = this.barEntryActiveAt !== undefined && this.barEntryActiveAt(letter, date, bornDate);
    return !everActivated || currentlyActive;
  }

  // -----------------------------------------------------------------
  /** The top-level, buy-wide RED1->RED2 attach-or-progress step --
   * factored out of the main dispatch chain so it can run from TWO
   * sites: its own ordinary dispatch slot (no BAR lineage currently
   * tracked at all), and, per the user's own rule ("once BAR 2
   * confirms, next RED1-RED2 will open the gate to BAR followed by BAR
   * 2"), a SECOND site that runs it IN PARALLEL with an already-
   * escalated lineage's own continued progress -- see that call site's
   * own comment for the real-data gap this closes. Identical logic
   * either way; only the caller's own gating differs. */
  private progressTopLevelRed1(pc: ParentCycle, buy: Buy, branchLbl: string, prev: Day, cur: Day): string[] {
    if (buy.red1 === null || !buy.red1.active) {
      const ev: string[] = [];
      // See barTheoryAllowed's own doc comment for the rule this gate
      // enforces.
      const red1Eligible = this.barFamilyAllowed(branchLbl, cur.date, pc.bornDate);
      // Needed separately below (not just the combined gate) to scope
      // everHadRed1ThisLife to the "before PRIME TREND ever activated"
      // exception case specifically.
      const primeTrendEverActivated =
        this.barEntryEverActiveBefore !== undefined && this.barEntryEverActiveBefore(branchLbl, cur.date, pc.bornDate);
      if (
        red1Eligible &&
        !buy.awaitingBar2SinceRed2 &&
        buy.tzBuy2 !== null &&
        !buy.tzBuy2.slActive &&
        cur.h <= prev.h &&
        cur.l < prev.l &&
        prev.l - cur.l >= THRESH - EPS &&
        cur.c <= prev.l
      ) {
        if (!buy.red1Ever) buy.refHighAtRed1 = buy.refHigh;
        buy.red1Ever = true;
        // Only the "before PRIME TREND ever activated" exception case
        // serves spawn eligibility -- RED1 firing normally while PRIME
        // TREND is currently active is ordinary BAR-theory operation and
        // must not separately keep the spawn-eligibility escape hatch
        // open afterward.
        if (!primeTrendEverActivated) buy.everHadRed1ThisLife = true;
        buy.red1 = new Red1(cur.h, cur.l);
        ev.push(`RED1(${branchLbl})`);
        this.hiddenEventLog.push({ letter: branchLbl, label: null, date: cur.date, event: "RED1" });
      }
      return ev;
    }
    return this.evalRed1Generic(pc, buy, buy, prev, cur);
  }

  // -----------------------------------------------------------------
  private evalRed1Generic(pc: ParentCycle, buy: Buy, stageObj: Stage, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    const label = branchLabel(pc.id);
    const red1 = buy.red1 as Red1;
    // Per the user's own rule: once BAR SL 2 -> SAR -> SAR 2 has halted
    // this cycle, nothing of its BAR family progresses any more -- a RED1
    // that was already open (e.g. the BAR SL2 week's own RED1) must not go
    // on to confirm RED2 after the halt (DIXON A, SAR 2 30/12/2025).
    if (this.cycleHaltedByBarSl2Race(label, cur.date, pc.bornDate)) {
      red1.active = false;
      return ev;
    }
    if (cur.h >= red1.refHigh && cur.h - red1.refHigh >= THRESH - EPS && cur.c >= red1.refHigh) {
      ev.push(`INVALID RED1(${label})`);
      this.hiddenEventLog.push({ letter: label, label: null, date: cur.date, event: "INVALID RED1" });
      red1.active = false;
      this.resetRed1Regime(stageObj);
      return ev;
    }

    if (cur.h > red1.refHigh && cur.h - red1.refHigh >= ANY) {
      red1.refHigh = cur.h;
      ev.push(`RED1 HH(${label})`);
    }

    if (cur.l < red1.refLow) {
      const red2Holds = cur.h <= prev.h && red1.refLow - cur.l >= THRESH - EPS && cur.c <= red1.refLow + EPS;
      if (red2Holds) {
        red1.active = false;
        ev.push(`RED2(${label})`);
        this.hiddenEventLog.push({ letter: label, label: null, date: cur.date, event: "RED2" });
        if (stageObj instanceof BarLineage || stageObj instanceof Rear || stageObj instanceof RearReenter) {
          stageObj.red2Ever = true;
        }
        if (stageObj instanceof BarLineage && stageObj.bar2 === null) {
          const idx = buy.barLineages.indexOf(stageObj);
          if (idx !== -1) {
            buy.barLineages.splice(idx, 1);
            const n = parseInt(stageObj.label.split(".").pop() as string, 10);
            buy.barDeadLabels.add(n);
          }
        }
        this.clearForNewBarGeneration(buy);
        buy.awaitingBar2SinceRed2 = true;
      } else {
        red1.refLow = cur.l;
        ev.push(`RED1 LL(${label})`);
      }
    }

    return ev;
  }

  private attachFreshRed1(pc: ParentCycle, buy: Buy, stageObj: BarLineage | Rear | RearReenter, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    if (buy.awaitingBar2SinceRed2) return ev;
    // Per the user's own rule: once the cascade has progressed this far
    // (this lineage already past BAR 2 -- the only case that reaches
    // this function at all, see its own call site), a fresh RED can
    // never occur again regardless of how far back things later SL --
    // the reactivation that follows is always TZ BUY's own climb back
    // above its reference high, never a RED marker. Same gate as
    // progressTopLevelRed1's own (eligible when PRIME TREND has never
    // activated before, OR it is currently active right now -- never
    // when it activated-then-died and has not yet reactivated). This
    // function had NO such gate at all before, bypassing it entirely
    // for any lineage already past BAR 2. Confirmed real-data
    // (ICICIBANK.NS, letter D): RED1(D) wrongly attached 2011-05-02 via
    // this exact path (buy.red1 already inactive from RED2 2010-11-22,
    // D.1 past BAR 2 since 2011-03-28) while PRIME TREND had died
    // 2011-01-10 and not yet reactivated.
    if (!this.barFamilyAllowed(branchLabel(pc.id), cur.date, pc.bornDate)) return ev;
    if (cur.h <= prev.h && cur.l < prev.l && prev.l - cur.l >= THRESH - EPS && cur.c <= prev.l) {
      if (!stageObj.red1Since) stageObj.refHighAtRed1 = stageObj.refHigh;
      stageObj.red1Since = true;
      buy.red1 = new Red1(cur.h, cur.l);
      ev.push(`RED1(${branchLabel(pc.id)})`);
      this.hiddenEventLog.push({ letter: branchLabel(pc.id), label: null, date: cur.date, event: "RED1" });
    }
    return ev;
  }

  private resetRed1Regime(stageObj: Stage): void {
    if (stageObj instanceof BarLineage || stageObj instanceof Rear || stageObj instanceof RearReenter) {
      stageObj.red1Since = false;
    } else {
      stageObj.red1Ever = false;
    }
  }

  private red1InvalidatesToday(buy: Buy, cur: Day): boolean {
    const red1 = buy.red1;
    if (red1 === null || !red1.active) return false;
    return cur.h >= red1.refHigh && cur.h - red1.refHigh >= THRESH - EPS && cur.c >= red1.refHigh;
  }

  // -----------------------------------------------------------------
  private barSlInvalidatesToday(lin: BarLineage, cur: Day): boolean {
    const sl = lin.sl;
    if (sl === null || sl.sl2 || sl.invalidated) return false;
    return cur.h >= sl.refHigh && cur.h - sl.refHigh >= THRESH - EPS && cur.c >= sl.refHigh;
  }

  private barEntryShape(prev: Day, cur: Day): boolean {
    return cur.l >= prev.l && cur.h > prev.h && cur.h - prev.h >= THRESH - EPS && cur.c >= prev.h;
  }

  private mechanism1ConfirmsToday(buy: Buy, prev: Day, cur: Day): boolean {
    return buy.barPending && this.barEntryShape(prev, cur);
  }

  private dormantBarLowCheck(buy: Buy, lin: BarLineage, sl: BarSL, cur: Day): string[] {
    const ev: string[] = [];
    if (cur.l < sl.refLow) {
      const gap = sl.refLow - cur.l;
      if (gap >= THRESH - EPS && cur.c <= sl.refLow + EPS) {
        ev.push(`BAR SL(${lin.label})`);
        this.hiddenEventLog.push({ letter: lin.label.split(".")[0], label: lin.label, date: cur.date, event: "BAR SL" });
        lin.sl = new BarSL(cur.h, cur.l);
        buy.red1 = null;
      } else {
        sl.refLow = cur.l;
        ev.push(`INVALID BAR LL(${lin.label})`);
      }
    }
    return ev;
  }

  private barHhSuppressedToday(buy: Buy, lin: BarLineage, prev: Day, cur: Day): boolean {
    if (lin.sl !== null && lin.sl.invalidated) return true;
    if (lin.sl !== null && lin.sl.sl2) return true;
    if (this.barSlInvalidatesToday(lin, cur)) return true;
    if (lin.sl === null && this.mechanism1ConfirmsToday(buy, prev, cur)) return true;
    return false;
  }

  private clearForNewBarGeneration(buy: Buy): void {
    buy.barPending = true;
  }

  private supersedeRearForNewBar(buy: Buy): void {
    if (buy.rearReenter && buy.rearReenter.sl === null && !buy.rearReenter.dormant) {
      buy.rearReenter.dormant = true;
      if (buy.rearReenter.rre2 !== null) buy.rearReenter.rre2.dormant = true;
    } else if (buy.rear && buy.rear.sl === null && !buy.rear.dormant) {
      buy.rear.dormant = true;
      if (buy.rear.rear2 !== null) buy.rear.rear2.dormant = true;
    }
  }

  // -----------------------------------------------------------------
  private checkBarPending(pc: ParentCycle, buy: Buy, prev: Day, cur: Day, supersedeRear = true): string[] {
    // Per the user's own rule: "If DTF BAR SL or BAR ENTRY SL or TZ BUY
    // SL is triggered, should not allow WTF BAR to occur" -- BAR THEORY
    // is not applicable at all while PRIME TREND is not currently
    // active, not even as backend-only state (unlike the dormant
    // convention elsewhere in this file, which keeps computing but
    // withholds only the visible text -- here the EVENT itself must
    // not occur, full stop, since even a backend-only "BAR(" would
    // still wrongly count as a same-day milestone against a sibling's
    // fresh spawn). No gate at all existed here before. Confirmed
    // real-data (ICICIBANK.NS, letter D): BAR(D.1) wrongly reforming
    // 2011-02-14 (PRIME TREND died 2011-01-10, not yet reactivated)
    // collaterally destroyed TZ GREEN(E)'s own same-day spawn attempt.
    if (!this.barFamilyAllowed(branchLabel(pc.id), cur.date, pc.bornDate)) return [];
    if (cur.l >= prev.l && cur.h > prev.h && cur.h - prev.h >= THRESH - EPS && cur.c >= prev.h) {
      const subLabel = this.nextBarLabel(buy, branchLabel(pc.id));
      const newLin = new BarLineage(subLabel, cur.h, cur.l);
      this.hiddenEventLog.push({ letter: branchLabel(pc.id), label: subLabel, date: cur.date, event: "BAR" });
      // A dormant branch has already been superseded by a newer sibling
      // and must not independently SURFACE a brand-new BAR lineage -- see
      // the matching comment in tz_engine_wtf.py's own checkBarPending for
      // the full real-data trace (INDNIPPON.NS) that exposed this. The
      // state change below still happens regardless of dormancy (confirmed,
      // ICICIBANK.NS branch F: RED1->RED2->BAR tracking for a raced-out
      // branch must keep computing at the backend exactly like REAR/REAR 2
      // already do) -- only the visible text is withheld while dormant,
      // via bornDormant (checked at every later HH/LL/SL/SL2/2 site too,
      // in evalBarLineagesProgress's own final filter).
      newLin.bornDormant = pc.dormant;
      buy.barLineages.push(newLin);
      buy.barPending = false;
      buy.barHighPool = Math.max(buy.barHighPool, cur.h);
      if (supersedeRear) this.supersedeRearForNewBar(buy);
      if (pc.dormant) return [];
      return [`BAR(${subLabel})`];
    }
    return [];
  }

  // =================== BAR family (multi-lineage) ===================
  private evalBarLineageHh(buy: Buy, lin: BarLineage, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    if (!lin.red1Since || this.red1InvalidatesToday(buy, cur)) {
      if (cur.h > lin.refHigh && cur.h - lin.refHigh >= ANY) {
        lin.refHigh = cur.h;
        buy.barHighPool = Math.max(buy.barHighPool, lin.refHigh);
        ev.push(`BAR HH(${lin.label})`);
      }
    } else {
      const diff = cur.h - lin.refHigh;
      if (cur.h > lin.refHigh && (diff < THRESH - EPS || cur.l < prev.l || cur.c < lin.refHigh)) {
        lin.refHigh = cur.h;
        buy.barHighPool = Math.max(buy.barHighPool, lin.refHigh);
        ev.push(`BAR HH(${lin.label})`);
      }
    }
    if (lin.sl === null && cur.l < lin.refLow) {
      const gap = lin.refLow - cur.l;
      if ((gap >= THRESH - EPS && cur.c > lin.refLow + EPS) || gap < THRESH - EPS) {
        lin.refLow = cur.l;
        ev.push(`BAR LL(${lin.label})`);
      }
    }
    return ev;
  }

  // ------------------- TZ BUY 2 / BAR 2 / REAR 2 / REAR RE-ENTER 2 -----
  private evalTzBuy2(pc: ParentCycle, buy: Buy, prev: Day, cur: Day, preTodayBuyRef: number | null): string[] {
    const ev: string[] = [];
    const label = branchLabel(pc.id);
    if (buy.tzBuy2 === null) {
      if (buy.active) {
        const ref = preTodayBuyRef !== null ? preTodayBuyRef : buy.refHigh;
        if (cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref) {
          buy.tzBuy2 = new Bar2(cur.h, cur.l);
          pc.redSinceEscalation = false;
          ev.push(`TZ BUY 2(${label})`);
        }
      }
      return ev;
    }
    if (!buy.active) {
      if (cur.h > buy.tzBuy2.refHigh && cur.h - buy.tzBuy2.refHigh >= ANY) {
        buy.tzBuy2.refHigh = cur.h;
        ev.push(`INVALID TZ BUY 2 HH(${label})`);
      }
      return ev;
    }
    const b2 = buy.tzBuy2;
    if (b2.slActive) {
      // A halted cycle (BAR SL2 -> SAR -> SAR 2) never re-forms its TZ BUY 2:
      // only REAR or a new cycle's TZ GREEN can follow (LT, letter C, 2018).
      if (this.cycleHaltedByBarSl2Race(label, cur.date, pc.bornDate, true)) return ev;
      const ref = b2.reentryThreshold !== null ? b2.reentryThreshold : b2.refHigh;
      if (cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref) {
        b2.refHigh = cur.h;
        b2.refLow = cur.l;
        b2.slActive = false;
        b2.reentryThreshold = null;
        pc.redSinceEscalation = false;
        buy.tzBuy2HhMuted = false;
        ev.push(`TZ BUY 2(${label})`);
      } else if (cur.h > ref && cur.h - ref >= ANY) {
        b2.refHigh = cur.h;
        b2.reentryThreshold = cur.h;
        ev.push(`INVALID TZ BUY 2 HH(${label})`);
      }
      return ev;
    }
    if (cur.l < b2.refLow) {
      const gap = b2.refLow - cur.l;
      if (gap >= THRESH - EPS && cur.c <= b2.refLow + EPS) {
        b2.reentryThreshold = this.currentTopRef(buy);
        b2.slActive = true;
        ev.push(`TZ BUY 2 SL(${label})`);
        buy.barLineages = [];
        buy.barSubCounter = 0;
        buy.barDeadLabels = new Set();
        buy.rearWinnerLabel = null;
        buy.barPending = false;
        buy.rear = null;
        buy.rearReenter = null;
        buy.red1 = null;
        // Same stale-flag fix as "TZ BUY SL"'s own reset above -- TZ BUY 2
        // can reactivate DIRECTLY from here (via b2.slActive, never going
        // through a fresh "TZ BUY SL") while the SAME `buy` object (and
        // its own awaitingBar2SinceRed2) persists untouched, so this is
        // the ACTUAL reset site real MAZDOCK.NS data exercises: letter A's
        // own RED2 (2021-11-22) and un-escalated BAR never reach "TZ BUY
        // SL(A)" at all -- TZ BUY 2 SL's here (2022-02-21), then
        // reactivates directly (2022-08-29) via INVALID TZ BUY 2 HH's own
        // quiet climb in between, the whole time on this one buy object.
        buy.awaitingBar2SinceRed2 = false;
        return ev;
      }
      b2.refLow = cur.l;
      ev.push(`TZ BUY 2 LL(${label})`);
    }
    if (cur.h > b2.refHigh && cur.h - b2.refHigh >= ANY) {
      b2.refHigh = cur.h;
      ev.push(`TZ BUY 2 HH(${label})`);
    }
    return ev;
  }

  private evalBar2(buy: Buy, lin: BarLineage, prev: Day, cur: Day, preTodayLinRef: number | null): string[] {
    const ev: string[] = [];
    if (lin.bar2 === null) {
      if (lin.sl === null) {
        const ref = preTodayLinRef !== null ? preTodayLinRef : lin.refHigh;
        if (cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref) {
          lin.bar2 = new Bar2(cur.h, cur.l);
          buy.awaitingBar2SinceRed2 = false;
          ev.push(`BAR 2(${lin.label})`);
          this.hiddenEventLog.push({ letter: lin.label.split(".")[0], label: lin.label, date: cur.date, event: "BAR 2" });
        }
      }
      return ev;
    }
    if (lin.sl !== null) {
      // Real-data bug (ICICIBANK.NS hypothetical, confirmed): INVALID
      // BAR HH is only a thing for a lineage that has reached genuine
      // BAR SL 2 (deep failure) -- a plain BAR SL (sl.sl2 still false)
      // has no HH concept at all, only INVALID BAR SL (handled by the
      // lineage-level SL-tier check, not here). Confirmed: "There was
      // not BAR SL 2 just a BAR SL. It will be looking for INVALID BAR
      // SL only ... INVALID BAR HH can occur only for the BAR after
      // BAR SL 2."
      if (lin.sl.sl2 && cur.h > lin.bar2.refHigh && cur.h - lin.bar2.refHigh >= ANY) {
        lin.bar2.refHigh = cur.h;
        ev.push(`INVALID BAR HH(${lin.label})`);
      } else if (cur.h > lin.bar2.refHigh) {
        lin.bar2.refHigh = cur.h;
      }
      return ev;
    }
    const b2 = lin.bar2;
    if (b2.slActive) {
      // Per the user's own rule (2026-12-09): "No need for BAR 2 to
      // reconfirm after BAR 2 SL" -- once BAR 2 SL has fired, this BAR's
      // BAR 2 stays SL'd; only the lineage's own BAR SL / BAR SL 2 (or a
      // fresh BAR) follows. Confirmed real-data (WOCKPHARMA, B.5): BAR 2
      // 03/08/2026, BAR 2 SL 10/08/2026 -- no second BAR 2 on 07/09/2026.
      // Its reference high still ratchets: REAR needs the highest high.
      if (cur.h > b2.refHigh) b2.refHigh = cur.h;
      return ev;
    }
    if (cur.l < b2.refLow) {
      const gap = b2.refLow - cur.l;
      if (gap >= THRESH - EPS && cur.c <= b2.refLow + EPS) {
        b2.slActive = true;
        // The SL candle's own higher high counts for BAR 2's reference high
        // (what REAR must clear). Confirmed real-data (LT, A.2): BAR 2 high
        // 700.00 -> 726.45 in the BAR 2 SL week 05/05/2008, so 08/06/2009
        // (close 703.03) is not a REAR.
        if (cur.h > b2.refHigh) b2.refHigh = cur.h;
        ev.push(`BAR 2 SL(${lin.label})`);
        return ev;
      }
      b2.refLow = cur.l;
      ev.push(`BAR 2 LL(${lin.label})`);
    }
    if (cur.h > b2.refHigh && cur.h - b2.refHigh >= ANY) {
      b2.refHigh = cur.h;
      ev.push(`BAR 2 HH(${lin.label})`);
    }
    return ev;
  }

  private evalRear2(pc: ParentCycle, buy: Buy, rear: Rear, prev: Day, cur: Day, preTodayRearRef: number | null): string[] {
    const ev: string[] = [];
    const label = branchLabel(pc.id);
    if (rear.rear2 === null) {
      if (rear.sl === null) {
        const ref = preTodayRearRef !== null ? preTodayRearRef : rear.refHigh;
        // Real-data bug (ICICIBANK.NS hypothetical, confirmed): once a
        // newer sibling has already won the race, this chain's REAR
        // (and its escalation to REAR 2) must keep confirming and
        // tracking its own reference internally exactly as if nothing
        // had happened -- "RECORDED AT THE BACKEND" -- so that if the
        // race ever reopens (the newer sibling's own TZ BUY 2 later
        // fails), this chain picks up from its own true current
        // reference, not a stale pre-race one. Only the VISIBLE text is
        // suppressed, in process()'s own output filter (see
        // racedOutByNewerTzBuy2's other use there) -- never the
        // confirmation logic itself.
        if (cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref) {
          rear.rear2 = new Bar2(cur.h, cur.l);
          pc.redSinceEscalation = false;
          ev.push(`REAR 2(${label})`);
        }
      }
      return ev;
    }
    if (rear.rear2.dormant) return ev;
    if (rear.sl !== null) {
      if (cur.h > rear.rear2.refHigh && cur.h - rear.rear2.refHigh >= ANY) {
        rear.rear2.refHigh = cur.h;
        ev.push(`INVALID REAR HH(${label})`);
      }
      return ev;
    }
    const r2 = rear.rear2;
    if (r2.slActive) {
      const ref = r2.reentryThreshold !== null ? r2.reentryThreshold : r2.refHigh;
      if (cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref) {
        r2.refHigh = cur.h;
        r2.refLow = cur.l;
        r2.slActive = false;
        r2.reentryThreshold = null;
        pc.redSinceEscalation = false;
        ev.push(`REAR 2(${label})`);
      } else if (cur.h > ref && cur.h - ref >= ANY) {
        r2.refHigh = cur.h;
        r2.reentryThreshold = cur.h;
        ev.push(`INVALID REAR 2 HH(${label})`);
      }
      return ev;
    }
    if (cur.l < r2.refLow) {
      const gap = r2.refLow - cur.l;
      if (gap >= THRESH - EPS && cur.c <= r2.refLow + EPS) {
        r2.reentryThreshold = this.rearTopRef(buy, cur);
        r2.slActive = true;
        ev.push(`REAR 2 SL(${label})`);
        buy.red1 = null;
        buy.barLineages = [];
        buy.barSubCounter = 0;
        buy.barDeadLabels = new Set();
        buy.rearWinnerLabel = null;
        buy.barPending = false;
        return ev;
      }
      r2.refLow = cur.l;
      ev.push(`REAR 2 LL(${label})`);
    }
    if (cur.h > r2.refHigh && cur.h - r2.refHigh >= ANY) {
      r2.refHigh = cur.h;
      ev.push(`REAR 2 HH(${label})`);
    }
    return ev;
  }

  private evalRre2(pc: ParentCycle, buy: Buy, rre: RearReenter, prev: Day, cur: Day, preTodayRreRef: number | null): string[] {
    const ev: string[] = [];
    const label = branchLabel(pc.id);
    if (rre.dormant) return ev;
    if (rre.rre2 === null) {
      if (rre.sl === null) {
        const ref = preTodayRreRef !== null ? preTodayRreRef : rre.refHigh;
        if (cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref) {
          rre.rre2 = new Bar2(cur.h, cur.l);
          ev.push(`REAR RE-ENTER 2(${label})`);
        }
      }
      return ev;
    }
    if (rre.sl !== null) {
      if (cur.h > rre.rre2.refHigh && cur.h - rre.rre2.refHigh >= ANY) {
        rre.rre2.refHigh = cur.h;
        ev.push(`INVALID REAR RE-ENTER HH(${label})`);
      }
      return ev;
    }
    const r2 = rre.rre2;
    if (r2.slActive) {
      const ref = r2.reentryThreshold !== null ? r2.reentryThreshold : r2.refHigh;
      if (cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref) {
        r2.refHigh = cur.h;
        r2.refLow = cur.l;
        r2.slActive = false;
        r2.reentryThreshold = null;
        ev.push(`REAR RE-ENTER 2(${label})`);
      } else if (cur.h > ref && cur.h - ref >= ANY) {
        r2.refHigh = cur.h;
        r2.reentryThreshold = cur.h;
        ev.push(`INVALID REAR RE-ENTER 2 HH(${label})`);
      }
      return ev;
    }
    if (cur.l < r2.refLow) {
      const gap = r2.refLow - cur.l;
      if (gap >= THRESH - EPS && cur.c <= r2.refLow + EPS) {
        r2.reentryThreshold = this.rearTopRef(buy, cur);
        r2.slActive = true;
        ev.push(`REAR RE-ENTER 2 SL(${label})`);
        buy.red1 = null;
        buy.barLineages = [];
        buy.barSubCounter = 0;
        buy.barDeadLabels = new Set();
        buy.rearWinnerLabel = null;
        buy.barPending = false;
        return ev;
      }
      r2.refLow = cur.l;
      ev.push(`REAR RE-ENTER 2 LL(${label})`);
    }
    if (cur.h > r2.refHigh && cur.h - r2.refHigh >= ANY) {
      r2.refHigh = cur.h;
      ev.push(`REAR RE-ENTER 2 HH(${label})`);
    }
    return ev;
  }

  // -----------------------------------------------------------------
  /** Advances every currently-alive BAR lineage's SL/SL2 state. Whichever
   * lineage's SL2 condition fires first wins: a fresh REAR forms off its
   * own reference, and every other lineage terminates immediately. */
  private evalBarLineagesProgress(
    pc: ParentCycle,
    buy: Buy,
    prev: Day,
    cur: Day,
    preTodayBar2Ref: Map<string, number | null>
  ): string[] {
    const labelId = branchLabel(pc.id);
    let rearWinner: [number, number] | null = null;
    let sl2ConfirmedToday = false;
    let reactivatedThisCandle = false;
    const perLineageEv = new Map<BarLineage, string[]>();
    const preEv: string[] = [];

    const newestForRed1 = this.newestLiveLineage(buy.barLineages);

    if (rearWinner === null) {
      for (const lin of Array.from(buy.barLineages)) {
        const linEv: string[] = [];
        perLineageEv.set(lin, linEv);
        if (lin.sl === null) {
          if (cur.l < lin.refLow && lin.refLow - cur.l >= THRESH - EPS && cur.c <= lin.refLow + EPS) {
            linEv.push(`BAR SL(${lin.label})`);
            this.hiddenEventLog.push({ letter: branchLabel(pc.id), label: lin.label, date: cur.date, event: "BAR SL" });
            lin.sl = new BarSL(cur.h, cur.l);
            if (lin.bar2 === null) {
              // Reverted: a fresh RED1 is not needed here -- once a
              // lineage has its own BAR SL, a brand-new BAR is already
              // free to form directly (see the newestIsDead-gated
              // freshBarReady check below), so there is nothing for a
              // same-candle RED1 to unlock. Confirmed: "Since it was BAR
              // SL, I doubt RED 1 was required since NEW BAR will anyways
              // be valid to occur." Scoped to a lineage that never
              // escalated past BAR 1 -- see the else branch just below for
              // one that did.
              buy.red1 = null;
              lin.red1Since = false;
            } else if (lin === newestForRed1 && buy.red1 !== null && buy.red1.active) {
              // Real-data bug (PAYTM.NS A.2, 19/01/26): once a lineage has
              // escalated past BAR 2, its own bare BAR SL does NOT make
              // the parent's RED1 moot the way it does for a lineage that
              // never got past BAR 1 (the branch above) -- "RED1-RED2
              // will not be required to be tracked if only BAR 1 has
              // formed and SL'd. RED1-RED2 will form once BAR 1-BAR 2 is
              // completed." The already-open RED1 must still be allowed
              // to confirm RED2 on this SAME candle, simultaneously with
              // this BAR SL. Confirmed: BAR SL(A.2) and RED2(A) both land
              // on 19/01/26.
              linEv.push(...this.evalRed1Generic(pc, buy, lin, prev, cur));
            }
            continue;
          }
          // Per the user's own rule: "RED1-RED2 will NOT be required to
          // be tracked if only BAR 1 has formed and SL'd. RED1-RED2 will
          // form once BAR 1-BAR 2 is completed" -- i.e. once BAR 1-BAR 2
          // is completed, never before. `evalBar2` confirms BAR 2 on a
          // plain breakout alone, with no RED1/RED2 precondition of its
          // own, so gating this on `lin.bar2 !== null` only withholds
          // the top-level RED1/RED2 tracker itself -- it cannot stop
          // this SAME bare lineage from escalating normally. Confirmed
          // real-data bug (MAZDOCK.NS, letter A): BAR(A.6) forms
          // 2025-12-22, still bare (never escalates, never SL's) when
          // this branch kept re-arming RED1(A) for it anyway (2026-01-19)
          // -- "RED1-RED2 cannot occur for BARE BAR."
          if (lin === newestForRed1 && lin.bar2 !== null) {
            const red1Preexisting = buy.red1 !== null && buy.red1.active;
            if (red1Preexisting) {
              linEv.push(...this.evalRed1Generic(pc, buy, lin, prev, cur));
            } else {
              // Real-data bug (MAZDOCK.NS A.2): `red2Ever` has no other
              // reader in this file -- its only purpose was ever this
              // gate, meant to say "this lineage already had its own
              // RED1->RED2, let a fresh new lineage take the next one
              // instead." That assumption breaks when this lineage never
              // dies (stays alive, still the newest, for years) -- no
              // fresh lineage ever gets a turn, so the gate just
              // permanently stops ANY further RED1(label) for this whole
              // branch the moment this one lineage's door first opens.
              // Confirmed: a still-alive lineage must keep re-arming its
              // own top-level RED1 for as many independent pullback
              // cycles as actually occur over its life, same as every
              // other continuous RED1->RED2 tracker in this codebase.
              linEv.push(...this.attachFreshRed1(pc, buy, lin, prev, cur));
            }
          }
          continue;
        }

        const sl = lin.sl;

        if (lin.bar2 === null) {
          // A single (never-escalated) BAR's own SL has no "INVALID BAR
          // SL", "BAR SL2", or REAR concept at all -- confirmed: "BAR SL
          // 2 can only occur for the 2 BAR and not single BAR" / "REAR
          // will now only occur above the BAR 2 reference high after
          // the BAR SL2." This lineage is simply a parked dead end from
          // here: only a fresh BAR reform (bottom of this function) is
          // the way forward.
          continue;
        }

        if (sl.invalidated) {
          linEv.push(...this.dormantBarLowCheck(buy, lin, sl, cur));
          continue;
        }

        if (!sl.sl2) {
          // Real-data bug (ICICIBANK.NS G.1): INVALID BAR SL is compulsory
          // to record once price closes back above a lineage's own BAR SL
          // reference high -- it is NOT a privilege of the newest lineage.
          // Confirmed wrong: "BAR SL HH ... There is no use of this. Once
          // closed above the BAR SL reference high, INVALID BAR SL
          // occurs." Gating it behind isNewest (as "VALID BAR should not
          // stop BAR SL 2 from occurring" originally did, confirmed on
          // SUZLON.NS B.6/B.7) only applies to a lineage that NEVER
          // recovers above its own SL reference -- that one legitimately
          // keeps climbing/BAR-SL2-watching forever in the background.
          // Once it DOES recover (this check fires), only the newest
          // lineage gets to literally reform as a fresh BAR under the
          // same label; a non-newest lineage just gets marked invalidated
          // and stops being tracked (see the sl.invalidated short-circuit
          // above, and the survivor filter above this function's own loop).
          const isNewest = lin === this.newestLiveLineage(buy.barLineages);
          if (cur.h >= sl.refHigh && cur.h - sl.refHigh >= THRESH - EPS && cur.c >= sl.refHigh) {
            linEv.push(`INVALID BAR SL(${lin.label})`);
            buy.barHighPool = Math.max(buy.barHighPool, cur.h);
            // Per the user's own rule: a new BAR lineage -- whether a
            // brand-new label or this same lineage reforming after its
            // own INVALID BAR SL -- requires a fresh RED1-RED2 (buy.
            // barPending) to have completed; recovering back above the
            // SL reference alone is not enough. This mirrors the
            // newestIsDead/freshBarReady fix just made to the sibling
            // fresh-BAR-formation check below, for the same reason:
            // escalated (bar2 !== null) lineages always need the door
            // reopened by RED1-RED2, never automatically.
            // Per the user's own rule: this reform is a fresh "BAR("
            // occurring just as much as a brand-new lineage is -- not
            // applicable at all while PRIME TREND is not currently
            // active (see barTheoryAllowed's own doc comment).
            const primeTrendGateOpen = this.barFamilyAllowed(branchLabel(pc.id), cur.date, pc.bornDate);
            if (isNewest && this.barEntryShape(prev, cur) && buy.barPending && primeTrendGateOpen) {
              // Per the user's own rule (RELIANCE A.5): "UNLESS NEW BAR -
              // BAR 2 DOES NOT CONFIRM, BAR SL - BAR SL 2 CAN OCCUR FOR"
              // the escalated BAR. The reformed BAR is a fresh bare BAR;
              // the old BAR / BAR 2 stays behind as a dormant lineage of
              // its own (same label), watching its BAR SL reference low.
              if (lin.bar2 !== null) {
                const old = Object.assign(Object.create(Object.getPrototypeOf(lin)), lin) as BarLineage;
                sl.invalidated = true;
                old.revived = true;
                const at = buy.barLineages.indexOf(lin);
                buy.barLineages.splice(at, 0, old);
              }
              lin.sl = null;
              lin.refHigh = cur.h;
              lin.refLow = cur.l;
              lin.red1Since = false;
              lin.red2Ever = false;
              lin.bar2 = null;
              reactivatedThisCandle = true;
              buy.barPending = false;
              linEv.push(`BAR(${lin.label})`);
              // A re-formed BAR of a cycle asleep behind a junior: its text is
              // dropped below, so log it like a fresh BAR. Confirmed
              // real-data (LT): BAR(C.1) 20/10/2014 before BAR 2 27/10/2014.
              if (pc.dormant && lin.bornDormant) {
                this.hiddenEventLog.push({ letter: branchLabel(pc.id), label: lin.label, date: cur.date, event: "INVALID BAR SL" });
                this.hiddenEventLog.push({ letter: branchLabel(pc.id), label: lin.label, date: cur.date, event: "BAR" });
              }
              // Real-data bug (COCHINSHIP.NS B.2/B.3): a bare, never-escalated
              // sibling that died long before this reform (e.g. a BAR SL with
              // no BAR 2, sitting untouched for months) must not be left in
              // buy.barLineages once THIS lineage resumes as the active one --
              // otherwise that stale sibling, sitting after `lin` in the
              // array purely by insertion order, becomes `literalNewest` in
              // evalBarLineagesProgress's own freshBarReady check below and
              // wrongly lets a brand-new number jump the queue on the very
              // next entry-shape candle, without the RED1->RED2 cycle this
              // active lineage has to complete first. Confirmed: "BAR 1 B.2
              // is active... B.3 cannot just jump in without RED1-RED2."
              // Only a bare dead end (bar2 === null) is dropped here -- one
              // that escalated keeps its own "track toward BAR SL 2"
              // privilege, same as the survivor filter elsewhere in this
              // function.
              for (const sibling of Array.from(buy.barLineages)) {
                if (sibling === lin) continue;
                if (sibling.sl !== null && sibling.bar2 === null) {
                  const idx = buy.barLineages.indexOf(sibling);
                  if (idx !== -1) {
                    buy.barLineages.splice(idx, 1);
                    const n = parseInt(sibling.label.split(".").pop() as string, 10);
                    buy.barDeadLabels.add(n);
                  }
                }
              }
            } else {
              sl.invalidated = true;
              lin.revived = true;
              linEv.push(...this.dormantBarLowCheck(buy, lin, sl, cur));
            }
            continue;
          }
          if (cur.h > sl.refHigh && cur.h - sl.refHigh >= ANY) {
            sl.refHigh = cur.h;
            buy.barHighPool = Math.max(buy.barHighPool, sl.refHigh);
            linEv.push(`BAR SL HH(${lin.label})`);
          }
          if (cur.l < sl.refLow) {
            const gap = sl.refLow - cur.l;
            if ((gap >= THRESH - EPS && cur.c > sl.refLow + EPS) || gap < THRESH - EPS) {
              sl.refLow = cur.l;
              linEv.push(`BAR SL LL(${lin.label})`);
            }
          }
          if (cur.l < sl.refLow && sl.refLow - cur.l >= THRESH - EPS && cur.c <= sl.refLow + EPS) {
            linEv.push(`BAR SL2(${lin.label})`);
            sl.sl2 = true;
            sl2ConfirmedToday = true;
            buy.barPending = false;
            // "Winner takes all": only the FIRST lineage to reach genuine
            // BAR SL2 in this window is REAR-eligible -- see
            // buy.rearWinnerLabel's own comment.
            if (buy.rearWinnerLabel === null) buy.rearWinnerLabel = lin.label;
            // This lineage's own BAR 2 DID confirm before ultimately
            // failing here -- "once BAR 2 confirms, next RED1-RED2 will
            // open the gate to BAR followed by BAR 2" (the same rule
            // the parallel top-level RED1 check in the main dispatch
            // enforces) applies regardless of whether this lineage goes
            // on to recover via REAR. Without this, a lineage that
            // reaches BAR SL2 without REAR ever clearing its own (very
            // real, correctly unforgiving) all-time-high bar stays
            // permanently stuck -- awaitingBar2SinceRed2 was last set by
            // the RED2 that originally licensed THIS bar, and nothing
            // else under this buy object will ever reach a fresh BAR 2
            // to clear it again, permanently jamming the top-level RED1
            // tracker. Confirmed real-data (DIXON.NS, letter A): BAR
            // SL2(A.2) 2022-05-09 -- REAR never clears A.2's own
            // 6243.6 all-time-high reference (genuinely correct, not a
            // bug) -- but the real, price-verified RED1(A) 2022-09-19 /
            // RED2(A) 2022-12-05 must still be reachable.
            // ...but only when no NEWER BAR attempt has formed since:
            // that newer BAR (formed off the last RED1-RED2) is the one
            // whose own BAR 2 must come before the next RED1 -- "RED1-RED2
            // cannot occur for BARE BAR". Confirmed real-data
            // (WOCKPHARMA, letter A): BAR(A.2) 28/11/11 is bare when
            // BAR SL2(A.1) confirms 02/01/12, so no RED1(A) there.
            const newerAttempt = buy.barLineages.indexOf(lin) < buy.barLineages.length - 1;
            if (!newerAttempt) buy.awaitingBar2SinceRed2 = false;
            // Backend-truth log, independent of bornDormant text
            // suppression below -- confirmed real-data (DIXON.NS branch
            // B.3): a BAR SL2 can fire for a sub-lineage that was itself
            // born while its branch was dormant, in which case its own
            // text (this push included) never reaches visible output at
            // all (see the bornDormant filter later in this function).
            // Callers that need to know BAR SL2 genuinely happened --
            // regardless of whether anything was ever shown for it --
            // read this log instead of grepping visible trace text.
            this.barSl2Log.push({ label: lin.label, date: cur.date, low: cur.l });
          }
        } else if (!this.rearAncestorTerminated(buy)) {
          // REAR only ever occurs above BAR 2's own reference high, and
          // only once this lineage has confirmed genuine BAR SL2 (sl.sl2
          // true -- the else branch of the !sl.sl2 check above). A bare
          // BAR SL alone never opens REAR eligibility.
          // "Winner takes all": only the FIRST lineage under THIS buy to
          // reach genuine BAR SL2 is REAR-eligible -- a later lineage
          // reaching its own independent BAR SL2 afterward (the raw
          // RED1->RED2 unsticking mechanism keeps forming these, see
          // barSl2Log's own comment) must NOT reopen REAR off its own,
          // typically far lower, reference. Confirmed real-data
          // (ICICIBANK.NS, letter C): BAR SL2(C.5) 2008-06-02 (reference
          // 176.55) is the winner; BAR SL2(C.6) 2009-02-24 (reference
          // only 97.93) is noise -- without this gate, REAR(C) wrongly
          // fired 2009-05-18 off C.6's 97.93 the moment that cleared,
          // instead of waiting for C.5's own 176.55 (the real clearance
          // only comes in 2010). This is scoped to lineages under THIS
          // SAME buy object -- it does not touch the separate, confirmed
          // cross-BRANCH case (ETERNAL.NS, branch B's own BAR 2(B.1)
          // reaching REAR independently of an unrelated sibling branch's
          // own TZ BUY/TZ BUY 2 progress), since each branch has its own
          // Buy instance and thus its own independent rearWinnerLabel.
          if (lin.label === buy.rearWinnerLabel) {
            // Per the user's own rule: "BAR SL 2 - SAR - SAR 2 is
            // mandatory for REAR" -- WTF REAR does not open just because
            // WTF's own BAR SL2 confirmed; it also needs the DTF SAR 2
            // (the corresponding DTF-level ladder, anchored off this same
            // BAR SL2's own reference low) to have ALSO confirmed, by
            // this candle's date. See sar2EverConfirmedBefore's own
            // constructor comment for why this is permissive
            // (unconstrained) whenever that callback is not supplied.
            const sar2Gate =
              this.sar2EverConfirmedBefore === undefined || this.sar2EverConfirmedBefore(labelId, cur.date, pc.bornDate);
            const preRef = preTodayBar2Ref.get(lin.label);
            const rearRef = preRef !== undefined && preRef !== null ? preRef : (lin.bar2 as Bar2).refHigh;
            const isRear = cur.l >= prev.l && cur.h > rearRef && cur.h - rearRef >= THRESH - EPS && cur.c >= rearRef;
            if (isRear && sar2Gate) {
              rearWinner = [cur.h, cur.l];
              break;
            }
          }
        }
      }
    }

    if (sl2ConfirmedToday) {
      for (const linObj of Array.from(perLineageEv.keys())) {
        if (linObj.sl !== null && !linObj.sl.sl2) {
          perLineageEv.set(linObj, []);
        }
      }
      // A bare (never-escalated) lineage that is NEWER than every lineage
      // reaching BAR SL2 today is the most recent BAR attempt: its own
      // plain BAR SL already reopened the door for a fresh BAR on the
      // next entry-shape candle, and an OLDER lineage's later BAR SL2
      // must not take that away (WOCKPHARMA, letter A: BAR(A.2)
      // 28/11/11 -> BAR SL(A.2) 12/12/11, then BAR SL2(A.1) 02/01/12).
      let lastSl2Idx = -1;
      buy.barLineages.forEach((l, i) => { if (l.sl !== null && l.sl.sl2) lastSl2Idx = i; });
      buy.barLineages = buy.barLineages.filter(
        (l, i) => l.sl === null || l.sl.sl2 || (l.bar2 === null && i > lastSl2Idx)
      );
    }

    let ev: string[] = [...preEv];
    for (const linEv of perLineageEv.values()) ev.push(...linEv);

    if (rearWinner !== null) {
      const [rh, rl] = rearWinner;
      const rear = new Rear(rh, rl);
      ev = [`REAR(${labelId})`];
      this.rearLog.push({ letter: labelId, date: cur.date });
      // A new start: nothing left over from before the crash (e.g. a RED2 still
      // waiting for its BAR 2) may block this REAR cycle's own RED1.
      buy.awaitingBar2SinceRed2 = false;
      buy.red1 = null;
      buy.rearReenter = null;
      buy.rear = rear;
      buy.barLineages = [];
      buy.barSubCounter = 0;
      buy.barDeadLabels = new Set();
      buy.rearWinnerLabel = null;
      buy.barPending = false;
      return ev;
    }

    // Real-data bug (MAZDOCK.NS): this must be the LITERAL newest entry
    // (the most recent BAR attempt), not newestLiveLineage()'s own
    // filtered answer -- that filter deliberately skips a dead,
    // never-escalated lineage to fall back to an OLDER sibling for
    // labeling purposes (which lineage counts as "the" active one), but
    // reusing it here asks a different question entirely: "did the most
    // recent attempt just fail." When the most recent attempt (e.g.
    // A.3) dies with a bare SL while an OLDER sibling (A.2) is still
    // alive underneath it, newestLiveLineage() falls back to A.2 -- not
    // dead -- and this check wrongly concluded nothing had failed,
    // permanently blocking the next fresh BAR from ever forming (A.2
    // never dies on its own to unblock it). A bare (bar2-null) lineage's
    // own SL is "dead enough to reform" here on every timeframe, weekly
    // included -- confirmed: "every BAR will be considered as the BASE
    // BAR unless there is BAR 1 - BAR 2 - BAR SL - BAR SL 2." REAR
    // already gets first crack at every candle via the chain-wide
    // anchor check above (which returns early when it wins), so this
    // plain reform is a genuinely parallel, lower-priority path -- it
    // only ever fires on a candle where REAR itself did NOT also
    // qualify -- not a shortcut that starves REAR out the way an
    // earlier, narrower version of this flag prevented (back when REAR
    // had no path of its own for a bare lineage at all).
    const literalNewest = buy.barLineages.length > 0 ? buy.barLineages[buy.barLineages.length - 1] : null;
    // Per the user's own rule: a BARE (never-escalated, bar2 === null)
    // BAR's plain SL is a dead end that reopens the door for a fresh BAR 1
    // on the very next entry-shape candle with no RED1-RED2 of its own
    // needed. But once a lineage has ESCALATED to BAR 2, only a fresh
    // RED1-RED2 (buy.barPending, set whenever RED2 actually confirms --
    // before, on, or after this SL/SL2) reopens that door again, whether
    // this lineage died via a plain SL or went all the way to BAR SL2.
    // The old version of this check treated ANY SL-without-SL2 lineage as
    // an automatic dead end regardless of whether it had ever escalated,
    // wrongly letting a fresh BAR form without RED1-RED2 completing.
    const newestIsDead =
      literalNewest === null ||
      (literalNewest.bar2 === null && literalNewest.sl !== null && !literalNewest.sl.sl2);
    // Per the user's own rule (DIXON A.7, BAR SL2 16/06/2025): after a BAR
    // SL2 whose own SAR -> SAR 2 has NOT confirmed (no SAR below it, or only
    // SAR followed by INVALID SAR), the next green is a BAR straight away,
    // without a fresh RED1 -> RED2. Once that SAR 2 confirms, the cycle is
    // halted instead (barFamilyAllowed below already blocks it).
    const sl2DoorOpen = literalNewest !== null && literalNewest.sl !== null && literalNewest.sl.sl2;
    const freshBarReady = newestIsDead || buy.barPending || sl2DoorOpen;
    // Per the user's own rule: this fresh BAR lineage formation is not
    // applicable at all while PRIME TREND is not currently active --
    // see barTheoryAllowed's own doc comment.
    const primeTrendGateOpenForFreshBar = this.barFamilyAllowed(labelId, cur.date, pc.bornDate);
    if (!reactivatedThisCandle && buy.active && freshBarReady && this.barEntryShape(prev, cur) && primeTrendGateOpenForFreshBar) {
      const surviving: BarLineage[] = [];
      const dropped: BarLineage[] = [];
      for (const l of buy.barLineages) {
        if (l.sl === null || l.bar2 !== null) {
          surviving.push(l);
        } else {
          dropped.push(l);
        }
      }
      for (const l of dropped) {
        if (l.sl !== null && l.bar2 === null) {
          const n = parseInt(l.label.split(".").pop() as string, 10);
          buy.barDeadLabels.add(n);
        }
      }
      buy.barLineages = surviving;
      const subLabel = this.nextBarLabel(buy, labelId);
      const freshLin = new BarLineage(subLabel, cur.h, cur.l);
      this.hiddenEventLog.push({ letter: labelId, label: subLabel, date: cur.date, event: "BAR" });
      // Same backend-vs-visible split as checkBarPending: compute and
      // mutate state regardless of dormancy, withhold the text only.
      freshLin.bornDormant = pc.dormant;
      buy.barLineages.push(freshLin);
      buy.barPending = false;
      buy.barHighPool = Math.max(buy.barHighPool, cur.h);
      if (!pc.dormant) ev.push(`BAR(${subLabel})`);
    }

    // Everything else this function pushed for an EXISTING lineage (HH,
    // LL, SL, SL2, 2, 2 HH/LL/SL, INVALID BAR SL/HH) stays on SL_LL_KEYS's
    // always-visible-while-dormant allowlist upstream -- correct for a
    // lineage that was already visible before its branch went dormant
    // (ETERNAL.NS: REAR 2's own SL/re-entry must not vanish just because
    // a sibling's milestone made the branch dormant), but wrong for one
    // that never had a visible existence at all. Strip those here, the
    // one place with both the full lineage objects and every event this
    // candle produced for them.
    if (pc.dormant) {
      ev = ev.filter((e) => {
        const lins = Array.from(perLineageEv.keys()).filter((l) => l.label === labelOf(e));
        return !(lins.length > 0 && lins.every((l) => l.bornDormant));
      });
    }

    return ev;
  }

  // =================== REAR family ===================
  private evalRearHhLl(pc: ParentCycle, buy: Buy, rear: Rear, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    const label = branchLabel(pc.id);
    if (!rear.red1Since || rear.dormant || this.red1InvalidatesToday(buy, cur)) {
      if (cur.h > rear.refHigh && cur.h - rear.refHigh >= ANY) {
        rear.refHigh = cur.h;
        ev.push(`REAR HH(${label})`);
      }
    } else {
      const diff = cur.h - rear.refHigh;
      if (cur.h > rear.refHigh && (diff < THRESH - EPS || cur.l < prev.l || cur.c < rear.refHigh)) {
        rear.refHigh = cur.h;
        ev.push(`REAR HH(${label})`);
      }
    }
    if (cur.l < rear.refLow) {
      const gap = rear.refLow - cur.l;
      if ((gap >= THRESH - EPS && cur.c > rear.refLow + EPS) || gap < THRESH - EPS) {
        rear.refLow = cur.l;
        ev.push(`REAR LL(${label})`);
      }
    }
    return ev;
  }

  private evalRearProgress(pc: ParentCycle, buy: Buy, rear: Rear, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    const label = branchLabel(pc.id);
    if (cur.l < rear.refLow && rear.refLow - cur.l >= THRESH - EPS && cur.c <= rear.refLow + EPS) {
      ev.push(`REAR SL(${label})`);
      const sl = new RearSL(cur.l);
      sl.entryThreshold = this.rearTopRef(buy, cur);
      rear.sl = sl;
      rear.rear2 = null;
      buy.barLineages = [];
      buy.barSubCounter = 0;
      buy.barDeadLabels = new Set();
      buy.rearWinnerLabel = null;
      buy.red1 = null;
      buy.barPending = false;
      return ev;
    }
    const red1Preexisting = buy.red1 !== null && buy.red1.active;
    // RED1 only attaches after REAR has ALSO escalated to REAR 2 (REAR
    // itself is only a shallow confirmation, per "REAR 2 will come into
    // picture only when BAR faces BAR SL2" -- REAR 2 and this RED1-
    // RED2-to-fresh-BAR cycle are the two independent next steps once
    // REAR 2 exists, same as everywhere else in this engine).
    if (red1Preexisting) {
      ev.push(...this.evalRed1Generic(pc, buy, rear, prev, cur));
    } else if (rear.rear2 !== null && !rear.rear2.slActive) {
      // Same MAZDOCK.NS fix as the BarLineage case above: `red2Ever`
      // must not permanently block a fresh RED1 from re-arming on this
      // same still-alive REAR 2 -- it only ever meant "already had one
      // cycle," not "can never have another."
      ev.push(...this.attachFreshRed1(pc, buy, rear, prev, cur));
    }
    return ev;
  }

  private evalRearSlProgress(pc: ParentCycle, buy: Buy, rear: Rear, sl: RearSL, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    const labelId = branchLabel(pc.id);
    const ref = sl.entryThreshold;
    const isReenter = cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref;
    if (isReenter && !this.milestoneBlocked(pc)) {
      buy.rearReenter = new RearReenter(cur.h, cur.l);
      ev.push(`REAR RE-ENTER(${labelId})`);
      rear.dormant = true;
      return ev;
    }
    // Real-data bug (ICICIBANK.NS): this ratchet used to be gated behind
    // !milestoneBlocked(pc) too -- but unlike the reenter-CONFIRMATION
    // check above (which correctly stays blocked), the quiet reference-
    // tracking itself must NEVER stall just because a newer sibling
    // currently leads, exactly like every analogous recovery elsewhere.
    if (cur.h > ref && cur.h - ref >= ANY) {
      sl.entryThreshold = cur.h;
      ev.push(`INVALID REAR SL HH(${labelId})`);
    }
    return ev;
  }

  // =================== REAR RE-ENTER family ===================
  private evalRearReenterHhLl(pc: ParentCycle, buy: Buy, rre: RearReenter, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    const label = branchLabel(pc.id);
    if (!rre.red1Since || rre.dormant || this.red1InvalidatesToday(buy, cur)) {
      if (cur.h > rre.refHigh && cur.h - rre.refHigh >= ANY) {
        rre.refHigh = cur.h;
        ev.push(`REAR RE-ENTER HH(${label})`);
      }
    } else {
      const diff = cur.h - rre.refHigh;
      if (cur.h > rre.refHigh && (diff < THRESH - EPS || cur.l < prev.l || cur.c < rre.refHigh)) {
        rre.refHigh = cur.h;
        ev.push(`REAR RE-ENTER HH(${label})`);
      }
    }
    if (cur.l < rre.refLow) {
      const gap = rre.refLow - cur.l;
      if ((gap >= THRESH - EPS && cur.c > rre.refLow + EPS) || gap < THRESH - EPS) {
        rre.refLow = cur.l;
        ev.push(`REAR RE-ENTER LL(${label})`);
      }
    }
    return ev;
  }

  private evalRearReenterProgress(pc: ParentCycle, buy: Buy, rre: RearReenter, prev: Day, cur: Day): string[] {
    const ev: string[] = [];
    const label = branchLabel(pc.id);
    if (cur.l < rre.refLow && rre.refLow - cur.l >= THRESH - EPS && cur.c <= rre.refLow + EPS) {
      ev.push(`REAR RE-ENTER SL(${label})`);
      const sl = new RearReenterSL(cur.l);
      sl.entryThreshold = this.rearTopRef(buy, cur);
      rre.sl = sl;
      rre.rre2 = null;
      buy.red1 = null;
      buy.barLineages = [];
      buy.barSubCounter = 0;
      buy.barDeadLabels = new Set();
      buy.rearWinnerLabel = null;
      buy.barPending = false;
      return ev;
    }
    const red1Preexisting = buy.red1 !== null && buy.red1.active;
    if (red1Preexisting) {
      ev.push(...this.evalRed1Generic(pc, buy, rre, prev, cur));
    } else if (rre.rre2 !== null && !rre.rre2.slActive) {
      // Same MAZDOCK.NS fix as BarLineage/Rear above.
      ev.push(...this.attachFreshRed1(pc, buy, rre, prev, cur));
    }
    return ev;
  }

  private evalRearReenterSlProgress(
    pc: ParentCycle,
    buy: Buy,
    rre: RearReenter,
    sl: RearReenterSL,
    prev: Day,
    cur: Day
  ): string[] {
    const ev: string[] = [];
    const labelId = branchLabel(pc.id);
    const ref = sl.entryThreshold;
    const isReenterAgain = cur.l >= prev.l && cur.h > ref && cur.h - ref >= THRESH - EPS && cur.c >= ref;
    if (isReenterAgain && !this.milestoneBlocked(pc)) {
      ev.push(`REAR RE-ENTER(${labelId})`);
      rre.sl = null;
      rre.refHigh = cur.h;
      rre.refLow = cur.l;
      rre.red1Since = false;
      rre.dormant = false;
      rre.red2Ever = false;
      return ev;
    }
    // Real-data bug (ICICIBANK.NS): same fix as REAR's own SL ratchet --
    // the quiet reference-tracking must never stall behind
    // milestoneBlocked, only the confirmation check above stays gated.
    if (cur.h > ref && cur.h - ref >= ANY) {
      sl.entryThreshold = cur.h;
      ev.push(`INVALID REAR RE-ENTER SL HH(${labelId})`);
    }
    return ev;
  }
}

// ---------------------------------------------------------------------
// Public helpers
// ---------------------------------------------------------------------

export interface HistoryRowLike {
  date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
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

/** Runs a fresh TZEngine over a sequence of OHLC rows (ascending by date)
 * and produces a date -> comma-joined-event-string map, matching
 * tz_engine_wtf.py's own run_series(). Rows with any null OHLC field are
 * dropped first. The first row never gets an event (no "prev" to compare
 * against). */
export function computeWtfEvents(rows: HistoryRowLike[], isWeekly: boolean = false): Map<string, string> {
  const days = toDays(rows);
  const engine = new TZEngine(isWeekly);
  const map = new Map<string, string>();
  for (let i = 1; i < days.length; i++) {
    const events = engine.process(days[i - 1], days[i]);
    if (events.length > 0) map.set(days[i].date, events.join(", "));
  }
  return map;
}

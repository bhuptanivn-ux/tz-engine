// Builds the merged WTF/DTF events table (PRIME TREND + BAR THEORY,
// bare event names only, no letters) for one stock from its daily and
// weekly OHLC CSVs. Permanent, repo-saved version of the ad-hoc script
// used to answer "share the events" requests -- lives here instead of
// a scratchpad precisely so it is not rebuilt (and re-broken) from
// scratch every time. Any future fix to this file is a real commit,
// same as a fix to lib/primeTrend.ts or lib/tarTbar.ts.
//
// Usage: npx tsx scripts/eventsTable.ts <dailyCsv> <weeklyCsv> [outTsv]
// CSV columns expected: Date,Open,High,Low,Close[,Volume] -- Date in
// ISO (YYYY-MM-DD) format, header row required.

import type { HiddenEventLogEntry } from "../lib/tzEngineWtf";
import fs from "fs";
import path from "path";
import { computeTarTbar } from "../lib/tarTbar";
import {
  runWtfTrace,
  computePrimeTrend,
  computePrimeTrendCheckpoints,
  computeStage1Checkpoints,
  barEntryActiveIntervals,
  type OhlcRow,
} from "../lib/primeTrend";
import type { Day } from "../lib/tzEngineWtf";

function loadCsv(csvPath: string): OhlcRow[] {
  const text = fs.readFileSync(csvPath, "utf8").trim();
  const lines = text.split("\n");
  const rows: OhlcRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const [date, o, h, l, c] = lines[i].split(",");
    if (!date) continue;
    rows.push({ date, o: parseFloat(o), h: parseFloat(h), l: parseFloat(l), c: parseFloat(c) });
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return rows;
}

function isNoise(base: string): boolean {
  return base.endsWith("HH") || base.endsWith("LL");
}

function letterOf(ev: string): string {
  const paren = ev.indexOf("(");
  if (paren < 0) return "";
  const inside = ev.slice(paren + 1, ev.indexOf(")", paren));
  return inside.split(".")[0];
}

function baseLabel(ev: string): string {
  const paren = ev.indexOf("(");
  return paren >= 0 ? ev.slice(0, paren) : ev;
}

// Per the user's own rule: letters/naming never matter, only the real
// event itself. Strip every letter/theory annotation down to the bare
// event name (and fold "DTF X" down to plain "X" -- same underlying
// event, just PRIME TREND's own exitType naming vs. the checkpoint
// ladder's).
// User's naming rule: there is no separate "REAR RE-ENTER" event. A
// re-activation above the REAR reference high after REAR SL is shown as
// REAR again (REAR RE-ENTER 2 -> REAR 2, REAR RE-ENTER SL -> REAR SL).
// The engine keeps its own internal tier names; only the shown name changes.
function bareLabel(ev: string): string {
  return ev.split("(")[0].trim().replace(/\bDTF /g, "").replace(/\bREAR RE-ENTER\b/g, "REAR");
}

function dedupeBare(arr: string[]): string[] {
  return Array.from(new Set(arr.map(bareLabel)));
}

export function buildEventsTable(dailyCsv: string, weeklyCsv: string, withLetters = false): string[] {
  const dtfRows = loadCsv(dailyCsv);
  const wtfRows = loadCsv(weeklyCsv);
  const wtfDays: Day[] = wtfRows.map((r) => ({ date: r.date, o: r.o, h: r.h, l: r.l, c: r.c }));
  const dtfDays: Day[] = dtfRows.map((r) => ({ date: r.date, o: r.o, h: r.h, l: r.l, c: r.c }));

  console.error(`daily rows: ${dtfRows.length} (${dtfRows[0].date} .. ${dtfRows[dtfRows.length - 1].date})`);
  console.error(`weekly rows: ${wtfRows.length} (${wtfRows[0].date} .. ${wtfRows[wtfRows.length - 1].date})`);

  const wtfEvents = new Map<string, string[]>();
  function addWtf(date: string, label: string) {
    const arr = wtfEvents.get(date);
    if (arr) arr.push(label);
    else wtfEvents.set(date, [label]);
  }
  const dtfEvents = new Map<string, string[]>();
  function addDtf(date: string, label: string) {
    const arr = dtfEvents.get(date);
    if (arr) arr.push(label);
    else dtfEvents.set(date, [label]);
  }

  // --- WTF ledger: race-aware trace (the same one computePrimeTrend
  // itself uses by default), so the WTF-level race mechanism is
  // reflected. ---
  const wtfHiddenLog: HiddenEventLogEntry[] = [];
  const wtfTrace = runWtfTrace(wtfDays, undefined, wtfHiddenLog, dtfDays);
  for (const entry of wtfTrace) {
    for (const ev of entry.events) {
      const paren = ev.indexOf("(");
      const base = paren >= 0 ? ev.slice(0, paren) : ev;
      if (isNoise(base)) continue;
      addWtf(entry.day.date, ev);
    }
  }
  // Per the user's own finding (2026-12-11): a BAR 2 must never show
  // without the BAR -- and the RED1 -> RED2 -- it grew from. A dormant
  // branch keeps its RED1/RED2/BAR backend-only and only its BAR 2
  // milestone reaches the trace (which also wakes it), so the same chain's
  // own earlier steps are brought back here from the engine's own log;
  // every display rule below (PRIME TREND, terminations, ...) still
  // applies to them. Confirmed real-data (INDIGO, letter B): RED1
  // 21/10/2024, RED2 28/10/2024, BAR(B.1) 18/11/2024 before BAR 2(B.1)
  // 25/11/2024.
  {
    const shown = (date: string, ev: string) => (wtfEvents.get(date) ?? []).includes(ev);
    for (const [date, evs] of Array.from(wtfEvents.entries())) {
      for (const ev of evs) {
        const m = /^BAR 2\(([A-Z]+)\.(\d+)\)$/.exec(ev);
        if (!m) continue;
        const letter = m[1];
        const label = `${letter}.${m[2]}`;
        const bar = wtfHiddenLog.filter((h) => h.event === "BAR" && h.label === label && h.date < date).pop();
        if (bar === undefined || shown(bar.date, `BAR(${label})`)) continue;
        addWtf(bar.date, `BAR(${label})`);
        const red2 = wtfHiddenLog.filter((h) => h.event === "RED2" && h.letter === letter && h.date <= bar.date).pop();
        if (red2 === undefined) continue;
        if (!shown(red2.date, `RED2(${letter})`)) addWtf(red2.date, `RED2(${letter})`);
        const red1 = wtfHiddenLog.filter((h) => h.event === "RED1" && h.letter === letter && h.date < red2.date).pop();
        if (red1 !== undefined && !shown(red1.date, `RED1(${letter})`)) addWtf(red1.date, `RED1(${letter})`);
      }
    }
  }

  // --- BAR THEORY / misclassified-letter machinery: computeTarTbar's
  // own fields require these suppressions/substitutions to build a
  // correct WTF ledger -- see the field comments in tarTbar.ts. ---
  const ctt = computeTarTbar(wtfRows, dtfRows);

  // Per letter, every "TZ GREEN(letter)" spawn date, sorted -- lets a
  // displayed event (which only ever carries a bare letter, never the
  // spawn date) be attributed to the specific spawn instance that owns
  // it, the same way ctt.wtfJuniorTerminations itself is keyed (letter
  // is recycled across decades, so bare letter alone is not identity --
  // see this whole file's own "letters never required" convention).
  const bornDatesByLetter = new Map<string, string[]>();
  for (const entry of wtfTrace) {
    for (const ev of entry.events) {
      const m = /^TZ GREEN\(([A-Za-z0-9]+)\)$/.exec(ev);
      if (!m) continue;
      const arr = bornDatesByLetter.get(m[1]) ?? [];
      arr.push(entry.day.date);
      bornDatesByLetter.set(m[1], arr);
    }
  }
  function ownerBornDate(letter: string, date: string): string | null {
    const dates = bornDatesByLetter.get(letter);
    if (!dates) return null;
    let owner: string | null = null;
    for (const d of dates) {
      if (d <= date) owner = d;
      else break;
    }
    return owner;
  }

  // Per the user's own rule: "RED 1 in WTF will not be recorded in the
  // front end, unless PRIME TREND stays active ... Prime trend IS not
  // active whenever BAR ENTRY is not active" -- RED1/INVALID RED1 (the
  // BAR-THEORY branch-level tracker's own first step) only ever
  // displays while that letter's own BAR ENTRY (Stage 2) is currently
  // active; same bornDate-exclusion as runWtfTrace's own `activeAt`
  // (letters recycle, so an interval under this letter from before its
  // own bornDate belongs to an earlier, unrelated branch).
  const barEntryIntervals = barEntryActiveIntervals(wtfRows, dtfRows);
  function primeTrendActive(letter: string, date: string, bornDate: string): boolean {
    const ivs = (barEntryIntervals.get(letter) ?? []).filter((iv) => iv.sinceDate >= bornDate);
    return ivs.some((iv) => date >= iv.sinceDate && (iv.untilDate === null || date < iv.untilDate));
  }

  for (const [date, evs] of Array.from(wtfEvents.entries())) {
    // Per the user's own rules: "RED1-RED2 is used once PRIME TREND is
    // active for BAR THEORY", and one RED per escalation -- a RED shows
    // only when it is the RED that opens the door to a new junior. Before
    // PRIME TREND (BAR ENTRY) activates, a RED1 is therefore hidden: a
    // RED1 candle has the same shape as the engine's own RED candle, so
    // whenever it would open the door the engine's RED already fires (and
    // shows) that same week; otherwise the door is already open (an
    // earlier RED, a DTF SL or a PRIME TREND pause) and no second RED is
    // shown. Confirmed real-data (ICICIBANK.NS): RED1(D) 12/11/2012 after
    // RED(D) 08/10/2012; RED1(E) 27/11/2017 after E's DTF TZ BUY SL
    // 20/11/2017 -- both hidden.
    const relabeled = evs.filter((ev) => {
      if (!ev.startsWith("RED1(")) return true;
      const letter = letterOf(ev);
      if (!letter) return true;
      const bornDate = ownerBornDate(letter, date);
      return bornDate === null || primeTrendActive(letter, date, bornDate);
    });
    const kept = relabeled.filter((ev) => {
      const letter = letterOf(ev);
      if (!letter) return true;
      const misclassified = ctt.misclassifiedLetters.some(
        (m) => m.letter === letter && date >= m.sinceDate && (m.untilDate === null || date < m.untilDate)
      );
      if (misclassified) return false;
      const bornDate = ownerBornDate(letter, date);
      if (bornDate !== null) {
        const terminated = ctt.wtfJuniorTerminations.some(
          (t) => t.letter === letter && t.bornDate === bornDate && date >= t.terminatedAt
        );
        if (terminated) return false;
        // Per the user's own rule: "Without Active PRIME TREND, WTF
        // RED1-RED2-BAR1-BAR2 should not occur ... After TZ BUY DTF,
        // it will either look for TZ BUY SL or RED in DTF FOLLOWED BY
        // BAR -> BAR ENTRY" -- the WHOLE branch-level BAR-THEORY family
        // (not just RED1, which the earlier fix already relabels)
        // stays backend-only until that letter's own PRIME TREND (BAR
        // ENTRY) has genuinely activated; the real race toward BAR
        // ENTRY runs on the DTF side instead.
        const barTheoryFamily =
          ev.startsWith("INVALID RED1(") ||
          ev.startsWith("RED2(") ||
          ev.startsWith("BAR(") ||
          ev.startsWith("BAR 2(") ||
          ev.startsWith("BAR SL(") ||
          // The same BAR's later SLs go with it (INDIGO, B.1: BAR 29/05 and
          // BAR 2 05/06/2017 hidden before PRIME TREND, so BAR 2 SL
          // 25/09/2017 is hidden too).
          ev.startsWith("BAR 2 SL(") ||
          ev.startsWith("BAR SL2(") ||
          ev.startsWith("INVALID BAR SL(");
        if (barTheoryFamily && !primeTrendActive(letter, date, bornDate)) {
          return false;
        }
      }
      // letterLineageConcludedWindows' own contract: drop this letter's
      // own RED1/RED2/BAR-family text for this stretch, but NEVER REAR
      // -- REAR is the real, legitimate reengagement event this whole
      // mechanism exists to let back through. Confirmed real-data
      // (ICICIBANK.NS, letter C): REAR(C) 2010-04-05 / REAR SL(C)
      // 2010-04-12 must not be dropped here.
      // The letter's own base-tier SLs (TZ BUY 2 SL, TZ BUY SL, TZ GREEN
      // SL) are kept too -- per the user's own rule (2026-12-07) they are
      // the major events that terminate the halted cycle. Confirmed
      // real-data (WOCKPHARMA): TZ BUY 2 SL(A) 06/10/2008.
      if (!ev.startsWith("REAR") && !/^(TZ BUY 2 SL|TZ BUY SL|TZ GREEN SL)\(/.test(ev)) {
        const concluded = ctt.letterLineageConcludedWindows.some(
          (c) => c.letter === letter && date >= c.sinceDate && (c.untilDate === null || date < c.untilDate)
        );
        if (concluded) return false;
      }
      if (ev.startsWith("REAR")) {
        const invalidRear = ctt.invalidRearWindows.some(
          (iv) => iv.letter === letter && date >= iv.sinceDate && (iv.untilDate === null || date < iv.untilDate)
        );
        if (invalidRear) return false;
      }
      return true;
    });
    if (kept.length === 0) wtfEvents.delete(date);
    else wtfEvents.set(date, kept);
  }

  // Only fill a date with a RECONSTRUCTED (backend-shadow) event when
  // nothing real already happened that date for the same step -- these
  // fields exist to fill genuine gaps (no live branch covers that
  // letter any more), not to re-announce something a real, live branch
  // (any letter) already shows for that date.
  function alreadyRealFor(date: string, label: string): boolean {
    const existing = wtfEvents.get(date);
    if (!existing) return false;
    return existing.some((ev) => baseLabel(ev) === label);
  }
  for (const { date, label } of ctt.hiddenPassthroughEvents) {
    if (alreadyRealFor(date, baseLabel(label))) continue;
    addWtf(date, label);
  }
  // Per the user's own finding: this simulation is an independent,
  // from-scratch rerun with no memory of the concluded letter it's meant
  // to stand in for, so its own internal branches can land on an EXTERNAL
  // letter that is, coincidentally, ALSO a real, currently-live letter
  // with its own real event already displayed that same date (confirmed
  // real-data, ICICIBANK.NS: a "RED1" from this simulation gets mapped to
  // external letter F on 2017-11-27, the SAME date F's own real TZ GREEN
  // SL already displays -- that collision is fabrication, not a gap to
  // fill). Only skip on that specific collision (this external letter
  // already has ITS OWN real event that date) -- NOT on "some other
  // letter already used this bare label", which would also block the
  // mechanism's genuine, still-needed use (letter G has been
  // misclassified, hence silent, since 2022-05-30; this simulation is
  // currently the only display for G's own live, ongoing cycle, under a
  // DIFFERENT external letter that has nothing else real that date).
  function letterAlreadyRealFor(date: string, letter: string): boolean {
    const existing = wtfEvents.get(date);
    if (!existing) return false;
    return existing.some((ev) => letterOf(ev) === letter);
  }
  // Per the user's own instruction (2026-12-07): "Please show the events
  // as per the Backend code and not some random guess" -- the stand-in
  // simulation of a concluded letter's stretch (ctt.letterLineageConcluded
  // SimEvents, a from-scratch rerun tagged under some other letter) is no
  // longer shown. Confirmed real-data (WOCKPHARMA): it invented a whole
  // "D" cycle from 12/08/2013 onward that the engine never produced.
  void letterAlreadyRealFor;

  // --- DTF ledger ---

  // PRIME TREND (BAR/BAR ENTRY ladder, WTF-anchored, Stage 2)
  const ptResults = computePrimeTrend(wtfRows, dtfRows);
  // Per the user's own rule (a senior's DTF TZ BUY / BAR ENTRY outranks a
  // junior, and terminates it): while a letter's own PRIME TREND BAR
  // ENTRY is open, that letter's RED1 / INVALID RED1 / RED2 / BAR / BAR 2
  // / BAR SL rows are shown even if the WTF engine had put it to sleep
  // behind a junior's earlier TZ GREEN. Confirmed real-data (SUNPHARMA,
  // letter B): junior D's TZ GREEN 26/09/2022 left B dormant; B's BAR
  // ENTRY 12/07/2023 - 23/04/2024 hid RED1 21/08/2023 ... RED2 15/04/2024,
  // leaving SAR 23/04/2024 with no visible RED1 -> RED2.
  {
    const famEvents = new Set(["RED1", "INVALID RED1", "RED2", "BAR", "BAR 2", "BAR SL", "BAR SL2", "BAR 2 SL"]);
    const openAt = (letter: string, date: string) =>
      ptResults.some(
        (r) => r.side === "BAR ENTRY" && r.letter === letter && r.entryDate <= date && (r.exitType === "still open" || date <= r.exitDate)
      );
    for (const h of wtfHiddenLog) {
      if (!famEvents.has(h.event)) continue;
      const ev = `${h.event}(${h.label ?? h.letter})`;
      if ((wtfEvents.get(h.date) ?? []).includes(ev)) continue;
      if (!openAt(h.letter, h.date)) continue;
      addWtf(h.date, ev);
    }
  }
  // A shown BAR SL must not show without the BAR it ends (same idea as
  // the BAR 2 backfill above). Confirmed real-data (SUNPHARMA, B.1): BAR
  // 10/06/2024 backend-only, BAR SL 18/06/2024 shown.
  for (const [date, evs] of Array.from(wtfEvents.entries())) {
    for (const ev of evs) {
      const m = /^BAR SL\(([A-Z]+\.\d+)\)$/.exec(ev);
      if (!m) continue;
      const bar = wtfHiddenLog.filter((h) => h.event === "BAR" && h.label === m[1] && h.date < date).pop();
      if (bar === undefined || (wtfEvents.get(bar.date) ?? []).includes(`BAR(${m[1]})`)) continue;
      const prevSl = wtfHiddenLog.filter((h) => h.event === "BAR SL" && h.label === m[1] && h.date < date).pop();
      if (prevSl !== undefined && prevSl.date > bar.date) continue;
      addWtf(bar.date, `BAR(${m[1]})`);
    }
  }
  for (const r of ptResults) {
    // Skip "INVALID SAR ENTRY" rows here -- the RED2-anchored checkpoint
    // ladder below (computePrimeTrendCheckpoints) already covers this
    // entire sub-cycle (INVALID SAR/INVALID SAR ENTRY/its SL/its
    // REACTIVATED/SAR 2) with more precise, consistent names; this
    // row's own generic entry/exit naming just duplicates it.
    if (r.side === "INVALID SAR ENTRY") continue;
    addDtf(r.entryDate, `${r.side} (PRIME TREND, ${r.letter})`);
    if (r.exitType !== "still open") addDtf(r.exitDate, `${r.exitType} (PRIME TREND, ${r.letter})`);
  }

  // BAR-SL2-anchored SAR family (SAR/.../SAR 2, terminal at SAR 2) --
  // the backend's own single ladder (ctt.barSl2SarCheckpoints), shown only
  // for a BAR SL2 whose own WTF row is itself displayed above (a BAR SL2
  // suppressed from the WTF ledger, e.g. inside a concluded-lineage
  // window, is noise and so is its ladder).
  const shownBarSl2Labels = new Set<string>();
  for (const evs of wtfEvents.values()) {
    for (const ev of evs) {
      const m = /^BAR SL2\(([^)]+)\)$/.exec(ev);
      if (m) shownBarSl2Labels.add(m[1]);
    }
  }
  // Per the user's own rule: when RED2 and BAR SL2 confirm for the same
  // letter on the same day, that SAR/SAR 2 belongs to BAR SL2 -- so a
  // RED2-ladder row identical to a BAR-SL2-ladder row (same letter, date,
  // event) is the same event and is shown once, as BAR SL 2.
  const barSl2RowKeys = new Set<string>();
  for (const c of ctt.barSl2SarCheckpoints) {
    if (!shownBarSl2Labels.has(c.barSl2Label) || isNoise(c.label)) continue;
    addDtf(c.date, `${c.label} (BAR SL 2, ${c.letter})`);
    barSl2RowKeys.add(`${c.letter}|${c.date}|${c.label}`);
  }

  // RED2-anchored SAR family (SAR/INVALID SAR/.../SAR 2)
  const ptCheckpoints = computePrimeTrendCheckpoints(wtfRows, dtfRows);
  for (const { letter, checkpoints } of ptCheckpoints) {
    for (const cp of checkpoints) {
      if (isNoise(cp.label)) continue;
      if (barSl2RowKeys.has(`${letter}|${cp.date}|${cp.label}`)) continue;
      addDtf(cp.date, `${cp.label} (RED2, ${letter})`);
    }
  }

  // Stage 1 (DTF TZ BUY / TZ BUY SL)
  const stage1Checkpoints = computeStage1Checkpoints(wtfRows, dtfRows);
  for (const { letter, checkpoints } of stage1Checkpoints) {
    for (const cp of checkpoints) {
      addDtf(cp.date, `${cp.label} (STAGE 1, ${letter})`);
    }
  }

  // Cross-mechanism precedence: INVALID SAR ENTRY wins over BAR THEORY
  // (TAR/TAR ENTRY/BAR/BAR ENTRY) -- per the user's own rule, already
  // quoted verbatim in tarTbar.ts's own invalidSarEntryActiveWindows
  // comment but never wired to display until now: "once INVALID SAR
  // ENTRY IS CONFIRMED THEN TAR ENTRY CANNOT OCCUR FOR THE BAR that has
  // occurred after the RED 2 for which SAR-INVALID SAR-INVALID SAR
  // ENTRY IS ACTIVE... it is important to record. But at the backend."
  // Confirmed real-data (ICICIBANK.NS, letter C): INVALID SAR
  // 2006-07-25, INVALID SAR ENTRY opens 2006-07-31 (same day TAR
  // forms) -- TAR goes backend, INVALID SAR ENTRY stays front end.
  // Scoped to the SPECIFIC RED2 that governs each BAR-theory window
  // (the latest RED2(letter) dated before that window's own formation),
  // never by letter alone -- a letter can have several sequential RED2
  // cycles, and one cycle's own active INVALID SAR ENTRY must only mute
  // the ONE BAR-theory window that formed after THAT RED2.
  // Keyed by window, not by label alone: a wtfLabel (e.g. "C.3") is
  // recycled across decades, and a later window under the same label
  // must not overwrite an earlier one's governing RED2. Confirmed
  // real-data (ICICIBANK.NS): a 2022 "C.3" window overwrote the 2006
  // C.3 window's RED2, which wrongly lifted 2006's INVALID SAR ENTRY
  // suppression of TAR/TAR ENTRY. A row belongs to the latest window
  // with its label formed on or before the row's date.
  function governingRed2For(wtfLabel: string, date: string): string | null | undefined {
    let found: { formationDate: string; red2Date: string | null } | undefined;
    for (const w of ctt.windowGoverningRed2) {
      if (w.wtfLabel !== wtfLabel || w.formationDate > date) continue;
      if (found === undefined || w.formationDate >= found.formationDate) found = w;
    }
    return found?.red2Date;
  }
  // Per the user's own rule (2026-11-29): whichever ENTRY comes first --
  // BAR THEORY's TAR ENTRY or the SAR ladder's INVALID SAR ENTRY -- stays
  // in front; the other is recorded at the backend while the first is
  // open. Same day: INVALID SAR in front, TAR at the backend. Confirmed
  // real-data (ICICIBANK.NS, letter F): TAR ENTRY(F.2) 04/01/2022 comes
  // before INVALID SAR 05/01 / INVALID SAR ENTRY 10/01/2022, so TAR ENTRY
  // and its SL (14/02/2022) show and that INVALID SAR episode is backend.
  const tarEntryIntervals: { wtfLabel: string; letter: string; entry: string; exit: string | null }[] = [];
  // Per the user's own answer (2026-12-05): BAR THEORY's nested BAR ENTRY
  // counts too ("First entry wins, for BAR ENTRY too? YES"). Confirmed
  // real-data (ICICIBANK.NS, window F.10): BAR ENTRY 17/03/2025 comes
  // before INVALID SAR 18/03 / INVALID SAR ENTRY 20/03/2025, so BAR ENTRY
  // and its exit (28/08/2025) show and that INVALID SAR episode is backend.
  for (const r of ctt.results) {
    if ((r.side === "TAR ENTRY" || r.side === "BAR ENTRY") && !r.displaySuppressed)
      tarEntryIntervals.push({ wtfLabel: r.wtfLabel, letter: r.wtfLabel.split(".")[0], entry: r.entryDate, exit: r.exitDate });
  }
  for (const l of ctt.live) {
    if ((l.side === "TAR ENTRY" || l.side === "BAR ENTRY") && !l.displaySuppressed)
      tarEntryIntervals.push({ wtfLabel: l.wtfLabel, letter: l.wtfLabel.split(".")[0], entry: l.since, exit: null });
  }
  // Only the INVALID SAR ENTRY of the TAR window's own governing RED2
  // counts (same scoping as barTheorySuppressedByInvalidSar below) -- an
  // older RED2 group's INVALID SAR ENTRY was already exited by a later SAR.
  // A newer SAR of the same letter (any other RED2 / BAR SL2 ladder) ends
  // an older ladder for good -- per the user's own rule (2026-12-03): "If
  // RED 2 - SAR or BAR SL 2 - SAR occurs than later INVALID SAR ENTRY SL
  // should not occur" -- so the INVALID SAR side of that older ladder also
  // lasts only up to and including that SAR day.
  const sarDatesByLetter = new Map<string, { date: string; anchor: string }[]>();
  for (const c of ctt.hiddenRed2SarCheckpoints) {
    if (c.label !== "SAR") continue;
    const list = sarDatesByLetter.get(c.letter) ?? [];
    list.push({ date: c.date, anchor: c.red2Date });
    sarDatesByLetter.set(c.letter, list);
  }
  for (const c of ctt.barSl2SarCheckpoints) {
    if (c.label !== "SAR") continue;
    const list = sarDatesByLetter.get(c.letter) ?? [];
    list.push({ date: c.date, anchor: c.barSl2Date });
    sarDatesByLetter.set(c.letter, list);
  }
  function newerSarAfter(letter: string, anchor: string, after: string): string | null {
    let best: string | null = null;
    for (const s of sarDatesByLetter.get(letter) ?? []) {
      if (s.anchor <= anchor || s.date <= after) continue;
      if (best === null || s.date < best) best = s.date;
    }
    return best;
  }
  // Per the user's own rule (2026-12-08): "Any open INVALID SAR ENTRY
  // should push BAR THEORY to backend" -- every INVALID SAR ENTRY of the
  // letter counts (any RED 2 or BAR SL 2 ladder), not only the one of the
  // BAR's own governing RED 2. Confirmed real-data (WOCKPHARMA, letter A):
  // INVALID SAR ENTRY 24/01/2012 (RED2 08/11/2011) is still open when
  // BAR(A.3) 04/06/2012 forms under RED2 14/05/2012 -- its BAR THEORY is
  // backend. An entry with no SL of its own ends at a newer SAR.
  const allInvalidSarEntryWindows: { letter: string; red2Date: string; sinceDate: string; untilDate: string | null }[] = [
    ...ctt.invalidSarEntryActiveWindows,
    ...ctt.invalidSarEntryActiveWindowsBarSl2.map((w) => ({ letter: w.letter, red2Date: w.barSl2Date, sinceDate: w.sinceDate, untilDate: w.untilDate })),
  ];
  function invalidSarEntryOpenAt(wtfLabel: string, date: string): boolean {
    const letter = wtfLabel.split(".")[0];
    return allInvalidSarEntryWindows.some((w) => {
      if (w.letter !== letter || w.sinceDate > date) return false;
      const end = w.untilDate ?? newerSarAfter(w.letter, w.red2Date, w.sinceDate);
      return end === null || date < end;
    });
  }
  function ladderLetterOf(ev: string): string {
    const open = ev.lastIndexOf("(");
    const close = ev.lastIndexOf(")");
    if (open < 0 || close < open) return "";
    return ev.slice(open + 1, close).split(",").pop()!.trim().replace(/^hidden\s+/, "").split(".")[0];
  }
  // TAR ENTRY intervals that came FIRST: no INVALID SAR ENTRY (same
  // governing RED2) already open at their entry -- an INVALID SAR ENTRY on
  // the SAME day counts as open, so the INVALID SAR side wins that tie.
  // A bare INVALID SAR (not yet an entry) does not compete.
  const tarFirstIntervals = tarEntryIntervals.filter((i) => !invalidSarEntryOpenAt(i.wtfLabel, i.entry));
  // How long the INVALID SAR side keeps BAR THEORY in the backend, once
  // its INVALID SAR ENTRY came first: through the INVALID SAR ENTRY SL day
  // itself, and on while the INVALID SAR it came from is still alive --
  // up to and including that INVALID SAR's own SL. Per the user's own
  // rule (first entry in front, the other at the backend). Confirmed
  // real-data (ICICIBANK.NS, window F.11): INVALID SAR ENTRY 16/10/2025
  // first; TAR ENTRY SL(F.11) 20/10/2025 and RED1/TAR SL(F.11) 21/10/2025
  // stay at the backend (INVALID SAR ENTRY SL 20/10, INVALID SAR SL 21/10).
  function invalidSarSideUntil(w: { letter: string; red2Date: string; sinceDate: string; untilDate: string | null }): string | null {
    if (w.untilDate === null) return newerSarAfter(w.letter, w.red2Date, w.sinceDate);
    let sl: string | null = null;
    for (const c of ctt.hiddenRed2SarCheckpoints) {
      if (c.letter !== w.letter || c.red2Date !== w.red2Date || c.label !== "INVALID SAR SL" || c.date < w.untilDate) continue;
      if (sl === null || c.date < sl) sl = c.date;
    }
    // A BAR-SL2-anchored ladder's own INVALID SAR SL (ICICIBANK, BAR
    // SL2(F.9) 06/01/2025: INVALID SAR ENTRY SL 07/02, INVALID SAR SL
    // 24/02/2025).
    for (const c of ctt.barSl2SarCheckpoints) {
      if (c.letter !== w.letter || c.barSl2Date !== w.red2Date || c.label !== "INVALID SAR SL" || c.date < w.untilDate) continue;
      if (sl === null || c.date < sl) sl = c.date;
    }
    // Stop at the next INVALID SAR ENTRY (a new window of its own), if
    // that comes before the INVALID SAR SL.
    const nextEntry = allInvalidSarEntryWindows
      .filter((x) => x.letter === w.letter && x.red2Date === w.red2Date && x.sinceDate > (w.untilDate as string))
      .map((x) => x.sinceDate)
      .sort()[0];
    // No SL of its own: the INVALID SAR lived on until a newer SAR ended
    // this ladder (or the next INVALID SAR ENTRY, whichever is first).
    if (sl === null) sl = newerSarAfter(w.letter, w.red2Date, w.untilDate as string);
    if (sl === null) return nextEntry !== undefined && nextEntry < (w.untilDate as string) ? nextEntry : w.untilDate;
    return nextEntry !== undefined && nextEntry < sl ? nextEntry : sl;
  }
  // Per the user's own rule (2026-12-14): a NEW BAR THEORY entry or
  // formation is in the backend only while an INVALID SAR ENTRY is
  // actually open (its SL day included) -- an INVALID SAR still alive
  // after its INVALID SAR ENTRY SL does not hold a fresh one back.
  // Confirmed real-data (BHARTIARTL, window B.1): INVALID SAR ENTRY SL
  // 20/05/2021, INVALID SAR alive; BAR 31/05, BAR ENTRY 08/06 (SL 17/06)
  // and BAR ENTRY 07/07/2021 are in front, and the later INVALID SAR
  // ENTRY 03/08/2021 is at the backend.
  // Per the user's own rule (2026-12-05): "Once NEW RED 1 - RED 2 has
  // confirmed without any SAR and earlier INVALID SAR has been deactivated
  // and there is no active entry than TAR and BAR theory can occur after
  // the new WTF BAR." A WTF BAR whose governing RED2 has no SAR yet at its
  // formation, while an older ladder's INVALID SAR is still alive, gets
  // its whole BAR THEORY at the backend. Confirmed real-data (BHARTIARTL,
  // window A.4): RED2 14/01/2008 never fires a SAR; INVALID SAR 22/08/2007
  // (RED2 06/08/2007) is alive until the SAR of 01/07/2008; BAR(A.4)
  // 24/03/2008's TAR / TAR ENTRY / BAR ENTRY rows are backend.
  function windowHeldByOlderInvalidSar(wtfLabel: string, date: string): boolean {
    let win: { formationDate: string; red2Date: string | null } | undefined;
    for (const w of ctt.windowGoverningRed2) {
      if (w.wtfLabel !== wtfLabel || w.formationDate > date) continue;
      if (win === undefined || w.formationDate >= win.formationDate) win = w;
    }
    if (win === undefined || win.red2Date === null) return false;
    const letter = wtfLabel.split(".")[0];
    const f = win.formationDate;
    const g = win.red2Date;
    const sarBefore = ctt.hiddenRed2SarCheckpoints.some((c) => c.letter === letter && c.red2Date === g && c.label === "SAR" && c.date <= f);
    if (sarBefore) return false;
    return allInvalidSarEntryWindows.some((w) => {
      if (w.letter !== letter || w.red2Date >= g || w.sinceDate > f) return false;
      const until = invalidSarSideUntil(w);
      return until === null || f <= until;
    });
  }
  // Per the user's own rule: a fresh WTF BAR gets BAR THEORY only while
  // no PRIME TREND entry of its letter is open -- and Prime Trend's BAR
  // ENTRY reactivated after its SAR (the post-SAR watch) counts, open
  // until its own SL or the next SAR. Confirmed real-data (BHARTIARTL,
  // letter B): BAR ENTRY reactivated 20/10/2020, open until SAR
  // 25/03/2021 -- BAR(B.1) 09/11/2020's BAR THEORY is backend.
  function watchEntryIntervals(): { letter: string; entry: string; exit: string | null }[] {
    const out: { letter: string; entry: string; exit: string | null }[] = [];
    const tzBuySl = new Map<string, string[]>();
    for (const { letter, checkpoints } of stage1Checkpoints)
      tzBuySl.set(letter, checkpoints.filter((c) => c.label === "TZ BUY SL").map((c) => c.date));
    for (const { letter, checkpoints } of ptCheckpoints) {
      for (const c of checkpoints) {
        if (c.label !== "BAR ENTRY") continue;
        let exit: string | null = null;
        for (const e of checkpoints) {
          if (e.date <= c.date || !(e.label === "BAR ENTRY SL" || e.label === "BAR SL" || e.label === "SAR")) continue;
          if (exit === null || e.date < exit) exit = e.date;
        }
        for (const d of tzBuySl.get(letter) ?? []) if (d > c.date && (exit === null || d < exit)) exit = d;
        out.push({ letter, entry: c.date, exit });
      }
    }
    return out;
  }
  const watchIntervals = watchEntryIntervals();
  function windowFormedInWatchEntry(wtfLabel: string, date: string): boolean {
    let f: string | undefined;
    for (const w of ctt.windowGoverningRed2) {
      if (w.wtfLabel !== wtfLabel || w.formationDate > date) continue;
      if (f === undefined || w.formationDate > f) f = w.formationDate;
    }
    if (f === undefined) return false;
    const letter = wtfLabel.split(".")[0];
    const fd = f;
    return watchIntervals.some((i) => i.letter === letter && i.entry <= fd && (i.exit === null || fd <= i.exit));
  }
  function barTheoryHeldByOpenInvalidSarEntry(wtfLabel: string, date: string): boolean {
    if (windowFormedInWatchEntry(wtfLabel, date)) return true;
    if (windowHeldByOlderInvalidSar(wtfLabel, date)) return true;
    const letter = wtfLabel.split(".")[0];
    return allInvalidSarEntryWindows.some((w) => {
      if (w.letter !== letter || date < w.sinceDate) return false;
      const end = w.untilDate ?? newerSarAfter(w.letter, w.red2Date, w.sinceDate);
      if (end !== null && date > end) return false;
      return !tarFirstIntervals.some((i) => i.wtfLabel === wtfLabel && i.entry < w.sinceDate && (i.exit === null || i.exit >= w.sinceDate));
    });
  }
  function barTheorySuppressedByInvalidSar(wtfLabel: string, date: string): boolean {
    const letter = wtfLabel.split(".")[0];
    return allInvalidSarEntryWindows.some(
      (w) =>
        w.letter === letter &&
        date >= w.sinceDate &&
        (invalidSarSideUntil(w) === null || date <= (invalidSarSideUntil(w) as string)) &&
        // ...unless this window's own TAR ENTRY was already open first.
        !tarFirstIntervals.some((i) => i.wtfLabel === wtfLabel && i.entry < w.sinceDate && (i.exit === null || i.exit >= w.sinceDate))
    );
  }

  // BAR THEORY's own TAR/TAR ENTRY ladder + nested BAR1->BAR2 route
  for (const r of ctt.results) {
    if (r.displaySuppressed) continue;
    // An entry's exit goes wherever its entry went (front or backend).
    if (barTheoryHeldByOpenInvalidSarEntry(r.wtfLabel, r.entryDate)) continue;
    addDtf(r.entryDate, `${r.side} (BAR THEORY, ${r.wtfLabel})`);
    if (r.exitType !== "still open") addDtf(r.exitDate, `${r.exitType} (BAR THEORY, ${r.wtfLabel})`);
  }
  // A TAR ENTRY still open (no SL / SAR exit yet) is a real, live
  // position -- per the user's own rule it shows on its entry date, the
  // same as a closed one. Confirmed real-data (ICICIBANK.NS, window F.5):
  // TAR ENTRY reactivates 12/04/2023 and stays open.
  for (const l of ctt.live) {
    if (l.side !== "TAR ENTRY" || l.displaySuppressed) continue;
    if (barTheoryHeldByOpenInvalidSarEntry(l.wtfLabel, l.since)) continue;
    addDtf(l.since, `TAR ENTRY (BAR THEORY, ${l.wtfLabel})`);
  }
  // A formation (TAR / BAR) is held at the backend only while an INVALID
  // SAR ENTRY is open; everything that follows it (its SL, BAR THEORY's
  // RED1 / RED2) goes wherever that formation went.
  const isFormation = (label: string) => label === "TAR" || label === "BAR" || label === "TAR ENTRY" || label === "BAR ENTRY";
  function barTheoryCpHeld(cp: { wtfLabel: string; date: string; label: string }): boolean {
    if (barTheoryHeldByOpenInvalidSarEntry(cp.wtfLabel, cp.date)) return true;
    if (isFormation(cp.label)) return false;
    const want = cp.label === "BAR SL" ? "BAR" : "TAR";
    let owner: { date: string } | undefined;
    for (const f of ctt.barTheoryCheckpoints) {
      if (f.wtfLabel !== cp.wtfLabel || f.label !== want || f.date > cp.date) continue;
      if (owner === undefined || f.date >= owner.date) owner = f;
    }
    if (owner === undefined) return barTheorySuppressedByInvalidSar(cp.wtfLabel, cp.date);
    // An INVALID SAR ENTRY opened between the formation and this row: the
    // INVALID SAR side keeps the rest of that chain at the backend, up to
    // its INVALID SAR SL. Confirmed real-data (WOCKPHARMA, window B.2): TAR
    // 18/03/2025, INVALID SAR ENTRY 19/03 - SL 04/04; TAR SL 07/04/2025
    // (the INVALID SAR SL day) stays at the backend.
    const letter = cp.wtfLabel.split(".")[0];
    const o = owner.date;
    if (allInvalidSarEntryWindows.some((w) => w.letter === letter && w.sinceDate > o && w.sinceDate <= cp.date))
      return barTheorySuppressedByInvalidSar(cp.wtfLabel, cp.date);
    return barTheoryHeldByOpenInvalidSarEntry(cp.wtfLabel, owner.date);
  }
  for (const cp of ctt.barTheoryCheckpoints) {
    // displaySuppressed governs the TAR-vs-BAR-ENTRY route rivalry for
    // ctt.results, not whether the bare formation itself is a real
    // event -- the bare "TAR" formation shows even when the TAR-ENTRY
    // route goes on to be the one with its own entry/exit row (e.g.
    // 2006-07-31 TAR -> 2006-08-08 TAR ENTRY, ICICIBANK letter C).
    if (barTheoryCpHeld(cp)) continue;
    // Per the user's own rule ("first entry wins, for BAR ENTRY too"): an
    // entry row shows only when its own trade is a front one -- a BAR ENTRY
    // made while this window's earlier TAR ENTRY is still open is backend.
    // Confirmed real-data (BHARTIARTL, window B.3): TAR ENTRY 18/08/2022
    // open until 04/11/2024; BAR ENTRY 06/09/2022 and 03/03/2023 backend.
    if (
      (cp.label === "BAR ENTRY" || cp.label === "TAR ENTRY") &&
      !ctt.results.some((r) => r.side === cp.label && r.wtfLabel === cp.wtfLabel && r.entryDate === cp.date && !r.displaySuppressed) &&
      !ctt.live.some((l) => l.side === cp.label && l.wtfLabel === cp.wtfLabel && l.since === cp.date && !l.displaySuppressed)
    )
      continue;
    // Per the user's own rule (2026-12-05): a TAR that re-forms after a
    // bare TAR SL while this window's BAR ENTRY (the side holding front
    // status) is open is recorded at the backend, with its own TAR SL.
    // Confirmed real-data (ICICIBANK.NS): TAR(F.10) 18/03/2025 after BAR
    // ENTRY(F.10) 17/03/2025; TAR(F.12) 06/01/2026 and its TAR SL
    // 21/01/2026 after BAR ENTRY(F.12) 05/01/2026.
    // Same day as the BAR ENTRY counts too (BAR ENTRY wins a same-day tie),
    // and the re-formed TAR's own TAR SL goes with it. Confirmed real-data
    // (WOCKPHARMA, window A.4): BAR ENTRY and TAR both 18/01/2007, BAR
    // ENTRY SL and TAR SL both 25/01/2007 -- TAR / TAR SL are backend.
    if (
      (cp.label === "TAR" || cp.label === "TAR SL") &&
      ctt.results.some(
        (r) =>
          r.side === "BAR ENTRY" &&
          !r.displaySuppressed &&
          r.wtfLabel === cp.wtfLabel &&
          r.entryDate <= cp.date &&
          (r.exitType === "still open" || cp.date <= r.exitDate)
      )
    )
      continue;
    addDtf(cp.date, `${cp.label} (BAR THEORY, ${cp.wtfLabel})`);
  }
  for (const cp of ctt.hiddenRed2SarCheckpoints) {
    if (isNoise(cp.label)) continue;
    if (barSl2RowKeys.has(`${cp.letter}|${cp.date}|${cp.label}`)) continue;
    addDtf(cp.date, `${cp.label} (RED2 ${cp.red2Date}, hidden ${cp.letter})`);
  }

  // The INVALID SAR side goes to the backend while a TAR ENTRY that came
  // first is still open (see tarFirstIntervals above) -- and, per the
  // user's own rule (2026-12-12): "BAR ENTRY is superior to INVALID SAR",
  // while a PRIME TREND BAR ENTRY of the same letter is open, from its own
  // entry day. Confirmed real-data (ICICIBANK.NS, letter D): BAR ENTRY(D)
  // 02/01/2013 - 06/02/2013 keeps the old RED2(D) ladder's INVALID SAR
  // 02/01 and its INVALID SAR ENTRY / SL rows of January 2013 at the backend.
  const ptEntryIntervals = ptResults
    .filter((r) => r.side === "BAR ENTRY")
    .map((r) => ({ letter: r.letter, entry: r.entryDate, exit: r.exitType === "still open" ? null : r.exitDate }));
  // Per the user's own rule (2026-12-14): Prime Trend's BAR ENTRY
  // reactivated after its SAR exit (the post-SAR watch) is a PRIME TREND
  // BAR ENTRY too -- open until its own SL or the next SAR of the letter.
  // Confirmed real-data (BHARTIARTL, letter B): BAR ENTRY 20/10/2020 is
  // open until SAR 25/03/2021, so INVALID SAR 07/01/2021 and its INVALID
  // SAR ENTRY / SL rows of January-March 2021 are at the backend.
  ptEntryIntervals.push(...watchIntervals);
  for (const [date, evs] of Array.from(dtfEvents.entries())) {
    const kept = evs.filter((ev) => {
      if (!ev.startsWith("INVALID SAR")) return true;
      const letter = ladderLetterOf(ev);
      if (ptEntryIntervals.some((i) => i.letter === letter && i.entry <= date && (i.exit === null || date <= i.exit))) return false;
      return !tarFirstIntervals.some((i) => i.letter === letter && i.entry <= date && (i.exit === null || date <= i.exit));
    });
    if (kept.length === 0) dtfEvents.delete(date);
    else dtfEvents.set(date, kept);
  }

  // Per the user's own rule (2026-12-15): a TAR that forms on the same day
  // as a front INVALID SAR of its letter is at the backend, and so is the
  // rest of that TAR's chain (its TAR SL, BAR THEORY's RED1 / INVALID
  // RED1 / RED2). Confirmed real-data (BHARTIARTL, window B.6): TAR and
  // INVALID SAR both 19/09/2025 -- TAR and its TAR SL 26/09/2025 backend.
  {
    const heldTarDates = new Set<string>();
    for (const cp of ctt.barTheoryCheckpoints) {
      if (cp.label !== "TAR") continue;
      const letter = cp.wtfLabel.split(".")[0];
      const evs = dtfEvents.get(cp.date) ?? [];
      if (evs.some((ev) => ev.startsWith("INVALID SAR (") && ladderLetterOf(ev) === letter)) heldTarDates.add(`${cp.wtfLabel}|${cp.date}`);
    }
    if (heldTarDates.size > 0) {
      const drop = new Set<string>();
      for (const cp of ctt.barTheoryCheckpoints) {
        let held = false;
        if (cp.label === "TAR") held = heldTarDates.has(`${cp.wtfLabel}|${cp.date}`);
        else if (cp.label === "TAR SL" || cp.label === "RED1" || cp.label === "RED2" || cp.label === "INVALID RED1") {
          let owner: string | undefined;
          for (const f of ctt.barTheoryCheckpoints) {
            if (f.wtfLabel !== cp.wtfLabel || f.label !== "TAR" || f.date > cp.date) continue;
            if (owner === undefined || f.date > owner) owner = f.date;
          }
          held = owner !== undefined && heldTarDates.has(`${cp.wtfLabel}|${owner}`);
        }
        if (held) drop.add(`${cp.date}|${cp.label} (BAR THEORY, ${cp.wtfLabel})`);
      }
      for (const [date, evs] of Array.from(dtfEvents.entries())) {
        const kept = evs.filter((ev) => !drop.has(`${date}|${ev}`));
        if (kept.length === 0) dtfEvents.delete(date);
        else dtfEvents.set(date, kept);
      }
    }
  }

  // --- merge + print ---
  const allDates = new Set<string>([...wtfEvents.keys(), ...dtfEvents.keys()]);
  const sortedDates = Array.from(allDates).sort();

  const out: string[] = [];
  out.push("DATE\tWTF EVENT\tDTF EVENT");
  const fmt = withLetters ? withLettersBare : dedupeBare;
  for (const date of sortedDates) {
    const w = fmt(wtfEvents.get(date) ?? []).join(", ");
    const d = fmt(dtfEvents.get(date) ?? []).join(", ");
    out.push(`${date}\t${w}\t${d}`);
  }
  console.error(`total rows with events: ${sortedDates.length}`);
  return out;
}

// Same rows and same bare event names as dedupeBare -- only appends the
// cycle letter(s) each event already carried internally. Never adds,
// drops or merges anything dedupeBare wouldn't.
function withLettersBare(arr: string[]): string[] {
  const letters = new Map<string, Set<string>>();
  const anchors = new Map<string, Set<string>>();
  for (const ev of arr) {
    const bare = bareLabel(ev);
    if (!letters.has(bare)) {
      letters.set(bare, new Set());
      anchors.set(bare, new Set());
    }
    const open = ev.lastIndexOf("(");
    const close = ev.lastIndexOf(")");
    if (open < 0 || close < open) continue;
    const inside = ev.slice(open + 1, close);
    if (/\bBAR SL 2\b/.test(inside)) anchors.get(bare)!.add("BAR SL 2");
    else if (/\bRED2\b/.test(inside)) anchors.get(bare)!.add("RED 2");
    const letter = inside.split(",").pop()!.trim().replace(/^hidden\s+/, "");
    if (letter) letters.get(bare)!.add(letter);
  }
  return Array.from(letters.entries()).map(([bare, ls]) => {
    const l = Array.from(ls).join("/");
    const a = Array.from(anchors.get(bare)!).join(" + ");
    if (a) return `${bare} (${a}${l ? `, ${l}` : ""})`;
    return l ? `${bare}(${l})` : bare;
  });
}

function main() {
  const args = process.argv.slice(2);
  const withLetters = args.includes("--letters");
  const [dailyCsv, weeklyCsv, outTsv] = args.filter((a) => a !== "--letters");
  if (!dailyCsv || !weeklyCsv) {
    console.error("Usage: npx tsx scripts/eventsTable.ts <dailyCsv> <weeklyCsv> [outTsv] [--letters]");
    process.exit(1);
  }
  const out = buildEventsTable(dailyCsv, weeklyCsv, withLetters);
  if (outTsv) {
    fs.writeFileSync(outTsv, out.join("\n"));
    console.error(`written to ${path.resolve(outTsv)}`);
  } else {
    console.log(out.join("\n"));
  }
}

if (require.main === module) main();

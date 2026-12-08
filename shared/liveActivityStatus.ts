import { GTFS_STOP_ID_TO_PLATFORM } from "../src/data/generated/stationPlatforms.generated.js";
import { STATION_ORDER } from "../src/data/generated/stations.generated.js";
import type {
  AlarmRegistration,
  LiveActivityRegistration,
} from "../src/lib/liveActivityPushTypes.js";
import { findRun, findVehicleRun, type RunKey } from "../src/lib/runMatch.js";
import {
  delayMinutesFromSeconds,
  effectiveDelayMinutes,
} from "../src/lib/tripDelay.js";

/**
 * Pure derivation of a registered trip's LIVE departure/arrival/delay from the
 * normalized GTFS-RT trip-updates JSON (the shape `/api/gtfsrt/tripupdates`
 * returns). Server-side analog of the client's `useTripRealtimeStatusMap`, but
 * scoped to a single registration so the push Durable Object can correct one
 * activity's countdown while the phone is locked. No DOM/React deps; unit-tested.
 *
 * Matching: 511 shifts `departure.time` forward for delays and always reports
 * `departureDelay: 0`, so the scheduled time isn't recoverable from the feed.
 * We instead match the stop_time_update that resolves (by `stop_id` + the
 * registration's direction) to the boarding station and whose live departure is
 * closest to the registration's scheduled departure instant within a window —
 * robust given SMART headways far exceed realistic delays.
 */

/** Minimal normalized shapes we consume from the tripupdates endpoint. */
export interface FeedStopTimeUpdate {
  stopId?: string;
  arrivalTime?: number; // unix seconds
  departureTime?: number; // unix seconds
  scheduleRelationship?: string;
}
export interface FeedTripUpdate {
  /** GTFS `trip_id` — the first match key against a registration's `tripId`. */
  tripId?: string;
  scheduleRelationship?: string;
  /** Trip's scheduled origin departure, "HH:MM:SS" — the cancellation
   *  fallback's match key (cancelled runs often lose their stop updates). */
  startTime?: string;
  /** Service day, "YYYYMMDD" — keeps a trip id from matching another day's run. */
  startDate?: string;
  directionId?: number;
  stopTimeUpdates: FeedStopTimeUpdate[];
}

/** Minimal normalized vehicle-positions shapes (what the worker's
 *  `getVehiclePositions` returns / `/api/gtfsrt/vehiclepositions` serves). */
export interface FeedVehicle {
  trip?: {
    tripId?: string; // GTFS trip_id; "" when the vehicle report omits it
    startTime: string; // "HH:MM:SS" scheduled origin departure
    startDate: string; // "YYYYMMDD"
    directionId: number; // 0 = southbound, 1 = northbound
  };
  stopId?: string;
  currentStatus?: string; // STOPPED_AT | IN_TRANSIT_TO | INCOMING_AT
  timestamp?: number; // unix seconds of the vehicle report
}
export interface FeedVehiclePositions {
  timestamp: number; // feed header, unix seconds
  vehicles: FeedVehicle[];
}

// Freshness gates — mirror the client's useVehiclePositionForTrip so the
// server veto lapses at the same point the client's does.
const VEHICLE_FEED_STALE_SECONDS = 90;
const VEHICLE_STALE_SECONDS = 60;

const STATION_INDEX: Record<string, number> = Object.fromEntries(
  STATION_ORDER.map((s, i) => [s, i]),
);

function runKeyForReg(reg: LiveActivityRegistration): RunKey {
  return {
    tripId: reg.tripId,
    originStartTime: reg.originStartTime,
    serviceDay: reg.serviceDate.replace(/-/g, ""),
    directionId: reg.direction === "southbound" ? 0 : 1,
  };
}

/**
 * Whether the registration's own train is demonstrably still short of the
 * rider's destination per the vehicle-positions feed — the server analog of
 * the client's `isVehicleShortOfDestination` veto. A heavily delayed run can
 * drop out of the TRIP-UPDATES feed entirely (no arrival prediction left), at
 * which point `computeLiveTripStatus`'s terminal fallback would end the Live
 * Activity at the scheduled arrival mid-ride; the positions feed is then the
 * only evidence the train is still running.
 *
 * False when unmatched, stale, at/past the destination, or the data is
 * missing — the time-based rules then resume, so the veto cannot pin an
 * activity alive forever.
 */
export function vehicleShortOfDestinationForReg(
  vp: FeedVehiclePositions | null,
  reg: LiveActivityRegistration,
  nowMs: number,
): boolean {
  if (!vp || (!reg.originStartTime && !reg.tripId)) return false;
  const nowSec = Math.floor(nowMs / 1000);
  if (vp.timestamp > 0 && nowSec - vp.timestamp > VEHICLE_FEED_STALE_SECONDS) {
    return false;
  }
  const toIdx = STATION_INDEX[reg.toStation];
  if (toIdx == null) return false;

  const v = findVehicleRun(vp.vehicles, runKeyForReg(reg));
  if (!v?.stopId) return false;
  if (v.timestamp != null && nowSec - v.timestamp > VEHICLE_STALE_SECONDS) {
    return false;
  }
  const platform = GTFS_STOP_ID_TO_PLATFORM[v.stopId];
  if (!platform) return false;
  const stationIdx = STATION_INDEX[platform.station];
  if (stationIdx == null) return false;
  if (stationIdx === toIdx) return v.currentStatus !== "STOPPED_AT";
  // Southbound travels toward higher station indexes, northbound lower.
  return reg.direction === "southbound" ? stationIdx < toIdx : stationIdx > toIdx;
}

export interface LiveTripStatus {
  /** Live boarding departure instant (epoch ms) — scheduled shifted by delay. */
  departureEpochMs: number;
  /** Live arrival instant at the destination (epoch ms). */
  arrivalEpochMs: number;
  /** Whole minutes late at boarding; 0 when on time/early. */
  delayMinutes: number;
  /** The run is cancelled, or it skips the rider's boarding or destination stop. */
  isCanceled: boolean;
  /** With `isCanceled`: the run itself still operates; only the stop is skipped. */
  isStopSkipped: boolean;
  isEnded: boolean;
}

/** Max distance between a feed departure and the scheduled instant for it to be
 *  considered the same run. Half a typical headway buffer; comfortably larger
 *  than any realistic delay. */
const MATCH_WINDOW_MS = 2 * 60 * 60 * 1000;

/** Whole-minute lateness of `liveMs` past `scheduledMs`, or 0 when on-time —
 *  computed by the SAME `delayMinutesFromSeconds` the client uses, so the pushed
 *  "Delayed" pill can never disagree with the in-app status (a <1 min feed slip
 *  reads on-time on both surfaces). */
function delayMinutesBetween(liveMs: number, scheduledMs: number): number {
  const delaySeconds = Math.max(0, liveMs - scheduledMs) / 1000;
  return delayMinutesFromSeconds(delaySeconds) ?? 0;
}

/** Positive lateness in ms of `liveMs` past `scheduledMs`, floored to 0 unless
 *  it counts as a delay (see `delayMinutesBetween`) so a sub-minute slip never
 *  shifts the countdown target off the scheduled instant. */
function effectiveDelayMs(liveMs: number, scheduledMs: number): number {
  const rawMs = Math.max(0, liveMs - scheduledMs);
  return delayMinutesBetween(liveMs, scheduledMs) > 0 ? rawMs : 0;
}

/** How far past the best-known arrival a run must be before a missing feed match
 *  is treated as finished. Product choice: clear at the displayed arrival
 *  immediately. Late trains should keep a live destination arrival in the feed;
 *  when they do, the pushed arrival target moves before this fallback applies. */
export const ARRIVED_DROP_GRACE_MS = 0;

function resolveStation(
  stopId: string | undefined,
  station: string,
  direction: string,
): boolean {
  if (!stopId) return false;
  const platform = GTFS_STOP_ID_TO_PLATFORM[stopId];
  return platform?.station === station && platform?.direction === direction;
}

/**
 * Compute the live status for `reg` from the feed `updates`, or null when the
 * trip can't be located (no live data — the DO leaves the countdown as-is).
 *
 * Match priority:
 *  1. **GTFS trip id** — an exact `trip_id` match on the registration's service
 *     day. The registration's id comes from the static schedule, which can name
 *     a different trip than the one 511 runs that day (de-duplicated rows, feed
 *     republishes), so a miss falls through to the origin time.
 *  2. **Origin start time** — the trip-level `startTime` (== `reg.originStartTime`)
 *     identifies the run and survives stop-pruning, so it is preferred over the
 *     boarding stop. A station-based match alone can lock onto a DIFFERENT run
 *     that shares the boarding station within the window — SMART headways put
 *     the next train well inside the 2h window, which would yield a wildly wrong
 *     delay. From the identified run (by id or origin time) we take the live
 *     boarding departure if that stop is still present (pre-/at-departure), else
 *     the destination's live arrival (en route, after 511 prunes the boarding
 *     stop) — the latter is what keeps the locked-screen countdown correctable
 *     once the train has left.
 *  3. **Boarding stop** — only when the registration carries no origin time:
 *     match the live departure at `fromStation` closest to scheduled, in window.
 *
 * When none locates the run, it has either not appeared yet or — once its
 * scheduled arrival is past — finished and been pruned from the feed. In the
 * latter case a terminal `ended` status is synthesized from the registration so
 * the DO can dismiss the activity instead of leaving the countdown frozen at
 * 0:00 (see `ARRIVED_DROP_GRACE_MS`); otherwise null (leave the native countdown
 * ticking).
 */
export function computeLiveTripStatus(args: {
  reg: LiveActivityRegistration;
  updates: FeedTripUpdate[];
  now: number;
  /** Fresh vehicle-position evidence the train hasn't reached the destination
   *  (see {@link vehicleShortOfDestinationForReg}). Vetoes the unlocatable
   *  terminal fallback so a delayed run whose prediction dropped out of the
   *  trip-updates feed isn't ended mid-ride at its scheduled arrival. */
  vehicleShortOfDestination?: boolean;
}): LiveTripStatus | null {
  const { reg, updates, now, vehicleShortOfDestination = false } = args;
  const matched = matchLiveTripStatus(reg, updates, now);
  if (matched) return matched;
  // Unlocatable AND past the scheduled arrival → the run completed and 511
  // dropped it (a still-running late train would keep a live destination arrival
  // and be matched above). End it so the activity doesn't stick at 0:00 —
  // UNLESS the positions feed shows the train demonstrably still en route.
  if (
    !vehicleShortOfDestination &&
    now >= reg.arrivalEpochMs + ARRIVED_DROP_GRACE_MS
  ) {
    return {
      departureEpochMs: reg.departureEpochMs,
      arrivalEpochMs: reg.arrivalEpochMs,
      delayMinutes: 0,
      isCanceled: false,
      isStopSkipped: false,
      isEnded: true,
    };
  }
  return null;
}

/** Locate `reg`'s run in the feed and derive its live status, or null when it
 *  can't be found. The feed-matching core of `computeLiveTripStatus`, split out
 *  so the public entry can layer the finished-run terminal case on top. */
function matchLiveTripStatus(
  reg: LiveActivityRegistration,
  updates: FeedTripUpdate[],
  now: number,
): LiveTripStatus | null {
  const match = findRun(updates, runKeyForReg(reg), (u) => u);
  if (match) return statusFromTrip(reg, match, now);
  if (reg.originStartTime) return null;

  // No origin time on the registration: match by the boarding stop's live
  // departure, closest to scheduled within a window.
  let best: { update: FeedTripUpdate; from: FeedStopTimeUpdate; distance: number } | null =
    null;
  for (const update of updates) {
    const from = update.stopTimeUpdates.find(
      (s) =>
        s.departureTime != null &&
        resolveStation(s.stopId, reg.fromStation, reg.direction),
    );
    if (!from || from.departureTime == null) continue;
    const distance = Math.abs(from.departureTime * 1000 - reg.departureEpochMs);
    if (distance > MATCH_WINDOW_MS) continue;
    if (!best || distance < best.distance) best = { update, from, distance };
  }
  return best ? statusFromBoarding(reg, best.update, best.from, now) : null;
}

/**
 * Derive status from the run already identified by its trip id or origin start time:
 *  - boarding stop still present → its live departure gives the precise delay
 *    (the pre-/at-departure case);
 *  - boarding pruned but destination present → the destination's live arrival
 *    gives the corrected arrival + delay (the EN-ROUTE case);
 *  - neither present → only a cancellation is worth a push; a plain scheduled
 *    run with no usable stop yields null (leave the native countdown ticking).
 */
function statusFromTrip(
  reg: LiveActivityRegistration,
  update: FeedTripUpdate,
  now: number,
): LiveTripStatus | null {
  const from = update.stopTimeUpdates.find(
    (s) =>
      s.departureTime != null &&
      resolveStation(s.stopId, reg.fromStation, reg.direction),
  );
  if (from?.departureTime != null) return statusFromBoarding(reg, update, from, now);

  const { isCanceled, isStopSkipped } = legCancellation(reg, update);
  const to = findDestination(reg, update);
  if (to?.arrivalTime != null) {
    const liveArrivalMs = to.arrivalTime * 1000;
    // Arrival lateness ≈ boarding lateness; 511 always reports
    // `departureDelay: 0`, so we diff times, not deltas.
    const delayMs = effectiveDelayMs(liveArrivalMs, reg.arrivalEpochMs);
    return {
      departureEpochMs: reg.departureEpochMs + delayMs,
      arrivalEpochMs: liveArrivalMs,
      delayMinutes: delayMinutesBetween(liveArrivalMs, reg.arrivalEpochMs),
      isCanceled,
      isStopSkipped,
      isEnded: now >= liveArrivalMs,
    };
  }

  // No usable stop to derive from: only a cancellation is still worth a push.
  if (!isCanceled) return null;
  return {
    departureEpochMs: reg.departureEpochMs,
    arrivalEpochMs: reg.arrivalEpochMs,
    delayMinutes: 0,
    isCanceled: true,
    isStopSkipped,
    isEnded: now >= reg.arrivalEpochMs,
  };
}

/** Status from a matched boarding stop: live departure gives the delay; the
 *  destination's live arrival is preferred, else scheduled shifted by the
 *  boarding delay (511 leaves arrivalDelay at 0 too). */
function statusFromBoarding(
  reg: LiveActivityRegistration,
  update: FeedTripUpdate,
  from: FeedStopTimeUpdate,
  now: number,
): LiveTripStatus {
  const { isCanceled, isStopSkipped } = legCancellation(reg, update);
  const liveDepartureMs = from.departureTime! * 1000;
  // Only count lateness past the on-time threshold; an early/on-time/sub-minute
  // live time keeps the scheduled target so the widget agrees with the app.
  const delayMs = effectiveDelayMs(liveDepartureMs, reg.departureEpochMs);
  const to = findDestination(reg, update);
  const arrivalEpochMs =
    to?.arrivalTime != null ? to.arrivalTime * 1000 : reg.arrivalEpochMs + delayMs;

  // Departure delay when the trip leaves late, else arrival delay when it
  // leaves on time but the live destination arrival slips — computed by the
  // SAME effectiveDelayMinutes the client uses, so the pushed pill and the
  // in-app "Delayed" badge flip together for en-route delays.
  const departureDelayMinutes = delayMinutesBetween(
    liveDepartureMs,
    reg.departureEpochMs,
  );
  const arrivalDelayMinutes =
    to?.arrivalTime != null
      ? delayMinutesBetween(to.arrivalTime * 1000, reg.arrivalEpochMs)
      : 0;

  return {
    departureEpochMs: reg.departureEpochMs + delayMs,
    arrivalEpochMs,
    delayMinutes:
      effectiveDelayMinutes({
        delayMinutes: departureDelayMinutes || undefined,
        arrivalDelayMinutes: arrivalDelayMinutes || undefined,
      }) ?? 0,
    isCanceled,
    isStopSkipped,
    isEnded: now >= arrivalEpochMs,
  };
}

/** Whether the run is out of use for this rider: cancelled outright, or
 *  SKIPPED at their boarding or destination stop while it otherwise runs. */
function legCancellation(
  reg: LiveActivityRegistration,
  update: FeedTripUpdate,
): { isCanceled: boolean; isStopSkipped: boolean } {
  if (update.scheduleRelationship === "CANCELED") {
    return { isCanceled: true, isStopSkipped: false };
  }
  const isStopSkipped = update.stopTimeUpdates.some(
    (s) =>
      s.scheduleRelationship === "SKIPPED" &&
      (resolveStation(s.stopId, reg.fromStation, reg.direction) ||
        resolveStation(s.stopId, reg.toStation, reg.direction)),
  );
  return { isCanceled: isStopSkipped, isStopSkipped };
}

/** The destination stop_time_update for this registration (resolves to
 *  `toStation` + direction and carries a live arrival), or undefined. */
function findDestination(
  reg: LiveActivityRegistration,
  update: FeedTripUpdate,
): FeedStopTimeUpdate | undefined {
  return update.stopTimeUpdates.find(
    (s) =>
      s.arrivalTime != null &&
      resolveStation(s.stopId, reg.toStation, reg.direction),
  );
}

/** The run's stop_time_update at the rider's boarding stop, while it still
 *  carries a live departure (511 prunes it once the train has left). */
function findBoarding(
  reg: LiveActivityRegistration,
  update: FeedTripUpdate,
): FeedStopTimeUpdate | undefined {
  return update.stopTimeUpdates.find(
    (s) =>
      s.departureTime != null &&
      resolveStation(s.stopId, reg.fromStation, reg.direction),
  );
}

/** The registration's own run, unless it is cancelled or skips the rider's leg. */
function findRunningRun(
  reg: LiveActivityRegistration,
  updates: FeedTripUpdate[],
): FeedTripUpdate | undefined {
  const run = findRun(updates, runKeyForReg(reg), (u) => u);
  return run && !legCancellation(reg, run).isCanceled ? run : undefined;
}

/** A live time as the app reads it: its clock minute once it counts as late
 *  against `scheduledMs`, else the scheduled time itself. */
function clockMinuteIfLate(liveMs: number, scheduledMs: number, isLate: boolean): number {
  return isLate ? Math.floor(liveMs / 60_000) * 60_000 : scheduledMs;
}

/**
 * When the registration's exit train alarm should ring per the feed, or null
 * when the feed has no arrival prediction for the rider's stop (the alarm is
 * left where it is). Must stay the server twin of the app's own rule
 * (`getOffAlarmTiming` over `useTripUpdates`): a late run (two minutes or more
 * at boarding or at the destination) rings off the live arrival's clock minute,
 * any other predicted run off the timetable. A different answer here would have
 * the two move the alarm back and forth while the app is open.
 */
export function liveExitAlarmFireAt(
  reg: LiveActivityRegistration,
  updates: FeedTripUpdate[],
): number | null {
  if (!reg.exitAlarm) return null;
  const run = findRunningRun(reg, updates);
  const to = run && findDestination(reg, run);
  if (!run || to?.arrivalTime == null) return null;
  const from = findBoarding(reg, run);
  const liveArrivalMs = to.arrivalTime * 1000;
  const isLate =
    delayMinutesBetween(liveArrivalMs, reg.arrivalEpochMs) > 0 ||
    (from?.departureTime != null &&
      delayMinutesBetween(from.departureTime * 1000, reg.departureEpochMs) > 0);
  return (
    clockMinuteIfLate(liveArrivalMs, reg.arrivalEpochMs, isLate) -
    reg.exitAlarm.leadMinutes * 60_000
  );
}

/**
 * When the registration's leave alarm should ring per the feed, or null when
 * the feed has no departure prediction for the rider's boarding stop. The
 * server twin of the app's `focusedBoardingInstant`: the live departure's clock
 * minute once it is two minutes late, else the timetable. Never moved for a
 * trip that starts on the ferry, which keeps its own timetable.
 */
export function liveLeaveAlarmFireAt(
  reg: LiveActivityRegistration,
  updates: FeedTripUpdate[],
): number | null {
  if (!reg.leaveAlarm || reg.boardingEpochMs != null) return null;
  const run = findRunningRun(reg, updates);
  const from = run && findBoarding(reg, run);
  if (from?.departureTime == null) return null;
  const liveDepartureMs = from.departureTime * 1000;
  const isLate = delayMinutesBetween(liveDepartureMs, reg.departureEpochMs) > 0;
  return (
    clockMinuteIfLate(liveDepartureMs, reg.departureEpochMs, isLate) -
    reg.leaveAlarm.leadMinutes * 60_000
  );
}

/** The last move the server pushed for one of the phone's alarms. */
export interface AlarmPushed {
  alarmId: string;
  fireAtEpochMs: number;
}

/** iOS throttles background pushes, so an alarm is only moved LATER once it
 *  would ring this much too early. The live time's clock minute flips back
 *  and forth at a minute boundary, and each flip would otherwise cost a push. */
export const ALARM_MOVE_LATER_MIN_MS = 2 * 60_000;
/** Moved EARLIER for any whole minute: an alarm that rings late can ring after
 *  the rider's stop, or after the train has left. */
export const ALARM_MOVE_EARLIER_MIN_MS = 60_000;
/** The soonest a moved alarm is set to ring, leaving the push time to land. */
export const ALARM_MOVE_BUFFER_MS = 30_000;

/** Where the server believes the phone's alarm is set: its last push to this
 *  alarm, else what the app registered. Null when none is registered. */
export function alarmBelievedFireAt(
  alarm: AlarmRegistration | undefined,
  pushed: AlarmPushed | null,
): number | null {
  if (!alarm) return null;
  return pushed?.alarmId === alarm.alarmId ? pushed.fireAtEpochMs : alarm.fireAtEpochMs;
}

/**
 * The fire time to push to one of the phone's alarms this tick, or null to
 * leave it. Pure. `liveFireAt` is where the feed puts it (null: no prediction).
 * Nothing is pushed once the alarm has rung, or when the app re-armed the alarm
 * away from the time last pushed and the feed still says the same — the app saw
 * that push and chose otherwise, so repeating it would loop.
 */
export function planAlarmMove(args: {
  alarm: AlarmRegistration | undefined;
  liveFireAt: number | null;
  pushed: AlarmPushed | null;
  now: number;
}): number | null {
  const { alarm, liveFireAt, pushed, now } = args;
  const believed = alarmBelievedFireAt(alarm, pushed);
  if (!alarm || believed == null || liveFireAt == null || believed <= now) return null;
  const target = Math.max(liveFireAt, now + ALARM_MOVE_BUFFER_MS);
  if (
    pushed != null &&
    pushed.alarmId !== alarm.alarmId &&
    pushed.fireAtEpochMs === target
  ) {
    return null;
  }
  const later = target - believed;
  return later >= ALARM_MOVE_LATER_MIN_MS || later <= -ALARM_MOVE_EARLIER_MIN_MS
    ? target
    : null;
}

export type PushAction = "none" | "update" | "end";

/**
 * Decide whether the DO should push for this activity, given the freshly
 * computed live status and what we last sent. Pure. We push an `end` once the
 * trip has arrived, an `update` when the delay, the departure→arrival phase, or
 * the cancellation changed, and otherwise nothing — the native countdown ticks
 * on its own, so unchanged state needs no push (and APNs throttles updates).
 */
export function decidePushAction(args: {
  status: LiveTripStatus;
  lastSent: {
    delayMinutes: number;
    phase: "pre-departure" | "en-route";
    isEnded: boolean;
    /** Older records (pre-cancellation tracking) may lack this; treated as
     *  "not cancelled" so a cancellation still triggers exactly one update. */
    isCanceled?: boolean;
    isStopSkipped?: boolean;
  } | null;
  now: number;
}): { action: PushAction; phase: "pre-departure" | "en-route" } {
  const phase: "pre-departure" | "en-route" =
    args.now < args.status.departureEpochMs ? "pre-departure" : "en-route";
  if (args.status.isEnded) {
    // Only end once.
    return { action: args.lastSent?.isEnded ? "none" : "end", phase };
  }
  if (
    args.lastSent != null &&
    args.lastSent.delayMinutes === args.status.delayMinutes &&
    args.lastSent.phase === phase &&
    (args.lastSent.isCanceled ?? false) === args.status.isCanceled &&
    (args.lastSent.isStopSkipped ?? false) === args.status.isStopSkipped
  ) {
    return { action: "none", phase };
  }
  return { action: "update", phase };
}

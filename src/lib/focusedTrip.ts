import type { Station } from "@/types/smartSchedule";
import { Capacitor } from "@capacitor/core";
import {
  ferryScheduleOn,
  getFilteredTrips,
  naturalScheduleType,
  smartScheduleOn,
  type ProcessedTrip,
} from "@/lib/scheduleUtils";
import type { TripRealtimeStatus } from "@/types/gtfsRt";
import { armWebTimer } from "@/lib/notificationScheduler";
import { reminderIdFor } from "@/lib/notificationId";
import { isSouthbound } from "@/lib/stationUtils";
import { FERRY_CONSTANTS } from "@/lib/fareConstants";
import { legPlaces, type Place } from "@/lib/places";
import { isLegSkipped } from "@/lib/legSkip";
import { parseTimeToMinutes, toLocalDateKey } from "@/lib/timeUtils";
import { FOCUS_ARRIVAL_EVICT_GRACE_MIN } from "@/lib/tripConstants";

export interface FocusedTripReminder {
  leadMinutes: number;
  /** Epoch ms the notification fires (snapshot; rescheduled on observed drift). */
  reminderAt: number;
  /** Stable id used to schedule + cancel the notification. */
  notificationId: number;
  title: string;
  body: string;
  /** Out-of-process alarm id when this reminder was scheduled as a true "Leave
   *  Alarm" (iOS AlarmKit, or Android AlarmManager.setAlarmClock) rather than a
   *  local notification. Absent on the notification path (web, alarm
   *  unavailable/denied, or scheduling failure). */
  alarmId?: string;
  /** Epoch ms the reminder actually fired. Set once `reminderAt` passes — the
   *  OS delivered the alert (native) or the web timer ran — instead of dropping
   *  the reminder sub-object, so the card can show a "time to go" indicator
   *  through the fire → departure window. Absent while the reminder is still
   *  armed and ahead of us; the trip record is cleared wholesale after arrival. */
  firedAt?: number;
}

/** The exit train alarm, a minute before the train reaches the rider's stop. */
export interface FocusedTripGetOffAlarm {
  /** Epoch ms the alarm fires (rescheduled when the live arrival drifts). */
  reminderAt: number;
  /** Minutes before arrival it rings; absent on alarms armed before the
   *  rider could choose, which rang one minute early. */
  leadMinutes?: number;
  notificationId: number;
  title: string;
  body: string;
  /** Out-of-process alarm id when scheduled as a true alarm (iOS AlarmKit /
   *  Android), absent on the notification path. */
  alarmId?: string;
}

export interface FocusedTrip {
  source: "user";
  tripNumber: number;
  fromStation: Station;
  toStation: Station;
  /** The rider picked San Francisco for the leg's Larkspur end, so the trip
   *  starts or ends with the ferry there. */
  viaFerry?: true;
  scheduleType: "weekday" | "weekend";
  /** "YYYY-MM-DD" — the run's service day. The only stored temporal anchor;
   *  departure/arrival are derived from static schedule + this date. */
  serviceDate: string;
  reminder: FocusedTripReminder | null;
  /** Set when the trip is taken, until the reminder's automatic arm is decided
   *  either way. Absent on a trip taken before the reminder defaulted on. */
  reminderAutoPending?: true;
  getOffAlarm?: FocusedTripGetOffAlarm;
  /** Caller-chosen id of the running iOS Live Activity (lock screen + Dynamic
   *  Island countdown) for this trip, when one was started. iOS 16.2+ only;
   *  absent on Android, web, older iOS, or when Live Activities are disabled.
   *  Persisted so we can update/end the right activity across JS reloads — the
   *  OS keeps the activity alive independently of the webview. Mirrors how
   *  `reminder.alarmId` tracks an out-of-process alert. */
  liveActivityId?: string;
  /** Epoch ms the activity under `liveActivityId` is SCHEDULED to appear, when
   *  it was armed via ActivityKit's future-start API (iOS 26+) rather than
   *  started immediately. Absent once it's running (or when it never was
   *  scheduled). ActivityKit can't move a pending activity's start date, so this
   *  is what tells us a re-armed reminder needs the pending one ended and a
   *  fresh one scheduled. */
  liveActivityScheduledFor?: number;
  /** Epoch ms `liveActivityId` was committed. ActivityKit's inventory can omit a
   *  just-requested activity for a moment, so only a record missing past a grace
   *  window counts as gone. */
  liveActivityCommittedAt?: number;
  /** Set once a reconcile sees the activity under `liveActivityId` listed as
   *  dismissed (swiped away), so it isn't respawned after the OS purges it. */
  liveActivityDismissed?: true;
}

export const FOCUSED_TRIP_STORAGE_KEY = "smart-train-focused-trip";
export const FOCUSED_TRIP_CHANGED_EVENT = "smart-train-focused-trip-changed";

/** Hold the soonest reminder this far in the future so the alarm schedules
 *  successfully. AlarmKit rejects a fire time that's at/just-past "now", which
 *  silently downgrades the reminder to a weaker local notification. Constrains
 *  the picker slider and clamps the computed fire time on both arm paths. */
export const REMINDER_FIRE_BUFFER_MS = 60_000;

/**
 * Whether the focused run is on this leg of this schedule — the same stations
 * and weekday/weekend type. Timetable surfaces (the home schedule's rows) show
 * a leg's own times, stops and fare, so only the focused leg reads as "My Trip"
 * there; the same train on another leg is a different trip.
 */
export function focusedTripIsLeg(
  focused: FocusedTrip | null,
  fromStation: Station,
  toStation: Station,
  scheduleType: "weekday" | "weekend",
  viaFerry = false,
): focused is FocusedTrip {
  return (
    focused != null &&
    focused.fromStation === fromStation &&
    focused.toStation === toStation &&
    (focused.viaFerry === true) === viaFerry &&
    focused.scheduleType === scheduleType
  );
}

/** The ends the rider picked for a run — San Francisco at a ferry end. */
export function focusedPlaces(focused: FocusedRun): { from: Place; to: Place } {
  return legPlaces(focused.fromStation, focused.toStation, focused.viaFerry === true);
}

/**
 * Stable identity of a focused run — train, service day and leg. Use as a React
 * `key` so per-trip state (refs, latches) resets when the user switches trips.
 */
export function focusedTripKey(focused: FocusedTrip): string {
  return `${focused.tripNumber}-${focused.serviceDate}-${focused.fromStation}-${focused.toStation}${focused.viaFerry ? "-ferry" : ""}`;
}

/** Whether two runs are the same focus (train, service day, leg and schedule —
 *  ignoring a focused trip's reminder and Live Activity fields). Used to detect a
 *  focus change that happened while we awaited a permission prompt, so we don't
 *  clobber it, and to tell a run apart from the one already focused. */
export function sameFocusIdentity(
  a: FocusedRun | null,
  b: FocusedRun | null,
): boolean {
  return (
    a != null &&
    b != null &&
    a.tripNumber === b.tripNumber &&
    a.serviceDate === b.serviceDate &&
    a.fromStation === b.fromStation &&
    a.toStation === b.toStation &&
    (a.viaFerry === true) === (b.viaFerry === true) &&
    a.scheduleType === b.scheduleType
  );
}

/** Whether the focused run's service day is `now`'s local calendar day. */
export function isFocusedTripToday(focused: FocusedTrip, now: Date): boolean {
  return focused.serviceDate === toLocalDateKey(now);
}

/**
 * Whether a train running today — by trip number and direction, as the live
 * map and line diagram see it — is the focused run, whatever leg it's shown
 * on (those surfaces then show the focused leg). Direction and schedule type
 * guard against a trip number reused on the other direction's or day's
 * schedule; the service day, against a same-numbered focus on a later day,
 * since these surfaces only show today's runs.
 */
export function isFocusedTrainToday(
  focused: FocusedTrip | null,
  tripNumber: number,
  isSouthboundLeg: boolean,
  now: Date,
): focused is FocusedTrip {
  return (
    focused != null &&
    focused.tripNumber === tripNumber &&
    isSouthbound(focused.fromStation, focused.toStation) === isSouthboundLeg &&
    focused.scheduleType === smartScheduleOn(now) &&
    isFocusedTripToday(focused, now)
  );
}

const SERVICE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isAlertRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const a = value as Record<string, unknown>;
  return (
    typeof a.reminderAt === "number" &&
    typeof a.notificationId === "number" &&
    typeof a.title === "string" &&
    typeof a.body === "string" &&
    (a.alarmId === undefined || typeof a.alarmId === "string")
  );
}

function isFocusedTrip(value: unknown): value is FocusedTrip {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  const reminder = r.reminder as Record<string, unknown> | null;
  const reminderOk =
    reminder === null ||
    (isAlertRecord(reminder) &&
      typeof reminder.leadMinutes === "number" &&
      (reminder.firedAt === undefined || typeof reminder.firedAt === "number"));
  const getOffAlarmOk =
    r.getOffAlarm === undefined ||
    (isAlertRecord(r.getOffAlarm) &&
      (r.getOffAlarm.leadMinutes === undefined ||
        typeof r.getOffAlarm.leadMinutes === "number"));
  const liveActivityIdOk =
    r.liveActivityId === undefined || typeof r.liveActivityId === "string";
  const isOptionalFiniteNumber = (v: unknown) =>
    v === undefined || (typeof v === "number" && Number.isFinite(v));
  const liveActivityScheduledForOk = isOptionalFiniteNumber(r.liveActivityScheduledFor);
  const liveActivityCommittedAtOk = isOptionalFiniteNumber(r.liveActivityCommittedAt);
  const liveActivityDismissedOk =
    r.liveActivityDismissed === undefined || r.liveActivityDismissed === true;
  return (
    r.source === "user" &&
    typeof r.tripNumber === "number" &&
    typeof r.fromStation === "string" &&
    typeof r.toStation === "string" &&
    (r.viaFerry === undefined || r.viaFerry === true) &&
    (r.scheduleType === "weekday" || r.scheduleType === "weekend") &&
    typeof r.serviceDate === "string" &&
    SERVICE_DATE_RE.test(r.serviceDate as string) &&
    reminderOk &&
    (r.reminderAutoPending === undefined || r.reminderAutoPending === true) &&
    getOffAlarmOk &&
    liveActivityIdOk &&
    liveActivityScheduledForOk &&
    liveActivityCommittedAtOk &&
    liveActivityDismissedOk
  );
}

function hhmmToMinutes(hhmm: string): number {
  // Tolerate a malformed HH:MM (→ 0) the way the old inline parse did.
  const minutes = parseTimeToMinutes(hhmm);
  return Number.isFinite(minutes) ? minutes : 0;
}

/**
 * Absolute (local) instant of `minutesOfDay` on a "YYYY-MM-DD" service date,
 * with an optional whole-day offset for overnight rollovers. Single source of
 * truth for turning a stored serviceDate + a schedule clock-time into an epoch.
 */
function serviceDateInstant(
  serviceDate: string,
  minutesOfDay: number,
  dayOffset = 0,
): number {
  const [y, mo, d] = serviceDate.split("-").map(Number);
  return new Date(
    y,
    mo - 1,
    d + dayOffset,
    Math.floor(minutesOfDay / 60),
    minutesOfDay % 60,
    0,
    0,
  ).getTime();
}

/**
 * Resolve a focused trip's static arrival to an absolute instant on its
 * service date. Overnight trips (arrival clock-time before departure) roll to
 * the next calendar day.
 */
export function arrivalInstant(focused: FocusedTrip, trip: ProcessedTrip): number {
  const depMin = hhmmToMinutes(trip.departureTime);
  const arrMin = hhmmToMinutes(trip.arrivalTime);
  const dayOffset = arrMin < depMin ? 1 : 0;
  return serviceDateInstant(focused.serviceDate, arrMin, dayOffset);
}

/** The fields that pin down a run and leg — all the schedule lookups below
 *  read, so they also work for a leg that hasn't been focused yet. */
export type FocusedRun = Pick<
  FocusedTrip,
  "tripNumber" | "fromStation" | "toStation" | "viaFerry" | "scheduleType" | "serviceDate"
>;

/**
 * Rebuild the full ProcessedTrip for a focused trip from static schedule data,
 * so My Trip can render regardless of the home screen's current from/to. Null
 * if the trip no longer exists in that schedule.
 */
export function reconstructFocusedTrip(focused: FocusedRun): ProcessedTrip | null {
  if (smartScheduleOn(focused.serviceDate) !== focused.scheduleType) return null;
  const trips = getFilteredTrips(
    focused.fromStation,
    focused.toStation,
    focused.scheduleType,
    focused.viaFerry === true,
    ferryScheduleOn(focused.serviceDate),
  );
  return trips.find((t) => t.trip === focused.tripNumber) ?? null;
}

/**
 * Resolve the focused trip's (or a run about to be focused's) departure (at
 * its fromStation) to an absolute instant on its service date — for when a
 * view's own clock times are anchored to another day, or leave from another
 * station (e.g. the line map's full-corridor view of a run). Null if the trip
 * can't be reconstructed.
 */
export function focusedDepartureInstant(focused: FocusedRun): number | null {
  const trip = reconstructFocusedTrip(focused);
  if (!trip) return null;
  return serviceDateInstant(focused.serviceDate, hhmmToMinutes(trip.departureTime));
}

/**
 * When the rider sets off on a focused trip (or a run about to be focused): the
 * SF ferry's departure when the trip starts with one — fixed, since the ferry
 * won't wait for a late train — else the train's departure, moved to
 * `liveDepartureTime` when the feed has one. The instant leave reminders and the
 * departure countdown anchor to. Null if the trip can't be reconstructed.
 */
export function focusedBoardingInstant(
  focused: FocusedRun,
  liveDepartureTime?: string | null,
): number | null {
  const trip = reconstructFocusedTrip(focused);
  return trip && boardingInstant(focused, trip, liveDepartureTime);
}

/** {@link focusedBoardingInstant} for a run already reconstructed as `trip`. */
export function boardingInstant(
  focused: FocusedRun,
  trip: ProcessedTrip,
  liveDepartureTime?: string | null,
): number {
  if (trip.inboundFerry) {
    return serviceDateInstant(focused.serviceDate, hhmmToMinutes(trip.inboundFerry.depart));
  }
  const scheduled = serviceDateInstant(focused.serviceDate, hhmmToMinutes(trip.departureTime));
  return liveDepartureTime ? anchorLiveTime(scheduled, liveDepartureTime) : scheduled;
}

/**
 * Whether `run`'s San Francisco end survives a correction to `from → to`: it
 * rides the ferry and its Larkspur end stays where it was — leaving from
 * another station for SF, but not swapping ends.
 */
export function keepsFerry(run: FocusedRun, from: Station, to: Station): boolean {
  if (run.viaFerry !== true) return false;
  return (
    (run.toStation === FERRY_CONSTANTS.FERRY_STATION && to === run.toStation) ||
    (run.fromStation === FERRY_CONSTANTS.FERRY_STATION && from === run.fromStation)
  );
}

/**
 * The run to take on `from → to` in place of `run`, once the rider corrects
 * their stations, with its departure from `from`: the same train when it also
 * serves that leg and hasn't left `from` yet, else the train on that leg — not
 * yet departed — leaving closest to `target`, the time they were aiming for
 * (`run`'s live departure when known, else its scheduled one; ties go to the
 * later train). `liveStatus` (the leg's realtime status per train) makes it
 * skip canceled trains and ones skipping `from` or `to`, and judge "departed"
 * by the live departure, so a late train still counts. Null when none is left on
 * `run`'s service day.
 */
export function replacementRun(
  run: FocusedRun,
  from: Station,
  to: Station,
  now: number,
  {
    target = focusedDepartureInstant(run) ?? now,
    liveStatus = () => null,
  }: {
    target?: number;
    liveStatus?: (trip: ProcessedTrip) => TripRealtimeStatus | null;
  } = {},
): { run: FocusedRun; departureAt: number } | null {
  // Trip numbers aren't guaranteed unique across directions, so only a
  // same-direction leg can carry the same train.
  const sameDirection =
    isSouthbound(from, to) === isSouthbound(run.fromStation, run.toStation);
  const viaFerry = keepsFerry(run, from, to);
  const onLeg = (tripNumber: number, departureAt: number): { run: FocusedRun; departureAt: number } => ({
    run: {
      tripNumber,
      fromStation: from,
      toStation: to,
      ...(viaFerry ? { viaFerry: true as const } : {}),
      scheduleType: run.scheduleType,
      serviceDate: run.serviceDate,
    },
    departureAt,
  });
  let best: { tripNumber: number; gap: number; at: number } | null = null;
  for (const trip of getFilteredTrips(
    from,
    to,
    run.scheduleType,
    viaFerry,
    ferryScheduleOn(run.serviceDate),
  )) {
    const live = liveStatus(trip);
    if (live?.isCanceled || isLegSkipped(live, from, to)) {
      continue;
    }
    const scheduled = serviceDateInstant(run.serviceDate, hhmmToMinutes(trip.departureTime));
    const at = live?.liveDepartureTime
      ? anchorLiveTime(scheduled, live.liveDepartureTime)
      : scheduled;
    if (at <= now) continue;
    if (sameDirection && trip.trip === run.tripNumber) return onLeg(trip.trip, at);
    const gap = Math.abs(at - target);
    if (!best || gap < best.gap || (gap === best.gap && at > best.at)) {
      best = { tripNumber: trip.trip, gap, at };
    }
  }
  return best && onLeg(best.tripNumber, best.at);
}

/**
 * Resolve the focused trip's arrival (at its toStation) to an absolute instant
 * on its service date, rolling overnight trips to the next day. The single
 * source for the Live Activity countdown's arrival target. Sibling of
 * `focusedDepartureInstant`; null if the trip can't be reconstructed.
 */
export function focusedArrivalInstant(focused: FocusedTrip): number | null {
  const trip = reconstructFocusedTrip(focused);
  if (!trip) return null;
  return arrivalInstant(focused, trip);
}

/**
 * Re-anchor a live "HH:MM" clock time onto the calendar day of a static
 * schedule instant, picking the day offset that lands closest to it
 * (overnight-safe within ±12h). Lets the Live Activity sync turn the feed's
 * clock times into absolute instants on the focused trip's own service date,
 * instead of anchoring to "today" the way the schedule views do.
 */
export function anchorLiveTime(staticInstant: number, liveHHMM: string): number {
  const minutes = hhmmToMinutes(liveHHMM);
  const d = new Date(staticInstant);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  let t = d.getTime();
  const HALF_DAY_MS = 12 * 60 * 60 * 1000;
  const FULL_DAY_MS = 24 * 60 * 60 * 1000;
  if (t < staticInstant - HALF_DAY_MS) t += FULL_DAY_MS;
  else if (t > staticInstant + HALF_DAY_MS) t -= FULL_DAY_MS;
  return t;
}

/**
 * The instant at/after which a focused trip should auto-clear: its live-aware
 * arrival plus `graceMs`. Delay-aware so a late train isn't dropped early:
 *   • vehicle position shows the train still short of the destination → null:
 *     the train demonstrably hasn't arrived (a heavily delayed run can lose its
 *     arrival prediction in the trip updates feed entirely — the positions feed
 *     is then the only evidence it's still running), so never clear yet;
 *   • live arrival known → max(scheduled, live) + grace (never before scheduled,
 *     so an early train still lingers the grace window);
 *   • feed loaded but no live arrival (train passed the stop / on time, the feed
 *     dropped the prediction) → scheduled + grace;
 *   • feed not loaded yet (cold boot) → null: we can't tell a delayed run apart
 *     from an arrived one, so defer to loadFocusedTrip's storage backstop rather
 *     than risk clearing early;
 *   • never before the leave reminder + grace: a delayed train that is then
 *     cancelled keeps its reminder past the scheduled arrival, and clearing the
 *     trip would cancel it.
 */
export function focusedTripClearInstant({
  scheduledArrivalAt,
  liveArrivalAt,
  reminderAt = null,
  feedLoaded,
  graceMs,
  vehicleShortOfDestination = false,
}: {
  scheduledArrivalAt: number | null;
  liveArrivalAt: number | null;
  reminderAt?: number | null;
  feedLoaded: boolean;
  graceMs: number;
  /** Fresh vehicle-position evidence that the train hasn't reached the rider's
   *  destination yet (see {@link isVehicleShortOfDestination}). Vetoes the
   *  time-based clear; goes false once the train arrives, passes the stop, or
   *  the position goes stale, letting the normal rules resume. */
  vehicleShortOfDestination?: boolean;
}): number | null {
  if (scheduledArrivalAt == null) return null;
  if (vehicleShortOfDestination) return null;
  const earliest = Math.max(scheduledArrivalAt, reminderAt ?? 0);
  if (liveArrivalAt != null) return Math.max(earliest, liveArrivalAt) + graceMs;
  if (feedLoaded) return earliest + graceMs;
  return null;
}

/** Read the persisted focus and its alert IDs before validating the timetable. */
export function loadStoredFocusedTrip(): FocusedTrip | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isFocusedTrip(parsed)) {
      localStorage.removeItem(FOCUSED_TRIP_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** A focus unresolved by the active timetable stays in storage until a
 *  successful remote refresh can recover it or confirm its cancellation. */
export function loadFocusedTrip(): FocusedTrip | null {
  const parsed = loadStoredFocusedTrip();
  if (!parsed) return null;
  const trip = reconstructFocusedTrip(parsed);
  if (!trip) return null;
  if (
    arrivalInstant(parsed, trip) + FOCUS_ARRIVAL_EVICT_GRACE_MIN * 60_000 <= Date.now()
  ) {
    saveFocusedTrip(null);
    return null;
  }
  // The OS delivers native alerts without a JS callback. A web tab can also
  // miss its timer while closed. Stamp the fired time so the card catches up.
  if (parsed.reminder && parsed.reminder.firedAt == null && parsed.reminder.reminderAt <= Date.now()) {
    const fired: FocusedTrip = {
      ...parsed,
      reminder: { ...parsed.reminder, firedAt: Date.now() },
    };
    saveFocusedTrip(fired);
    return fired;
  }
  return parsed;
}

export function saveFocusedTrip(trip: FocusedTrip | null): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (trip === null) {
      localStorage.removeItem(FOCUSED_TRIP_STORAGE_KEY);
      return;
    }
    localStorage.setItem(FOCUSED_TRIP_STORAGE_KEY, JSON.stringify(trip));
  } catch {
    // localStorage unavailable — no-op
  }
}

function toServiceDate(epochMs: number): string {
  return toLocalDateKey(new Date(epochMs));
}

const LEGACY_REMINDER_KEY = "smart-train-departure-reminders";

/**
 * One-time migration from the old per-trip reminder array to the single
 * focused trip. Promotes the still-future reminder with the latest departure,
 * deriving serviceDate from its departure epoch; deletes the legacy key.
 */
export function migrateLegacyReminders(): FocusedTrip | null {
  if (typeof localStorage === "undefined") return null;
  const raw = localStorage.getItem(LEGACY_REMINDER_KEY);
  if (!raw) return null;
  localStorage.removeItem(LEGACY_REMINDER_KEY);
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;

  const now = Date.now();
  const future = list.filter(
    (r): r is Record<string, unknown> =>
      typeof r === "object" &&
      r !== null &&
      typeof (r as Record<string, unknown>).departureAt === "number" &&
      ((r as Record<string, unknown>).departureAt as number) > now,
  );
  if (future.length === 0) return null;

  future.sort((a, b) => (b.departureAt as number) - (a.departureAt as number));
  const r = future[0];
  const departureAt = r.departureAt as number;
  const tripNumber = r.tripNumber as number;
  const serviceDate = toServiceDate(departureAt);
  const scheduleType = smartScheduleOn(serviceDate) ?? naturalScheduleType(new Date(departureAt));

  // Reuse the legacy reminder's own id as the notification id. The old system
  // scheduled the native notification under `r.id`, so that — not a freshly
  // derived id — is what the OS actually has queued. Keying the migrated record
  // on it keeps cancel/reschedule/Stop able to reach (and suppress) the
  // pre-upgrade notification; deriving a new id would orphan it. Fall back to a
  // derived id only if the legacy record somehow lacks a usable one.
  const legacyId = r.id;
  const notificationId =
    typeof legacyId === "number" && Number.isFinite(legacyId)
      ? legacyId
      : reminderIdFor(tripNumber, serviceDate);

  const focused: FocusedTrip = {
    source: "user",
    tripNumber,
    fromStation: r.fromStation as Station,
    toStation: r.toStation as Station,
    scheduleType,
    serviceDate,
    reminder: {
      leadMinutes: r.leadMinutes as number,
      reminderAt: r.reminderAt as number,
      notificationId,
      title: r.title as string,
      body: r.body as string,
    },
  };
  saveFocusedTrip(focused);
  return focused;
}

let booted = false;

/**
 * One-time boot: migrate legacy reminders, then re-arm the web timer for a
 * surviving reminder (no-op on native — the OS owns scheduled notifications).
 */
export function bootFocusedTrip(): void {
  if (booted) return;
  booted = true;
  const migrated = migrateLegacyReminders();
  // The context's focusedTrip state initializes during render — before this
  // boot effect runs — so a record written by migration here isn't visible (no
  // trip bar, no Stop/cancel control) until something nudges consumers to
  // re-read. Dispatch the change event so the migrated trip surfaces on first
  // load instead of waiting for a reload. Runs on native too (the trip still
  // needs to appear, even though the OS owns the notification).
  if (migrated && typeof window !== "undefined") {
    window.dispatchEvent(new Event(FOCUSED_TRIP_CHANGED_EVENT));
  }
  restoreFocusedTripWebTimers(loadFocusedTrip());
}

/** Re-arm a persisted web reminder on boot or once its trip can be rebuilt. */
export function restoreFocusedTripWebTimers(focused: FocusedTrip | null): void {
  if (Capacitor.isNativePlatform() || !focused) return;
  if (focused.getOffAlarm && focused.getOffAlarm.reminderAt > Date.now()) {
    const { notificationId, title, body, reminderAt } = focused.getOffAlarm;
    armWebTimer({ id: notificationId, title, body, at: reminderAt }, () => {});
  }
  if (!focused.reminder || focused.reminder.firedAt != null) return;
  armWebTimer(
    {
      id: focused.reminder.notificationId,
      title: focused.reminder.title,
      body: focused.reminder.body,
      at: focused.reminder.reminderAt,
    },
    () => {
      const after = loadFocusedTrip();
      if (after?.reminder && sameFocusIdentity(after, focused)) {
        saveFocusedTrip({
          ...after,
          reminder: { ...after.reminder, firedAt: Date.now() },
        });
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(FOCUSED_TRIP_CHANGED_EVENT));
      }
    },
  );
}

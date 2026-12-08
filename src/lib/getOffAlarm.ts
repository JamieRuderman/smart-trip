import type { TFunction } from "i18next";
import type { Station } from "@/types/smartSchedule";
import type { TripRealtimeStatus } from "@/types/gtfsRt";
import {
  armReplacingAlert,
  canAlertWithoutPrompt,
  cancelAlertChannels,
} from "@/lib/alertChannel";
import {
  anchorLiveTime,
  focusedArrivalInstant,
  focusedTripKey,
  loadFocusedTrip,
  REMINDER_FIRE_BUFFER_MS,
  sameFocusIdentity,
  saveFocusedTrip,
  type FocusedRun,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import { notifyChange, reRegisterPushForFocus } from "@/lib/liveActivityController";
import { alarmFireTime } from "@/lib/native/leaveAlarm";
import { logger } from "@/lib/logger";
import { getOffAlarmIdFor } from "@/lib/notificationId";
import { formatClockTime } from "@/lib/timeUtils";

export const DEFAULT_EXIT_ALARM_LEAD_MINUTES = 1;
/** Past this, the alarm can ring before the train has left the stop before. */
export const MAX_EXIT_ALARM_LEAD_MINUTES = 5;

/** When the exit alarm rings: `leadMinutes` before the arrival, the live one
 *  when the feed has it. Null when the trip can't be rebuilt. */
export function getOffAlarmTiming(
  focused: FocusedTrip,
  live: TripRealtimeStatus | null,
  leadMinutes: number = DEFAULT_EXIT_ALARM_LEAD_MINUTES,
): { fireAt: number; arrivalAt: number } | null {
  const scheduledArrival = focusedArrivalInstant(focused);
  if (scheduledArrival == null) return null;
  const arrivalAt = live?.liveArrivalTime
    ? anchorLiveTime(scheduledArrival, live.liveArrivalTime)
    : scheduledArrival;
  return { fireAt: arrivalAt - leadMinutes * 60_000, arrivalAt };
}

/** Whether an alarm at `fireAt` can still be scheduled — AlarmKit rejects a
 *  fire time at or just past now. */
export function canScheduleGetOffAlarm(fireAt: number, now: number): boolean {
  return fireAt - now > REMINDER_FIRE_BUFFER_MS;
}

/** The most minutes the alarm can still ring before arrival, given that
 *  `baseLead` minutes rings at `baseFireAt`; never below `baseLead`. */
export function maxExitAlarmLead(baseFireAt: number, baseLead: number, now: number): number {
  const spare = Math.floor((baseFireAt - now - REMINDER_FIRE_BUFFER_MS - 1) / 60_000);
  return Math.min(MAX_EXIT_ALARM_LEAD_MINUTES, baseLead + Math.max(0, spare));
}

/** Every path that arms or re-arms the alarm builds its text here, in one time
 *  format, because the drift re-arm compares text to stay idempotent. */
export function buildGetOffAlarmText(
  t: TFunction,
  language: string,
  {
    toStation,
    tripNumber,
    arrivalAt,
  }: {
    toStation: Station;
    tripNumber: number;
    arrivalAt: number;
  },
): { title: string; body: string } {
  return {
    title: t("getOffAlarm.notificationTitle", { station: toStation }),
    body: t("getOffAlarm.notificationBody", {
      station: toStation,
      trip: tripNumber,
      time: formatClockTime(arrivalAt, "12h", language),
    }),
  };
}

const STOP_ALARM_DEFAULT_KEY = "smart-train-stop-alarm-default";

/** Whether a newly focused trip gets the alarm on its own: on until the rider
 *  turns one off, then whatever they last chose. */
export function loadStopAlarmDefault(): boolean {
  try {
    return localStorage.getItem(STOP_ALARM_DEFAULT_KEY) !== "off";
  } catch (error) {
    logger.warn("Failed to read stop alarm default", error);
    return true;
  }
}

export function saveStopAlarmDefault(on: boolean): void {
  try {
    localStorage.setItem(STOP_ALARM_DEFAULT_KEY, on ? "on" : "off");
  } catch (error) {
    logger.warn("Failed to save stop alarm default", error);
  }
}

const EXIT_ALARM_LEAD_KEY = "smart-train-exit-alarm-lead";

/** The minutes a newly armed exit alarm uses: the rider's last pick. */
export function loadExitAlarmLead(): number {
  try {
    const stored = Number(localStorage.getItem(EXIT_ALARM_LEAD_KEY));
    return Number.isInteger(stored) &&
      stored >= DEFAULT_EXIT_ALARM_LEAD_MINUTES &&
      stored <= MAX_EXIT_ALARM_LEAD_MINUTES
      ? stored
      : DEFAULT_EXIT_ALARM_LEAD_MINUTES;
  } catch (error) {
    logger.warn("Failed to read exit alarm lead", error);
    return DEFAULT_EXIT_ALARM_LEAD_MINUTES;
  }
}

export function saveExitAlarmLead(minutes: number): void {
  try {
    localStorage.setItem(EXIT_ALARM_LEAD_KEY, String(minutes));
  } catch (error) {
    logger.warn("Failed to save exit alarm lead", error);
  }
}

/** The minutes an armed alarm rings before arrival; alarms armed before the
 *  lead was adjustable rang a minute early. */
export function armedLeadMinutes(focused: FocusedTrip): number {
  return focused.getOffAlarm?.leadMinutes ?? DEFAULT_EXIT_ALARM_LEAD_MINUTES;
}

export type GetOffAlarmResult =
  | { ok: true }
  | { ok: false; reason: "permission" | "schedule-failed" | "no-focus" };

// Set, clear and the drift re-arm each read the stored alarm and retire it; run
// overlapping, two re-arms both retire the same old id and orphan one new alarm.
let queue: Promise<unknown> = Promise.resolve();
function serialized<R>(task: () => Promise<R>): Promise<R> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function armGetOffAlarm(
  current: FocusedTrip,
  fireAt: number,
  text: { title: string; body: string },
  leadMinutes: number,
  { prompt = true }: { prompt?: boolean } = {},
): Promise<GetOffAlarmResult> {
  const prev = current.getOffAlarm;
  const notificationId = getOffAlarmIdFor(current.tripNumber, current.serviceDate);
  const armed = await armReplacingAlert(
    { notificationId, title: text.title, body: text.body, at: fireAt },
    prev?.alarmId,
    notifyChange,
    "Failed to schedule get-off alarm",
    (alarmId) => {
      const latest = loadFocusedTrip();
      if (latest == null || !sameFocusIdentity(latest, current)) return null;
      if (prev != null && latest.getOffAlarm == null) return null;
      const saved: FocusedTrip = {
        ...latest,
        getOffAlarm: {
          reminderAt: fireAt,
          leadMinutes,
          notificationId,
          title: text.title,
          body: text.body,
          alarmId,
        },
      };
      saveFocusedTrip(saved);
      return saved;
    },
    { prompt },
  );
  if (!armed.ok) return armed;
  notifyChange();
  void reRegisterPushForFocus(armed.saved);
  return { ok: true };
}

/** The stored trip, if it's still `target` once the queue reaches the request —
 *  so a train switch in between can't inherit it. */
function stillTargeted(target: FocusedRun): FocusedTrip | null {
  const current = loadFocusedTrip();
  return sameFocusIdentity(current, target) ? current : null;
}

/** Arm `target`'s exit alarm at `fireAt`, `leadMinutes` before arrival. */
export function setGetOffAlarm(
  target: FocusedRun,
  fireAt: number,
  text: { title: string; body: string },
  leadMinutes: number,
): Promise<GetOffAlarmResult> {
  return serialized(async () => {
    const current = stillTargeted(target);
    if (!current) return { ok: false, reason: "no-focus" };
    return armGetOffAlarm(current, fireAt, text, leadMinutes);
  });
}

/** Move an armed alarm to ring `leadMinutes` before arrival, shifting its
 *  current (live-adjusted) time rather than re-reading the timetable. */
export function changeGetOffAlarmLead(
  target: FocusedRun,
  leadMinutes: number,
): Promise<GetOffAlarmResult> {
  return serialized(async () => {
    const current = stillTargeted(target);
    const armed = current?.getOffAlarm;
    if (!current || !armed) return { ok: false, reason: "no-focus" };
    const fireAt =
      armed.reminderAt - (leadMinutes - armedLeadMinutes(current)) * 60_000;
    if (fireAt === armed.reminderAt) return { ok: true };
    if (!canScheduleGetOffAlarm(fireAt, Date.now())) {
      return { ok: false, reason: "schedule-failed" };
    }
    return armGetOffAlarm(current, fireAt, armed, leadMinutes);
  });
}

/** Turn `target`'s get-off alarm off. */
export function clearGetOffAlarm(target: FocusedRun): Promise<void> {
  return serialized(async () => {
    const current = stillTargeted(target);
    if (!current?.getOffAlarm) return;
    await cancelAlertChannels(current.getOffAlarm);
    const latest = loadFocusedTrip();
    if (latest && sameFocusIdentity(latest, current) && latest.getOffAlarm) {
      const cleared: FocusedTrip = { ...latest, getOffAlarm: undefined };
      saveFocusedTrip(cleared);
      notifyChange();
      void reRegisterPushForFocus(cleared);
    }
  });
}

/** How long the app leaves an alarm the push backend moved alone. The move can
 *  rest on a newer feed than the app holds: on return from the background the
 *  app's copy predates it, and each edge location caches the feed for up to
 *  45 s. Re-arming from the older copy would undo the move. */
export const BACKEND_MOVE_HOLD_MS = 60_000;

let backendMove: { alarmId: string; at: number } | null = null;

/** Take up the fire time the push backend moved the alarm to while the app was
 *  suspended, so the app shows it and compares the live arrival against it. */
export function adoptMovedGetOffAlarm(target: FocusedRun): Promise<void> {
  return serialized(async () => {
    const alarmId = stillTargeted(target)?.getOffAlarm?.alarmId;
    if (!alarmId) return;
    const fireAt = await alarmFireTime(alarmId);
    const latest = stillTargeted(target);
    const armed = latest?.getOffAlarm;
    if (!latest || armed?.alarmId !== alarmId) return;
    if (fireAt == null || fireAt === armed.reminderAt) return;
    const adopted: FocusedTrip = { ...latest, getOffAlarm: { ...armed, reminderAt: fireAt } };
    backendMove = { alarmId, at: Date.now() };
    saveFocusedTrip(adopted);
    notifyChange();
    void reRegisterPushForFocus(adopted);
  });
}

/** Move an armed, not-yet-fired alarm to a drifted fire time, worked out for
 *  `leadMinutes` from a feed fetched at `feedAt`. No-op when the time and text
 *  are unchanged, the new time is too close to schedule, the rider changed the
 *  lead since, or the push backend moved the alarm too recently for that feed
 *  to be trusted over it. */
export function rescheduleGetOffAlarm(
  target: FocusedRun,
  fireAt: number,
  text: { title: string; body: string },
  leadMinutes: number,
  feedAt: number,
): Promise<void> {
  return serialized(async () => {
    const current = stillTargeted(target);
    const armed = current?.getOffAlarm;
    if (!current || !armed || armedLeadMinutes(current) !== leadMinutes) return;
    const held = backendMove?.alarmId === armed.alarmId ? backendMove : null;
    if (held && feedAt < held.at + BACKEND_MOVE_HOLD_MS) return;
    const now = Date.now();
    if (armed.reminderAt <= now) return;
    if (armed.reminderAt === fireAt && armed.title === text.title && armed.body === text.body) {
      return;
    }
    if (!canScheduleGetOffAlarm(fireAt, now)) return;
    await armGetOffAlarm(current, fireAt, text, leadMinutes);
  });
}

const autoArmTried = new Set<string>();

/** Arm `target`'s alarm unasked when the rider's default is on and alerts are
 *  already allowed — never prompting, and trying once per trip per launch so a
 *  failure or a rider turning it off isn't fought. */
export function autoArmGetOffAlarm(
  target: FocusedRun,
  fireAt: number,
  text: { title: string; body: string },
  leadMinutes: number,
): Promise<void> {
  return serialized(async () => {
    const current = stillTargeted(target);
    if (!current || current.getOffAlarm) return;
    const key = focusedTripKey(current);
    if (autoArmTried.has(key) || !loadStopAlarmDefault()) return;
    if (!canScheduleGetOffAlarm(fireAt, Date.now())) return;
    if (!(await canAlertWithoutPrompt())) return;
    autoArmTried.add(key);
    await armGetOffAlarm(current, fireAt, text, leadMinutes, { prompt: false });
  });
}

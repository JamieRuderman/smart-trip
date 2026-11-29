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
import { notifyChange } from "@/lib/liveActivityController";
import { logger } from "@/lib/logger";
import { getOffAlarmIdFor } from "@/lib/notificationId";
import { formatClockTime } from "@/lib/timeUtils";

/** How long before the train reaches the rider's station the alarm rings. */
export const STOP_ALARM_LEAD_MS = 60_000;

/** When the stop alarm rings: a minute before the arrival, the live one when
 *  the feed has it. Null when the trip can't be rebuilt. */
export function getOffAlarmTiming(
  focused: FocusedTrip,
  live: TripRealtimeStatus | null,
): { fireAt: number; arrivalAt: number } | null {
  const scheduledArrival = focusedArrivalInstant(focused);
  if (scheduledArrival == null) return null;
  const arrivalAt = live?.liveArrivalTime
    ? anchorLiveTime(scheduledArrival, live.liveArrivalTime)
    : scheduledArrival;
  return { fireAt: arrivalAt - STOP_ALARM_LEAD_MS, arrivalAt };
}

/** Whether an alarm at `fireAt` can still be scheduled — AlarmKit rejects a
 *  fire time at or just past now. */
export function canScheduleGetOffAlarm(fireAt: number, now: number): boolean {
  return fireAt - now > REMINDER_FIRE_BUFFER_MS;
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
        getOffAlarm: { reminderAt: fireAt, notificationId, title: text.title, body: text.body, alarmId },
      };
      saveFocusedTrip(saved);
      return saved;
    },
  );
  if (!armed.ok) return armed;
  notifyChange();
  return { ok: true };
}

/** The stored trip, if it's still `target` once the queue reaches the request —
 *  so a train switch in between can't inherit it. */
function stillTargeted(target: FocusedRun): FocusedTrip | null {
  const current = loadFocusedTrip();
  return sameFocusIdentity(current, target) ? current : null;
}

/** Arm `target`'s get-off alarm at `fireAt`. */
export function setGetOffAlarm(
  target: FocusedRun,
  fireAt: number,
  text: { title: string; body: string },
): Promise<GetOffAlarmResult> {
  return serialized(async () => {
    const current = stillTargeted(target);
    if (!current) return { ok: false, reason: "no-focus" };
    return armGetOffAlarm(current, fireAt, text);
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
      saveFocusedTrip({ ...latest, getOffAlarm: undefined });
      notifyChange();
    }
  });
}

/** Move an armed, not-yet-fired alarm to a drifted fire time. No-op when the
 *  time and text are unchanged, or the new time is too close to schedule. */
export function rescheduleGetOffAlarm(
  target: FocusedRun,
  fireAt: number,
  text: { title: string; body: string },
): Promise<void> {
  return serialized(async () => {
    const current = stillTargeted(target);
    const armed = current?.getOffAlarm;
    if (!current || !armed) return;
    const now = Date.now();
    if (armed.reminderAt <= now) return;
    if (armed.reminderAt === fireAt && armed.title === text.title && armed.body === text.body) {
      return;
    }
    if (!canScheduleGetOffAlarm(fireAt, now)) return;
    await armGetOffAlarm(current, fireAt, text);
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
): Promise<void> {
  return serialized(async () => {
    const current = stillTargeted(target);
    if (!current || current.getOffAlarm) return;
    const key = focusedTripKey(current);
    if (autoArmTried.has(key) || !loadStopAlarmDefault()) return;
    if (!canScheduleGetOffAlarm(fireAt, Date.now())) return;
    if (!(await canAlertWithoutPrompt())) return;
    autoArmTried.add(key);
    await armGetOffAlarm(current, fireAt, text);
  });
}

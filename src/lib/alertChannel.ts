import { Capacitor } from "@capacitor/core";
import i18n from "@/lib/i18n";
import { logger } from "@/lib/logger";
import {
  cancelLeaveAlarm,
  checkAlarmAuth,
  isAlarmAuthUndecided,
  isAlarmAvailable,
  scheduleLeaveAlarm,
} from "@/lib/native/leaveAlarm";
import {
  cancelNotification,
  ensureNotificationPermission,
  hasNotificationPermission,
  isNotificationPermissionUndecided,
  scheduleNotification,
} from "@/lib/notificationScheduler";

/** A one-time alert for the focused trip: the leave reminder or the get-off
 *  alarm. */
export interface AlertRequest {
  notificationId: number;
  title: string;
  body: string;
  /** Epoch ms the alert fires. */
  at: number;
}

export type ScheduleAlertResult =
  | { ok: true; alarmId?: string }
  | { ok: false; reason: "permission" | "schedule-failed" };

const SOONEST_ALARM_MS = 5_000;

/**
 * Schedule an alert as a true alarm (iOS AlarmKit / Android) when one is
 * available and authorized, else as a local notification. Notification
 * permission is requested only on that fallback, so an alarm-only user who
 * denied notifications isn't blocked. With `prompt` false, nothing is asked:
 * a channel that isn't already allowed counts as a permission failure.
 */
async function scheduleAlertChannel(
  alert: AlertRequest,
  onWebFired: () => void,
  failureMessage: string,
  prompt: boolean,
): Promise<ScheduleAlertResult> {
  const alarm = await scheduleLeaveAlarm({
    label: alert.title,
    // The alarm plugins reject a past time, which kept the old, later alarm when a
    // late train made up enough time to put the new one behind us.
    fireAt: Math.max(alert.at, Date.now() + SOONEST_ALARM_MS),
    prompt,
    buttons: {
      stop: i18n.t("departureReminder.alarmStop"),
      viewTrip: i18n.t("departureReminder.alarmViewTrip"),
    },
  });
  if (alarm.scheduled && alarm.alarmId) return { ok: true, alarmId: alarm.alarmId };

  // Android's alarm prompt already asked for this same permission; asking again
  // here showed it twice in a row, and a second no is permanent.
  const granted =
    prompt && Capacitor.getPlatform() !== "android"
      ? await ensureNotificationPermission()
      : await hasNotificationPermission();
  if (!granted) return { ok: false, reason: "permission" };
  try {
    await scheduleNotification(
      { id: alert.notificationId, title: alert.title, body: alert.body, at: alert.at },
      onWebFired,
    );
  } catch (error) {
    logger.warn(failureMessage, error);
    return { ok: false, reason: "schedule-failed" };
  }
  return { ok: true };
}

/**
 * Schedule `alert`, then hand the result to `commit`, which re-reads the trip
 * and saves it synchronously, or returns null when it changed meanwhile (a
 * permission prompt can block long enough for the rider to switch trains or
 * turn the alert off) so the new channel is rolled back. The previous alarm is
 * retired only after the save, so no await sits between re-read and write.
 */
export async function armReplacingAlert<T>(
  alert: AlertRequest,
  prevAlarmId: string | undefined,
  onWebFired: () => void,
  failureMessage: string,
  commit: (alarmId: string | undefined) => T | null,
  { prompt = true }: { prompt?: boolean } = {},
): Promise<{ ok: true; saved: T } | Extract<ScheduleAlertResult, { ok: false }>> {
  const scheduled = await scheduleAlertChannel(alert, onWebFired, failureMessage, prompt);
  if (!scheduled.ok) return scheduled;
  const { alarmId } = scheduled;

  const saved = commit(alarmId);
  if (saved == null) {
    if (alarmId) await cancelLeaveAlarm(alarmId);
    else await cancelNotification(alert.notificationId);
    return { ok: false, reason: "schedule-failed" };
  }

  if (prevAlarmId && prevAlarmId !== alarmId) await cancelLeaveAlarm(prevAlarmId);
  if (alarmId) await cancelNotification(alert.notificationId);
  return { ok: true, saved };
}

/** Cancel both channels and return true when both are cleared. */
export async function cancelAlertChannels(
  alert: { notificationId: number; alarmId?: string } | null | undefined,
): Promise<boolean> {
  if (!alert) return true;
  const [notificationCanceled, alarmCanceled] = await Promise.all([
    cancelNotification(alert.notificationId),
    alert.alarmId ? cancelLeaveAlarm(alert.alarmId) : true,
  ]);
  return notificationCanceled && alarmCanceled;
}

/** Whether an alert can be scheduled now ("allowed"), only after the system
 *  prompt ("undecided"), or not at all. Where alarms exist, a rider who hasn't
 *  decided on alarm access is undecided even with notifications allowed. */
export async function alertAccess(): Promise<"allowed" | "undecided" | "denied"> {
  if (await isAlarmAvailable()) {
    if ((await checkAlarmAuth()) === "authorized") return "allowed";
    if (await isAlarmAuthUndecided()) return "undecided";
  }
  if (await hasNotificationPermission()) return "allowed";
  return (await isNotificationPermissionUndecided()) ? "undecided" : "denied";
}

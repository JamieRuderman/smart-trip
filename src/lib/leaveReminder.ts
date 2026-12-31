import { canAlertWithoutPrompt, canAskToAlert, cancelAlertChannels } from "@/lib/alertChannel";
import {
  focusedTripKey,
  loadFocusedTrip,
  sameFocusIdentity,
  saveFocusedTrip,
  type FocusedRun,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import {
  armAndPersistReminder,
  ensureActivityForFocus,
  notifyChange,
  reRegisterPushForFocus,
} from "@/lib/liveActivityController";
import { logger } from "@/lib/logger";
import { reminderIdFor } from "@/lib/notificationId";
import { cancelNotification } from "@/lib/notificationScheduler";
import { MAX_LEAD_MINUTES, MIN_LEAD_MINUTES, reminderLeadRange } from "@/lib/reminderLead";

export type SetReminderResult =
  | { ok: true }
  | { ok: false; reason: "permission" | "schedule-failed" | "no-focus" };

export interface ReminderText {
  title: string;
  body: string;
}

const REMINDER_DEFAULT_KEY = "smart-train-leave-reminder-default";
const REMINDER_LEAD_KEY = "smart-train-leave-reminder-lead";
const REMINDER_ASKED_KEY = "smart-train-leave-reminder-asked";
const DEFAULT_LEAD_MINUTES = 15;

function readSetting(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    logger.warn("Failed to read leave reminder setting", error);
    return null;
  }
}

function writeSetting(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    logger.warn("Failed to save leave reminder setting", error);
    return false;
  }
}

/** Whether a newly focused trip gets the reminder on its own: on until the
 *  rider turns one off, then whatever they last chose. */
export function loadReminderDefault(): boolean {
  return readSetting(REMINDER_DEFAULT_KEY) !== "off";
}

export function saveReminderDefault(on: boolean): void {
  writeSetting(REMINDER_DEFAULT_KEY, on ? "on" : "off");
}

/** The minutes a newly armed reminder uses: the rider's last pick. */
export function loadReminderLead(): number {
  const stored = Number(readSetting(REMINDER_LEAD_KEY));
  return Number.isInteger(stored) && stored >= MIN_LEAD_MINUTES && stored <= MAX_LEAD_MINUTES
    ? stored
    : DEFAULT_LEAD_MINUTES;
}

export function saveReminderLead(minutes: number): void {
  writeSetting(REMINDER_LEAD_KEY, String(minutes));
}

// A switch tapped while the automatic arm is still scheduling would otherwise
// miss that alarm and leave it ringing.
let queue: Promise<unknown> = Promise.resolve();
function serialized<R>(task: () => Promise<R>): Promise<R> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function disarm(current: FocusedTrip): Promise<void> {
  await cancelAlertChannels(current.reminder);
  // Re-read: a focus switch or a start's commit can land during the cancel,
  // and saving `current` would undo it.
  const latest = loadFocusedTrip();
  if (!latest || !sameFocusIdentity(latest, current)) return;
  const cleared: FocusedTrip = { ...latest, reminder: null };
  saveFocusedTrip(cleared);
  notifyChange();
  // Refresh the push registration so the backend stops baking the (now
  // cancelled) leave-alarm countdown into its locked-screen pushes.
  await reRegisterPushForFocus(cleared);
  // A pending (iOS 26 scheduled) activity is still pinned an hour before
  // the alarm that no longer exists — ActivityKit can't move it, so
  // re-ensure to replace it with one pinned to departure. Fire-and-forget,
  // like the arm path; no-op for a running activity.
  void ensureActivityForFocus(cleared);
}

async function arm(
  current: FocusedTrip,
  leadMinutes: number,
  departureAt: number,
  text: ReminderText,
  prompt: boolean,
): Promise<SetReminderResult> {
  const notificationId = reminderIdFor(current.tripNumber, current.serviceDate);
  if (current.reminder && current.reminder.notificationId !== notificationId) {
    await cancelNotification(current.reminder.notificationId);
  }
  // Intended fire time, kept UNCLAMPED. The near-now buffer is enforced on
  // the picker slider (it can't select a sub-buffer lead); clamping here with
  // Date.now() instead makes the value non-deterministic and spins the
  // drift-reschedule effect into a re-arm loop (its idempotency check
  // recomputes this same unclamped expression).
  const reminderAt = departureAt - leadMinutes * 60_000;
  // armAndPersistReminder picks the channel (alarm vs notification) and
  // requests notification permission only if it actually falls back, so an
  // alarm-only user who denied notifications isn't blocked here.
  const result = await armAndPersistReminder(
    current,
    { leadMinutes, reminderAt, notificationId, title: text.title, body: text.body },
    "Failed to schedule focused-trip reminder",
    { prompt },
  );
  // Re-align the Live Activity with the new leave alarm: a pending
  // (scheduled) one is re-pinned an hour before the alarm, a running one
  // gets the alarm stage pushed, and a focus inside the new window gets one
  // started. Fire-and-forget, like focus.
  if (result.ok) {
    const latest = loadFocusedTrip();
    if (latest) void ensureActivityForFocus(latest);
  }
  return result;
}

/** Arm (number) or disarm (null) the focused trip's reminder. `departureAt` is
 *  the live-aware departure instant used to compute the fire time. */
export function setLeaveReminder(
  leadMinutes: number | null,
  departureAt: number,
  text: ReminderText,
): Promise<SetReminderResult> {
  return serialized(async () => {
    const current = loadFocusedTrip();
    if (!current) return { ok: false, reason: "no-focus" };
    if (leadMinutes != null) return arm(current, leadMinutes, departureAt, text, true);
    await disarm(current);
    return { ok: true };
  });
}

const autoArmTried = new Set<string>();

/** Let a trip the rider takes again get its automatic reminder again. */
export function resetAutoArm(run: FocusedRun): void {
  autoArmTried.delete(focusedTripKey(run));
}

/** Arm `target`'s reminder unasked when the rider's default is on. Judged once
 *  per time the trip is taken, so a delay can't turn it on for a rider who was
 *  already too close to departure. Asks for alert access at most once ever. */
export function autoArmReminder(
  target: FocusedRun,
  departureAt: number,
  buildText: (leadMinutes: number) => ReminderText,
): Promise<void> {
  return serialized(async () => {
    const current = loadFocusedTrip();
    if (!current || !sameFocusIdentity(current, target) || current.reminder) return;
    const key = focusedTripKey(current);
    if (autoArmTried.has(key) || !loadReminderDefault()) return;
    autoArmTried.add(key);

    const lead = loadReminderLead();
    const { maxLeadMinutes, tooLate } = reminderLeadRange(departureAt, Date.now());
    if (tooLate || lead > maxLeadMinutes) return;

    const prompt = !(await canAlertWithoutPrompt());
    if (prompt) {
      if (readSetting(REMINDER_ASKED_KEY) != null || !(await canAskToAlert())) return;
      if (!writeSetting(REMINDER_ASKED_KEY, "1")) return;
    }
    await arm(current, lead, departureAt, buildText(lead), prompt);
  });
}

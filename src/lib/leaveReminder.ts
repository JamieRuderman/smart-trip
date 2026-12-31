import { alertAccess, cancelAlertChannels } from "@/lib/alertChannel";
import {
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
import { createSerialQueue } from "@/lib/serialQueue";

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

// A switch tapped while the automatic arm or a drift re-arm is still scheduling
// would otherwise miss that alarm and leave it ringing.
const serialized = createSerialQueue();

/** The stored trip, if it's still `target` once the queue reaches the request. */
function stillTargeted(target: FocusedRun): FocusedTrip | null {
  const current = loadFocusedTrip();
  return sameFocusIdentity(current, target) ? current : null;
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
  void reRegisterPushForFocus(cleared);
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
  // started. Fire-and-forget, like focus. Skipped for a text-only change: the
  // refresh knows no live status, so it put "On time" back over "Cancelled".
  if (result.ok) {
    const latest = loadFocusedTrip();
    if (latest && current.reminder?.reminderAt !== reminderAt) void ensureActivityForFocus(latest);
    if (current.reminder && current.reminder.notificationId !== notificationId) {
      await cancelNotification(current.reminder.notificationId);
    }
  }
  return result;
}

/** Arm (number) or disarm (null) `target`'s reminder. `departureAt` is
 *  the live-aware departure instant used to compute the fire time. */
export function setLeaveReminder(
  target: FocusedRun,
  leadMinutes: number | null,
  departureAt: number,
  text: ReminderText,
): Promise<SetReminderResult> {
  return serialized(async () => {
    const current = stillTargeted(target);
    if (!current) return { ok: false, reason: "no-focus" };
    if (leadMinutes != null) return arm(current, leadMinutes, departureAt, text, true);
    await disarm(current);
    return { ok: true };
  });
}

/** Reschedule `target`'s armed reminder when the live departure drifts. No-op
 *  when there's no reminder or the fire time/text is unchanged. */
export function rescheduleLeaveReminder(
  target: FocusedRun,
  departureAt: number,
  text: ReminderText,
): Promise<void> {
  return serialized(async () => {
    const current = stillTargeted(target);
    const armed = current?.reminder;
    // Never re-arm a reminder that already fired — its `reminderAt` is now in
    // the past, and rescheduling to a past time would either be rejected
    // (AlarmKit) or fire the fallback notification immediately.
    if (!current || !armed || armed.firedAt != null) return;
    if (
      departureAt - armed.leadMinutes * 60_000 === armed.reminderAt &&
      text.title === armed.title &&
      text.body === armed.body
    ) {
      return;
    }
    // Re-arming replaces the alert without cancelling it first, so a failure
    // degrades to "fires at the old time" rather than silently vanishing.
    await arm(current, armed.leadMinutes, departureAt, text, false);
  });
}

/** Arm `target`'s reminder unasked when the rider's default is on. Decided once
 *  per time the trip is taken, so a delay can't turn it on for a rider who was
 *  already too close to departure. Without the live feed yet, a train that looks
 *  too close may be late, so that one is left undecided until `feedKnown`. Asks
 *  for alert access at most once ever. */
export function autoArmReminder(
  target: FocusedRun,
  departureAt: number,
  buildText: (leadMinutes: number) => ReminderText,
  feedKnown: boolean,
): Promise<void> {
  return serialized(async () => {
    const current = stillTargeted(target);
    if (!current?.reminderAutoPending || current.reminder) return;
    const lead = loadReminderLead();
    const { maxLeadMinutes, tooLate } = reminderLeadRange(departureAt, Date.now());
    const tooClose = tooLate || lead > maxLeadMinutes;
    if (tooClose && !feedKnown) return;

    const decided: FocusedTrip = { ...current };
    delete decided.reminderAutoPending;
    saveFocusedTrip(decided);
    if (tooClose || !loadReminderDefault()) return;

    const access = await alertAccess();
    if (access === "denied") return;
    // Undecided on alarms can still mean notifications are allowed (a phone updated
    // to iOS 26 after the one ask), so arm without asking rather than give up.
    const prompt =
      access === "undecided" &&
      readSetting(REMINDER_ASKED_KEY) == null &&
      writeSetting(REMINDER_ASKED_KEY, "1");
    await arm(current, lead, departureAt, buildText(lead), prompt);
  });
}

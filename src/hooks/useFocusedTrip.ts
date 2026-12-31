import { useCallback, useEffect, useState } from "react";
import {
  FOCUSED_TRIP_CHANGED_EVENT,
  loadFocusedTrip,
  type FocusedRun,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import { resetAutoArm, setLeaveReminder, type ReminderText } from "@/lib/leaveReminder";
import {
  armAndPersistReminder,
  ensureActivityForFocus,
  replaceFocus,
  syncFocusedActivityContent,
} from "@/lib/liveActivityController";

/** The run and leg to focus. */
export type FocusTripInput = FocusedRun;

export function useFocusedTrip() {
  const [focusedTrip, setFocusedTripState] = useState<FocusedTrip | null>(() =>
    loadFocusedTrip(),
  );

  useEffect(() => {
    const handler = () => setFocusedTripState(loadFocusedTrip());
    window.addEventListener(FOCUSED_TRIP_CHANGED_EVENT, handler);
    return () => window.removeEventListener(FOCUSED_TRIP_CHANGED_EVENT, handler);
  }, []);

  /** Focus a trip; its reminder follows on its own when the default is on
   *  ({@link LeaveReminderSync}). Replaces any existing focus and cancels its
   *  reminder + Live Activity. Caller handles any "switch trains?"
   *  confirmation. */
  const focusTrip = useCallback(
    (input: FocusTripInput) => {
      resetAutoArm(input);
      return replaceFocus({
        source: "user",
        tripNumber: input.tripNumber,
        fromStation: input.fromStation,
        toStation: input.toStation,
        ...(input.viaFerry ? { viaFerry: true as const } : {}),
        scheduleType: input.scheduleType,
        serviceDate: input.serviceDate,
        reminder: null,
      });
    },
    [],
  );

  /** Reschedule the armed reminder when the live departure drifts. No-op when
   *  there's no reminder or the fire time/text is unchanged. */
  const rescheduleReminder = useCallback(
    async (departureAt: number, text: ReminderText): Promise<void> => {
      const current = loadFocusedTrip();
      if (!current?.reminder) return;
      // Never re-arm a reminder that already fired — its `reminderAt` is now in
      // the past, and rescheduling to a past time would either be rejected
      // (AlarmKit) or fire the fallback notification immediately.
      if (current.reminder.firedAt != null) return;
      // Unclamped, to match DepartureReminder's drift short-circuit (see the
      // note in setReminder) — never reintroduce a Date.now() clamp here.
      const reminderAt = departureAt - current.reminder.leadMinutes * 60_000;
      if (
        reminderAt === current.reminder.reminderAt &&
        text.title === current.reminder.title &&
        text.body === current.reminder.body
      ) {
        return;
      }
      const { notificationId, leadMinutes } = current.reminder;
      // Re-arm under the SAME id, which atomically replaces the existing
      // notification (native overwrites same-id; web's armWebTimer clears the
      // prior timer first). Crucially armAndPersistReminder does NOT cancel
      // first: if scheduling throws (permission revoked, exact-alarm denied),
      // the original reminder is still armed, so a failed drift-reschedule
      // degrades to "fires at the old time" rather than silently vanishing.
      const result = await armAndPersistReminder(
        current,
        { leadMinutes, reminderAt, notificationId, title: text.title, body: text.body },
        "Failed to reschedule focused-trip reminder on drift",
      );
      // The drift moved the leave alarm, and a pending (iOS 26 scheduled)
      // activity is still pinned an hour before the OLD fire time — ActivityKit
      // can't move it, so re-ensure to end + reschedule it against the new
      // instant. No-op for a running activity (the content push is deduped).
      if (result.ok) {
        const latest = loadFocusedTrip();
        if (latest) void ensureActivityForFocus(latest);
      }
    },
    [],
  );

  /**
   * Push the live departure/arrival/delay into the running Live Activity so
   * the lock-screen / Dynamic Island countdown tracks realtime drift and the
   * pre-departure → en-route phase flip. Independent of any armed reminder —
   * the activity follows the focused train itself. No-op when no activity is
   * running, and deduped against the last sent content so the RT poll / clock
   * tick can call this freely.
   */
  const updateLiveActivity = syncFocusedActivityContent;

  const clearFocusedTrip = useCallback(() => replaceFocus(null), []);

  return {
    focusedTrip,
    focusTrip,
    setReminder: setLeaveReminder,
    rescheduleReminder,
    updateLiveActivity,
    clearFocusedTrip,
  };
}

import { useCallback, useEffect, useState } from "react";
import {
  FOCUSED_TRIP_CHANGED_EVENT,
  loadFocusedTrip,
  type FocusedRun,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import { forgetExitAlarmTries } from "@/lib/getOffAlarm";
import { rescheduleLeaveReminder, setLeaveReminder } from "@/lib/leaveReminder";
import { replaceFocus, syncFocusedActivityContent } from "@/lib/liveActivityController";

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
      forgetExitAlarmTries();
      return replaceFocus({
        source: "user",
        tripNumber: input.tripNumber,
        fromStation: input.fromStation,
        toStation: input.toStation,
        ...(input.viaFerry ? { viaFerry: true as const } : {}),
        scheduleType: input.scheduleType,
        serviceDate: input.serviceDate,
        reminder: null,
        reminderAutoPending: true,
      });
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
    rescheduleReminder: rescheduleLeaveReminder,
    updateLiveActivity,
    clearFocusedTrip,
  };
}

import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useStationSelection } from "@/contexts/stationSelection";
import {
  boardingInstant,
  focusedTripKey,
  isFocusedTripToday,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import { useFocusedTripLive } from "@/hooks/useFocusedTripLive";
import { useNow } from "@/hooks/useNow";
import { autoArmReminder } from "@/lib/leaveReminder";
import { buildCanceledReminderText, buildReminderText } from "@/lib/reminderText";

/**
 * Invisible app-level worker that turns the leave reminder on for a newly taken
 * trip when the rider's default is on, and keeps an ARMED one aligned with
 * realtime departure drift. Lives at the root (like {@link LiveActivitySync}) so
 * it runs whatever view is open: a train can slip 20 minutes, and the OS alarm
 * would still fire at the original time, telling the rider to leave far too
 * early. Runs on every platform (web timers, Android alarms, iOS AlarmKit alike).
 *
 * Reschedules through the context's idempotent `rescheduleReminder` (no-op
 * when the fire time and text are unchanged; same-id re-arm, so a failed
 * reschedule degrades to "fires at the old time" rather than vanishing).
 */
export function LeaveReminderSync() {
  const { focusedTrip } = useStationSelection();
  if (!focusedTrip) return null;
  const key = focusedTripKey(focusedTrip);
  return <LeaveReminderSyncInner key={key} focusedTrip={focusedTrip} />;
}

function LeaveReminderSyncInner({ focusedTrip }: { focusedTrip: FocusedTrip }) {
  const { rescheduleReminder } = useStationSelection();
  const { t, i18n } = useTranslation();
  // 30s tick between realtime polls, matching the other root workers.
  const nowSeconds = useNow(30_000);
  const now = nowSeconds * 1000;

  // Shared focused-trip realtime derivation (same lookup as My Trip
  // and LiveActivitySync, so all surfaces track the same live departure).
  const { trip, live, lastUpdated, knownToRun } = useFocusedTripLive(focusedTrip, now);
  // Neither is true while today's feed hasn't loaded; the reminder is then set
  // from the timetable, and moves once live times arrive.
  const knownNotToRun = lastUpdated != null && !knownToRun;
  const missingFromFeed = live == null && isFocusedTripToday(focusedTrip, new Date(now));
  const isCanceled = live?.isCanceled === true;
  const byFerry = trip?.inboundFerry != null;

  const liveDepartureTime = live?.liveDepartureTime;
  const departureAt = trip && boardingInstant(focusedTrip, trip, liveDepartureTime);
  const scheduledAt = trip && boardingInstant(focusedTrip, trip);
  const lastScheduledAt = useRef(scheduledAt);

  const reminder = focusedTrip.reminder;
  const reminderAt = reminder?.reminderAt ?? null;
  const leadMinutes = reminder?.leadMinutes ?? null;

  const { fromStation, tripNumber } = focusedTrip;
  const buildText = useCallback(
    (lead: number) =>
      buildReminderText(t, i18n.language, {
        leadMinutes: lead,
        departureAt: departureAt ?? 0,
        fromStation,
        tripNumber,
        byFerry,
        // The app renders 12h everywhere today (see TrainScheduleApp).
        timeFormat: "12h",
      }),
    [t, i18n.language, departureAt, fromStation, tripNumber, byFerry],
  );

  useEffect(() => {
    if (reminder || departureAt == null || knownNotToRun) return;
    void autoArmReminder(focusedTrip, departureAt, buildText, knownToRun);
  }, [focusedTrip, reminder, departureAt, knownToRun, knownNotToRun, buildText]);

  useEffect(() => {
    if (departureAt == null || reminderAt == null || leadMinutes == null) {
      return;
    }
    if (isCanceled) {
      // A cancelled train has no live time, so moving to the timetable could ring
      // a delayed train's alarm at once. Keep its time and change only the text.
      const armedFor = reminderAt + leadMinutes * 60_000;
      void rescheduleReminder(focusedTrip, armedFor, buildCanceledReminderText(t, tripNumber));
      return;
    }
    const setFromTimetable = reminderAt + leadMinutes * 60_000 === lastScheduledAt.current;
    if (!setFromTimetable) lastScheduledAt.current = scheduledAt;
    // Before the feed loads, or while a late train drops out of it, falling back
    // to the timetable rang at once when its leave time had passed.
    if (missingFromFeed && !setFromTimetable) return;
    // Unclamped, matching setReminder's stored value — a Date.now() clamp here would make the
    // comparison non-deterministic and spin a re-arm loop.
    const expected = departureAt - leadMinutes * 60_000;
    // With the train in the feed, the call still runs: it restores the leave text if
    // a cancellation was withdrawn, and does nothing when time and text both match.
    if (missingFromFeed && expected === reminderAt) return;
    void rescheduleReminder(focusedTrip, departureAt, buildText(leadMinutes));
  }, [
    focusedTrip,
    departureAt,
    scheduledAt,
    reminderAt,
    leadMinutes,
    missingFromFeed,
    isCanceled,
    tripNumber,
    t,
    rescheduleReminder,
    buildText,
  ]);

  return null;
}

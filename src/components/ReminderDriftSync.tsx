import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useStationSelection } from "@/contexts/stationSelection";
import {
  focusedBoardingInstant,
  focusedTripKey,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import { useFocusedTripLive } from "@/hooks/useFocusedTripLive";
import { useNow } from "@/hooks/useNow";
import { adoptMovedReminder } from "@/lib/liveActivityController";
import { buildReminderText } from "@/lib/reminderText";

/**
 * Invisible app-level worker that keeps an ARMED leave-reminder aligned with
 * realtime departure drift. Lives at the root (like {@link LiveActivitySync})
 * because the only other reschedule path — DepartureReminder's drift effect —
 * exists solely inside the trip detail sheet: with the sheet closed, a train
 * could slip 20 minutes and the OS alarm would still fire at the original,
 * pre-delay time, telling the rider to leave far too early. Runs on every
 * platform (web timers, Android alarms, iOS AlarmKit alike). With the app
 * suspended none of this runs: the push backend moves the alarm instead (see
 * docs/live-activity-push.md), and this picks its time up on return.
 *
 * Reschedules through the context's idempotent `rescheduleReminder` (no-op
 * when the fire time and text are unchanged; same-id re-arm, so a failed
 * reschedule degrades to "fires at the old time" rather than vanishing).
 *
 * IMPORTANT: this must compute the same departure instant as
 * DepartureReminder's in-sheet drift effect in every feed state (live
 * present → anchored live; absent → static). Any divergence — e.g. holding a
 * last-seen live value here — would make the two effects re-arm the alarm
 * back and forth while the sheet is open during a feed hiccup.
 */
export function ReminderDriftSync() {
  const { focusedTrip } = useStationSelection();
  if (!focusedTrip?.reminder) return null;
  const key = focusedTripKey(focusedTrip);
  return <ReminderDriftSyncInner key={key} focusedTrip={focusedTrip} />;
}

function ReminderDriftSyncInner({ focusedTrip }: { focusedTrip: FocusedTrip }) {
  const { rescheduleReminder } = useStationSelection();
  const { t, i18n } = useTranslation();
  // 30s tick between realtime polls, matching the other root workers.
  const nowSeconds = useNow(30_000);
  const now = nowSeconds * 1000;

  // Shared focused-trip realtime derivation (same lookup as My Trip
  // and LiveActivitySync, so all surfaces track the same live departure).
  const { trip, live, lastUpdated } = useFocusedTripLive(focusedTrip, now);
  const feedAt = lastUpdated?.getTime() ?? null;
  const byFerry = trip?.inboundFerry != null;

  // live ?? static — mirrors DepartureReminder exactly (see doc comment).
  const liveDepartureTime = live?.liveDepartureTime;
  const departureAt = useMemo(
    () => focusedBoardingInstant(focusedTrip, liveDepartureTime),
    [focusedTrip, liveDepartureTime],
  );

  const reminder = focusedTrip.reminder;
  const reminderAt = reminder?.reminderAt ?? null;
  const leadMinutes = reminder?.leadMinutes ?? null;
  const alarmId = reminder?.alarmId;

  useEffect(() => {
    if (alarmId) void adoptMovedReminder(focusedTrip);
  }, [focusedTrip, alarmId, now, feedAt]);

  useEffect(() => {
    if (departureAt == null || reminderAt == null || leadMinutes == null) {
      return;
    }
    // Unclamped, matching DepartureReminder's drift short-circuit and
    // setReminder's stored value — a Date.now() clamp here would make the
    // comparison non-deterministic and spin a re-arm loop.
    const expected = departureAt - leadMinutes * 60_000;
    if (expected === reminderAt) return;
    void rescheduleReminder(
      departureAt,
      buildReminderText(t, i18n.language, {
        leadMinutes,
        departureAt,
        fromStation: focusedTrip.fromStation,
        tripNumber: focusedTrip.tripNumber,
        byFerry,
        // The app renders 12h everywhere today (see TrainScheduleApp).
        timeFormat: "12h",
      }),
      // Before the feed has loaded, nothing here outranks a backend move.
      feedAt ?? 0,
    );
  }, [
    departureAt,
    reminderAt,
    leadMinutes,
    feedAt,
    byFerry,
    focusedTrip.fromStation,
    focusedTrip.tripNumber,
    rescheduleReminder,
    t,
    i18n.language,
  ]);

  return null;
}

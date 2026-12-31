import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useStationSelection } from "@/contexts/stationSelection";
import {
  boardingInstant,
  focusedTripKey,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import { useFocusedTripLive } from "@/hooks/useFocusedTripLive";
import { useNow } from "@/hooks/useNow";
import { autoArmReminder } from "@/lib/leaveReminder";
import { buildReminderText } from "@/lib/reminderText";

/**
 * Invisible app-level worker that turns the leave reminder on for a newly taken
 * trip when the rider's default is on, and keeps an ARMED one aligned with
 * realtime departure drift. Lives at the root (like {@link LiveActivitySync})
 * because the only other reschedule path — DepartureReminder's drift effect —
 * exists solely inside the trip detail sheet: with the sheet closed, a train
 * could slip 20 minutes and the OS alarm would still fire at the original,
 * pre-delay time, telling the rider to leave far too early. Runs on every
 * platform (web timers, Android alarms, iOS AlarmKit alike).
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
  const { trip, live, knownToRun } = useFocusedTripLive(focusedTrip, now);
  const byFerry = trip?.inboundFerry != null;

  // live ?? static — mirrors DepartureReminder exactly (see doc comment).
  const liveDepartureTime = live?.liveDepartureTime;
  const departureAt = trip && boardingInstant(focusedTrip, trip, liveDepartureTime);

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
    if (reminder || departureAt == null || !knownToRun) return;
    void autoArmReminder(focusedTrip, departureAt, buildText);
  }, [focusedTrip, reminder, departureAt, knownToRun, buildText]);

  useEffect(() => {
    if (departureAt == null || reminderAt == null || leadMinutes == null) {
      return;
    }
    // Unclamped, matching DepartureReminder's drift short-circuit and
    // setReminder's stored value — a Date.now() clamp here would make the
    // comparison non-deterministic and spin a re-arm loop.
    const expected = departureAt - leadMinutes * 60_000;
    if (expected === reminderAt) return;
    void rescheduleReminder(focusedTrip, departureAt, buildText(leadMinutes));
  }, [focusedTrip, departureAt, reminderAt, leadMinutes, rescheduleReminder, buildText]);

  return null;
}

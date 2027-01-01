import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useStationSelection } from "@/contexts/stationSelection";
import { focusedTripKey, type FocusedTrip } from "@/lib/focusedTrip";
import {
  armedLeadMinutes,
  autoArmGetOffAlarm,
  buildGetOffAlarmText,
  clearGetOffAlarm,
  getOffAlarmTiming,
  loadExitAlarmLead,
  rescheduleGetOffAlarm,
} from "@/lib/getOffAlarm";
import { useFocusedTripLive } from "@/hooks/useFocusedTripLive";
import { useNow } from "@/hooks/useNow";
import { toLocalDateKey } from "@/lib/timeUtils";

/** Turns the stop alarm on for the taken trip when the rider's default is on,
 *  keeps an armed one on the live arrival, and turns it off if the train is
 *  cancelled or skips the rider's stop, whatever view is open. */
export function GetOffAlarmSync() {
  const { focusedTrip } = useStationSelection();
  if (!focusedTrip) return null;
  return <GetOffAlarmSyncInner key={focusedTripKey(focusedTrip)} focusedTrip={focusedTrip} />;
}

function GetOffAlarmSyncInner({ focusedTrip }: { focusedTrip: FocusedTrip }) {
  const { t, i18n } = useTranslation();
  const now = useNow(30_000) * 1000;
  const { live, lastUpdated, knownToRun } = useFocusedTripLive(focusedTrip, now);
  const stopsRunning = lastUpdated != null && !knownToRun;
  const armed = focusedTrip.getOffAlarm != null;
  const lead = armed ? armedLeadMinutes(focusedTrip) : loadExitAlarmLead();
  const timing = getOffAlarmTiming(focusedTrip, live, lead);
  const fireAt = timing?.fireAt ?? null;
  const arrivalAt = timing?.arrivalAt ?? null;
  const hasLiveArrival = live?.liveArrivalTime != null;
  const isLaterDay = focusedTrip.serviceDate > toLocalDateKey(new Date(now));

  useEffect(() => {
    if (armed && stopsRunning) void clearGetOffAlarm(focusedTrip);
  }, [focusedTrip, armed, stopsRunning]);

  useEffect(() => {
    if (fireAt == null || arrivalAt == null) return;
    const text = buildGetOffAlarmText(t, i18n.language, {
      toStation: focusedTrip.toStation,
      tripNumber: focusedTrip.tripNumber,
      arrivalAt,
    });
    if (!armed) {
      if (knownToRun) void autoArmGetOffAlarm(focusedTrip, fireAt, text, lead);
      return;
    }
    // On the day, only a live prediction moves the alarm: before the feed loads, or
    // while a late train drops out of it, falling back to the timetable would ring early.
    if (hasLiveArrival || isLaterDay) void rescheduleGetOffAlarm(focusedTrip, fireAt, text, lead);
  }, [
    focusedTrip,
    fireAt,
    arrivalAt,
    armed,
    lead,
    knownToRun,
    hasLiveArrival,
    isLaterDay,
    t,
    i18n.language,
  ]);

  return null;
}

import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useStationSelection } from "@/contexts/stationSelection";
import {
  focusedTripKey,
  isFocusedTripToday,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import {
  armedLeadMinutes,
  autoArmGetOffAlarm,
  buildGetOffAlarmText,
  getOffAlarmTiming,
  loadExitAlarmLead,
  rescheduleGetOffAlarm,
} from "@/lib/getOffAlarm";
import { isLegSkipped } from "@/lib/legSkip";
import { useFocusedTripLive } from "@/hooks/useFocusedTripLive";
import { useNow } from "@/hooks/useNow";

/** Turns the stop alarm on for today's trip when the rider's default is on,
 *  and keeps an armed one on the live arrival, whatever view is open. */
export function GetOffAlarmSync() {
  const { focusedTrip } = useStationSelection();
  if (!focusedTrip) return null;
  if (!focusedTrip.getOffAlarm && !isFocusedTripToday(focusedTrip, new Date())) {
    return null;
  }
  return <GetOffAlarmSyncInner key={focusedTripKey(focusedTrip)} focusedTrip={focusedTrip} />;
}

function GetOffAlarmSyncInner({ focusedTrip }: { focusedTrip: FocusedTrip }) {
  const { t, i18n } = useTranslation();
  const now = useNow(30_000) * 1000;
  const { live } = useFocusedTripLive(focusedTrip, now);
  const armed = focusedTrip.getOffAlarm != null;
  const lead = armed ? armedLeadMinutes(focusedTrip) : loadExitAlarmLead();
  const timing = getOffAlarmTiming(focusedTrip, live, lead);
  const fireAt = timing?.fireAt ?? null;
  const arrivalAt = timing?.arrivalAt ?? null;
  const hasLiveArrival = live?.liveArrivalTime != null;
  const runs =
    !live?.isCanceled &&
    !isLegSkipped(live, focusedTrip.fromStation, focusedTrip.toStation);

  useEffect(() => {
    if (fireAt == null || arrivalAt == null) return;
    const text = buildGetOffAlarmText(t, i18n.language, {
      toStation: focusedTrip.toStation,
      tripNumber: focusedTrip.tripNumber,
      arrivalAt,
    });
    if (!armed) {
      if (runs) void autoArmGetOffAlarm(focusedTrip, fireAt, text, lead);
      return;
    }
    // Only a live prediction moves the alarm: before the feed loads, or while a
    // late train drops out of it, falling back to the timetable would ring early.
    if (hasLiveArrival) void rescheduleGetOffAlarm(focusedTrip, fireAt, text);
  }, [focusedTrip, fireAt, arrivalAt, armed, lead, runs, hasLiveArrival, t, i18n.language]);

  return null;
}

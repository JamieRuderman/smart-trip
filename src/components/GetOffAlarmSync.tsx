import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useStationSelection } from "@/contexts/stationSelection";
import {
  focusedTripKey,
  isFocusedTripToday,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import {
  adoptMovedGetOffAlarm,
  armedLeadMinutes,
  autoArmGetOffAlarm,
  buildGetOffAlarmText,
  clearGetOffAlarm,
  getOffAlarmTiming,
  loadExitAlarmLead,
  rescheduleGetOffAlarm,
} from "@/lib/getOffAlarm";
import { isLegSkipped } from "@/lib/legSkip";
import { useFocusedTripLive } from "@/hooks/useFocusedTripLive";
import { useNow } from "@/hooks/useNow";

/** Turns the stop alarm on for today's trip when the rider's default is on,
 *  keeps an armed one on the live arrival, and turns it off if the train is
 *  cancelled or skips the rider's stop, whatever view is open. With the app
 *  suspended none of this runs: the push backend moves the alarm instead (see
 *  docs/live-activity-push.md), and this picks its time up on return. */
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
  const { live, lastUpdated } = useFocusedTripLive(focusedTrip, now);
  const feedAt = lastUpdated?.getTime() ?? null;
  const feedLoaded = feedAt != null;
  const armed = focusedTrip.getOffAlarm != null;
  const lead = armed ? armedLeadMinutes(focusedTrip) : loadExitAlarmLead();
  const timing = getOffAlarmTiming(focusedTrip, live, lead);
  const fireAt = timing?.fireAt ?? null;
  const arrivalAt = timing?.arrivalAt ?? null;
  const hasArrivalPrediction = live?.hasArrivalPrediction === true;
  const alarmId = focusedTrip.getOffAlarm?.alarmId;
  const runs =
    !live?.isCanceled &&
    !isLegSkipped(live, focusedTrip.fromStation, focusedTrip.toStation);

  useEffect(() => {
    if (armed && feedLoaded && !runs) void clearGetOffAlarm(focusedTrip);
  }, [focusedTrip, armed, feedLoaded, runs]);

  useEffect(() => {
    if (alarmId) void adoptMovedGetOffAlarm(focusedTrip);
  }, [focusedTrip, alarmId, now, feedAt]);

  useEffect(() => {
    if (fireAt == null || arrivalAt == null) return;
    const text = buildGetOffAlarmText(t, i18n.language, {
      toStation: focusedTrip.toStation,
      tripNumber: focusedTrip.tripNumber,
      arrivalAt,
    });
    if (!armed) {
      // Before the feed loads, a cancelled or skipped run looks like it runs.
      if (feedLoaded && runs) void autoArmGetOffAlarm(focusedTrip, fireAt, text, lead);
      return;
    }
    // Only a live prediction moves the alarm: before the feed loads, or while a
    // late train drops out of it, falling back to the timetable would ring early.
    // An on-time prediction counts, so the alarm moves back once a late train
    // has made the time up.
    if (hasArrivalPrediction && feedAt != null) {
      void rescheduleGetOffAlarm(focusedTrip, fireAt, text, lead, feedAt);
    }
  }, [
    focusedTrip,
    fireAt,
    arrivalAt,
    armed,
    lead,
    feedLoaded,
    feedAt,
    runs,
    hasArrivalPrediction,
    t,
    i18n.language,
  ]);

  return null;
}

import { useEffect, useState } from "react";
import { MapPinCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FocusedTrip } from "@/lib/focusedTrip";
import { useDeferredCommit } from "@/hooks/useDeferredCommit";
import {
  armedLeadMinutes,
  buildGetOffAlarmText,
  canScheduleGetOffAlarm,
  changeGetOffAlarmLead,
  clearGetOffAlarm,
  DEFAULT_EXIT_ALARM_LEAD_MINUTES,
  getOffAlarmTiming,
  loadExitAlarmLead,
  maxExitAlarmLead,
  saveExitAlarmLead,
  saveStopAlarmDefault,
  setGetOffAlarm,
} from "@/lib/getOffAlarm";
import { isReminderSupported } from "@/lib/notificationScheduler";
import { formatClockTime } from "@/lib/timeUtils";
import type { TripRealtimeStatus } from "@/types/gtfsRt";
import { BandSwitch } from "./ui/switch";
import { WheelPicker } from "./ui/wheel-picker";

interface GetOffAlarmControlProps {
  focusedTrip: FocusedTrip;
  live: TripRealtimeStatus | null;
  isCanceledOrSkipped: boolean;
  currentTime: Date;
  timeFormat: "12h" | "24h";
}

/** The exit train alarm, a row of the My Trip alerts card: a minutes-before-
 *  arrival wheel and an on/off switch. Renders nothing once it has rung or
 *  can't be set. */
export function GetOffAlarmControl({
  focusedTrip,
  live,
  isCanceledOrSkipped,
  currentTime,
  timeFormat,
}: GetOffAlarmControlProps) {
  const { t, i18n } = useTranslation();
  const [error, setError] = useState<null | "permission" | "schedule-failed">(null);
  const [pendingOn, setPendingOn] = useState<boolean | null>(null);

  const armed = focusedTrip.getOffAlarm;
  const armedLead = armed ? armedLeadMinutes(focusedTrip) : null;
  const [draftLead, setDraftLead] = useState(() => armedLead ?? loadExitAlarmLead());
  const leadChange = useDeferredCommit(700);

  useEffect(() => {
    if (armedLead != null) setDraftLead(armedLead);
  }, [armedLead]);

  const shortest = getOffAlarmTiming(focusedTrip, live, DEFAULT_EXIT_ALARM_LEAD_MINUTES);
  const now = currentTime.getTime();

  const canSet =
    shortest != null &&
    !isCanceledOrSkipped &&
    isReminderSupported() &&
    canScheduleGetOffAlarm(shortest.fireAt, now);
  if (armed ? armed.reminderAt <= now : !canSet) return null;
  const base = armed
    ? { fireAt: armed.reminderAt, lead: armedLead ?? DEFAULT_EXIT_ALARM_LEAD_MINUTES }
    : { fireAt: shortest!.fireAt, lead: DEFAULT_EXIT_ALARM_LEAD_MINUTES };
  const maxLead = maxExitAlarmLead(base.fireAt, base.lead, now);
  const lead = Math.min(draftLead, maxLead);
  const ringsAt = base.fireAt - (lead - base.lead) * 60_000;

  const report = (result: Awaited<ReturnType<typeof setGetOffAlarm>>) =>
    setError(result.ok || result.reason === "no-focus" ? null : result.reason);

  const onWheelChange = (value: number) => {
    setDraftLead(value);
    if (!armed) {
      saveExitAlarmLead(value);
      return;
    }
    const fallback = base.lead;
    leadChange.schedule(() => {
      void changeGetOffAlarmLead(focusedTrip, value).then((result) => {
        report(result);
        if (result.ok) saveExitAlarmLead(value);
        else if (result.reason !== "no-focus") setDraftLead(fallback);
      });
    });
  };

  const toggle = async (on: boolean) => {
    leadChange.cancel();
    saveStopAlarmDefault(on);
    setPendingOn(on);
    if (on) {
      const timing = getOffAlarmTiming(focusedTrip, live, lead);
      if (timing && canScheduleGetOffAlarm(timing.fireAt, Date.now())) {
        report(
          await setGetOffAlarm(
            focusedTrip,
            timing.fireAt,
            buildGetOffAlarmText(t, i18n.language, {
              toStation: focusedTrip.toStation,
              tripNumber: focusedTrip.tripNumber,
              arrivalAt: timing.arrivalAt,
            }),
            lead,
          ),
        );
      }
    } else {
      await clearGetOffAlarm(focusedTrip);
      setError(null);
    }
    setPendingOn(null);
  };

  return (
    <div>
      <div className="flex h-[52px] items-center gap-3 pl-3 pr-2">
        <MapPinCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold tabular-nums">
          {t("getOffAlarm.exitAt", {
            time: formatClockTime(ringsAt, timeFormat, i18n.language),
          })}
        </p>
        <WheelPicker
          min={DEFAULT_EXIT_ALARM_LEAD_MINUTES}
          max={maxLead}
          value={lead}
          onChange={onWheelChange}
          format={(count) => t("departureReminder.minutesValue", { count })}
          ariaLabel={t("getOffAlarm.minutesBeforeArrival")}
          className="w-[6.5rem]"
          rowHeight={26}
          height={52}
          neighborOffset={3}
          stepLabels={{
            previous: t("departureReminder.lessLead"),
            next: t("departureReminder.moreLead"),
          }}
        />
        <BandSwitch
          checked={pendingOn ?? armed != null}
          onCheckedChange={(on) => void toggle(on)}
          disabled={pendingOn != null}
          ariaLabel={t("getOffAlarm.label")}
        />
      </div>
      {error && (
        <p className="px-3 pb-2.5 text-xs text-white/90" role="alert">
          {t(
            error === "permission"
              ? "departureReminder.permissionDenied"
              : "departureReminder.scheduleFailed",
          )}
        </p>
      )}
    </div>
  );
}

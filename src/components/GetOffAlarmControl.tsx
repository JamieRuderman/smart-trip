import { useState } from "react";
import { MapPinCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FocusedTrip } from "@/lib/focusedTrip";
import {
  buildGetOffAlarmText,
  canScheduleGetOffAlarm,
  clearGetOffAlarm,
  getOffAlarmTiming,
  saveStopAlarmDefault,
  setGetOffAlarm,
} from "@/lib/getOffAlarm";
import { isReminderSupported } from "@/lib/notificationScheduler";
import { formatClockTime } from "@/lib/timeUtils";
import type { TripRealtimeStatus } from "@/types/gtfsRt";
import { BandSwitch } from "./ui/switch";

interface GetOffAlarmControlProps {
  focusedTrip: FocusedTrip;
  live: TripRealtimeStatus | null;
  isCanceledOrSkipped: boolean;
  currentTime: Date;
  timeFormat: "12h" | "24h";
}

/** The exit train alarm, a minute before arrival, a row of the My Trip alerts card.
 *  Renders nothing once it has rung or can't be set. */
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

  const timing = getOffAlarmTiming(focusedTrip, live);
  const armed = focusedTrip.getOffAlarm;
  const now = currentTime.getTime();

  const canSet =
    timing != null &&
    !isCanceledOrSkipped &&
    isReminderSupported() &&
    canScheduleGetOffAlarm(timing.fireAt, now);
  if (armed ? armed.reminderAt <= now : !canSet) return null;
  const ringsAt = armed?.reminderAt ?? timing!.fireAt;

  const toggle = async (on: boolean) => {
    saveStopAlarmDefault(on);
    setPendingOn(on);
    if (on) {
      if (timing && canScheduleGetOffAlarm(timing.fireAt, Date.now())) {
        const result = await setGetOffAlarm(
          focusedTrip,
          timing.fireAt,
          buildGetOffAlarmText(t, i18n.language, {
            toStation: focusedTrip.toStation,
            tripNumber: focusedTrip.tripNumber,
            arrivalAt: timing.arrivalAt,
          }),
        );
        setError(result.ok || result.reason === "no-focus" ? null : result.reason);
      }
    } else {
      await clearGetOffAlarm(focusedTrip);
      setError(null);
    }
    setPendingOn(null);
  };

  return (
    <div>
      <div className="flex min-h-11 items-center gap-3 pl-3 pr-2">
        <MapPinCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">
          {t("getOffAlarm.label")}
        </p>
        <span className="text-xs text-white/80 tabular-nums">
          {formatClockTime(ringsAt, timeFormat, i18n.language)}
        </span>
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

import { useCallback, useEffect, useState } from "react";
import { AlarmClock, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FocusedTrip } from "@/lib/focusedTrip";
import { alarmMayRingLate, openExactTimingSettings } from "@/lib/native/leaveAlarm";
import { useAppForegroundRefresh } from "@/hooks/useAppForegroundRefresh";

/** A row of the My Trip alerts card, on Android while an armed alarm can ring
 *  late because the rider hasn't allowed Alarms & reminders. */
export function ExactAlarmHint({ focusedTrip }: { focusedTrip: FocusedTrip }) {
  const { t } = useTranslation();
  const [late, setLate] = useState(false);
  const hasAlarm =
    (focusedTrip.reminder?.alarmId != null && focusedTrip.reminder.firedAt == null) ||
    focusedTrip.getOffAlarm?.alarmId != null;

  const recheck = useCallback(async () => {
    setLate(hasAlarm && (await alarmMayRingLate()));
  }, [hasAlarm]);

  useEffect(() => {
    void recheck();
  }, [recheck]);
  useAppForegroundRefresh(recheck, { minIntervalMs: 0 });

  if (!late) return null;
  return (
    <button
      type="button"
      onClick={() => void openExactTimingSettings()}
      className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-xs"
    >
      <AlarmClock className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1">
        {t("exactAlarms.mayRingLate")}{" "}
        <span className="font-semibold underline">{t("exactAlarms.allow")}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
    </button>
  );
}

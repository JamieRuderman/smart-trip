import { useCallback, useEffect, useState } from "react";
import { AlarmClock, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { FocusedTrip } from "@/lib/focusedTrip";
import { logger } from "@/lib/logger";
import { alarmMayRingLate, openExactTimingSettings } from "@/lib/native/leaveAlarm";
import { useAppForegroundRefresh } from "@/hooks/useAppForegroundRefresh";

const ASKED_KEY = "smart-train-exact-alarms-asked";

function loadAsked(): boolean {
  try {
    return localStorage.getItem(ASKED_KEY) != null;
  } catch (error) {
    logger.warn("Failed to read the exact alarm ask", error);
    return true;
  }
}

function saveAsked(): void {
  try {
    localStorage.setItem(ASKED_KEY, "1");
  } catch (error) {
    logger.warn("Failed to record the exact alarm ask", error);
  }
}

/** On Android while an armed alarm can ring late because the rider hasn't
 *  allowed Alarms & reminders: asks for it once ever, then stays as a row of the
 *  My Trip alerts card. */
export function ExactAlarmHint({ focusedTrip }: { focusedTrip: FocusedTrip }) {
  const { t } = useTranslation();
  const [late, setLate] = useState(false);
  const [asked, setAsked] = useState(loadAsked);
  const { reminder, getOffAlarm } = focusedTrip;
  const hasAlarm =
    (reminder?.alarmId != null && reminder.firedAt == null) ||
    (getOffAlarm?.alarmId != null && getOffAlarm.reminderAt > Date.now());

  const recheck = useCallback(async () => {
    setLate(hasAlarm && (await alarmMayRingLate()));
  }, [hasAlarm]);

  useEffect(() => {
    void recheck();
  }, [recheck]);
  useAppForegroundRefresh(recheck, { minIntervalMs: 0 });

  const showRow = hasAlarm && late;
  const showAsk = showRow && !asked;
  // Saved when shown, not when answered: Android's back button leaves the page
  // without closing the dialog, and the ask came back on every visit.
  useEffect(() => {
    if (showAsk) saveAsked();
  }, [showAsk]);
  const closeAsk = () => setAsked(true);

  if (!showRow) return null;
  return (
    <>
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
      {showAsk && (
        <ConfirmDialog
          title={t("exactAlarms.askTitle")}
          description={t("exactAlarms.askBody")}
          secondaryLabel={t("exactAlarms.notNow")}
          onSecondary={closeAsk}
          primaryLabel={t("exactAlarms.openSettings")}
          onPrimary={() => {
            closeAsk();
            void openExactTimingSettings();
          }}
          onDismiss={closeAsk}
        />
      )}
    </>
  );
}

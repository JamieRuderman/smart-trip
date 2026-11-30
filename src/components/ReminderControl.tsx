import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BellRing } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useStationSelection } from "@/contexts/stationSelection";
import { useDeferredCommit } from "@/hooks/useDeferredCommit";
import {
  focusedBoardingInstant,
  loadFocusedTrip,
  sameFocusIdentity,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import { isReminderSupported } from "@/lib/notificationScheduler";
import { MIN_LEAD_MINUTES, reminderLeadRange } from "@/lib/reminderLead";
import { buildReminderText } from "@/lib/reminderText";
import { formatClockTime } from "@/lib/timeUtils";
import type { ProcessedTrip } from "@/lib/scheduleUtils";
import type { TripRealtimeStatus } from "@/types/gtfsRt";
import { BandSwitch } from "./ui/switch";
import { WheelPicker } from "./ui/wheel-picker";
import { WalkIcon } from "./icons/WalkIcon";

const DEFAULT_LEAD_MINUTES = 15;
const CLOSE_TO_DEPARTURE_MINUTES = 3;

interface ReminderControlProps {
  focusedTrip: FocusedTrip;
  trip: ProcessedTrip;
  live: TripRealtimeStatus | null;
  /** Minutes until the (live-aware) departure; negative once departed. */
  minutesUntil: number;
  isCanceledOrSkipped: boolean;
  /** The run is on a later day — its countdown is day-relative, not live. */
  isFutureService: boolean;
  currentTime: Date;
  timeFormat: "12h" | "24h";
}

type ReminderError = null | "permission" | "schedule-failed";

/**
 * The focused trip's leave reminder, a row of the My Trip alerts card: a minute
 * wheel and an on/off switch. Renders nothing when no reminder applies.
 */
export function ReminderControl({
  focusedTrip,
  trip,
  live,
  minutesUntil,
  isCanceledOrSkipped,
  isFutureService,
  currentTime,
  timeFormat,
}: ReminderControlProps) {
  const { t, i18n } = useTranslation();
  const { setReminder } = useStationSelection();

  const departureAt = useMemo(
    () => focusedBoardingInstant(focusedTrip, live?.liveDepartureTime),
    [focusedTrip, live?.liveDepartureTime]
  );
  const byFerry = trip.inboundFerry != null;
  const { maxLeadMinutes, tooLate } = reminderLeadRange(
    departureAt ?? 0,
    currentTime.getTime()
  );

  const reminder = focusedTrip.reminder;
  const reminderFired = reminder?.firedAt != null;
  const storedLead = reminder && !reminderFired ? reminder.leadMinutes : null;
  const isSet = storedLead != null;

  const [draftLead, setDraftLead] = useState(storedLead ?? DEFAULT_LEAD_MINUTES);
  const [pendingOn, setPendingOn] = useState<boolean | null>(null);
  const [error, setError] = useState<ReminderError>(null);

  useEffect(() => {
    if (storedLead != null) setDraftLead(storedLead);
  }, [storedLead]);

  const commit = useCallback(
    async (pickedLead: number | null) => {
      if (departureAt == null) return;
      // setReminder acts on whatever trip is focused now; a deferred wheel
      // change outliving a train switch would arm the new one at this one's time.
      if (!sameFocusIdentity(loadFocusedTrip(), focusedTrip)) return;
      // The minute clock can be ~60s stale, which would put the max lead's alarm at "now".
      const range = reminderLeadRange(departureAt, Date.now());
      if (pickedLead != null && range.tooLate) return;
      const lead =
        pickedLead == null ? null : Math.min(pickedLead, range.maxLeadMinutes);
      const text = buildReminderText(t, i18n.language, {
        leadMinutes: lead ?? 0,
        departureAt,
        fromStation: focusedTrip.fromStation,
        tripNumber: focusedTrip.tripNumber,
        byFerry,
        timeFormat,
      });
      const result = await setReminder(lead, departureAt, text);
      if (result.ok === false && result.reason !== "no-focus") {
        setError(
          result.reason === "permission" ? "permission" : "schedule-failed"
        );
      } else {
        setError(null);
      }
    },
    [
      byFerry,
      departureAt,
      focusedTrip,
      i18n.language,
      setReminder,
      t,
      timeFormat,
    ]
  );

  const leadChange = useDeferredCommit(700);
  // A wheel change still scheduling would re-save the reminder after a switch-off
  // cleared it, leaving its new alarm armed; run commits one at a time.
  const commitQueue = useRef<Promise<unknown>>(Promise.resolve());
  const enqueueCommit = (pickedLead: number | null) => {
    const task = () => commit(pickedLead);
    const run = commitQueue.current.then(task, task);
    commitQueue.current = run.catch(() => undefined);
    return run;
  };

  const onWheelChange = (value: number) => {
    setDraftLead(value);
    if (isSet) leadChange.schedule(() => void enqueueCommit(value));
  };

  const toggle = async (on: boolean) => {
    leadChange.cancel();
    setPendingOn(on);
    await enqueueCommit(on ? draftLead : null);
    setPendingOn(null);
  };

  const canSetReminder =
    departureAt != null &&
    !isCanceledOrSkipped &&
    isReminderSupported() &&
    !tooLate &&
    (isFutureService || minutesUntil >= 2);

  if (reminderFired && !isCanceledOrSkipped && !isFutureService && minutesUntil >= 0) {
    return (
      <div className="flex min-h-11 items-center gap-3 px-3 text-sm font-semibold">
        <WalkIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{t("departureReminder.timeToLeave")}</span>
      </div>
    );
  }
  if (departureAt == null || (!isSet && !canSetReminder)) return null;

  const ceiling = Math.max(MIN_LEAD_MINUTES, maxLeadMinutes, storedLead ?? 0);
  const lead = Math.min(draftLead, ceiling);
  const alarmAt = departureAt - lead * 60_000;
  const minutes = (count: number) =>
    t("departureReminder.minutesValue", { count });

  const errorMessage =
    error === "permission"
      ? t("departureReminder.permissionDenied")
      : error === "schedule-failed"
      ? t("departureReminder.scheduleFailed")
      : null;

  return (
    <div>
      <div className="flex h-[52px] items-center gap-3 pl-3 pr-2">
        <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold tabular-nums">
          {t("departureReminder.leaveAt", {
            time: formatClockTime(alarmAt, timeFormat, i18n.language),
          })}
        </p>
        <WheelPicker
          min={MIN_LEAD_MINUTES}
          max={ceiling}
          value={lead}
          onChange={onWheelChange}
          format={minutes}
          ariaLabel={t("departureReminder.minutesBeforeDeparture")}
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
          checked={pendingOn ?? isSet}
          onCheckedChange={(on) => void toggle(on)}
          disabled={pendingOn != null}
          ariaLabel={t("departureReminder.remindMeToLeave")}
        />
      </div>
      {(lead <= CLOSE_TO_DEPARTURE_MINUTES || errorMessage) && (
        <div className="space-y-1 px-3 pb-2.5">
          {lead <= CLOSE_TO_DEPARTURE_MINUTES && (
            <p className="text-xs text-white/90">
              {t(
                byFerry
                  ? "departureReminder.ferryWarningBody"
                  : "departureReminder.warningBody",
                { count: lead }
              )}
            </p>
          )}
          {errorMessage && (
            <p className="text-xs text-white/90" role="alert">
              {errorMessage}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

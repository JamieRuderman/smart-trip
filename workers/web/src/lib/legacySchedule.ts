import type { SchedulePayload } from "../../../../src/data/scheduleData.js";
import type { DayService, FerryConnection, ServiceCalendar } from "../../../../src/types/smartSchedule.js";

export type PublishedSchedule = SchedulePayload & {
  scheduleOverrides?: Record<string, "weekday" | "weekend">;
};

const APP_ORIGINS = new Set(["capacitor://localhost", "https://localhost"]);

/** App builds through 1.17.0, which read `scheduleOverrides`. Later builds read
 *  `serviceCalendars` and say so with `?calendars=1`. */
export function isLegacyApp(request: Request): boolean {
  return (
    APP_ORIGINS.has(request.headers.get("origin") ?? "") &&
    !new URL(request.url).searchParams.has("calendars")
  );
}

const pacificDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function serviceOn(calendar: ServiceCalendar, date: string): DayService {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return calendar[date] ?? (day === 0 || day === 6 ? "weekend" : "weekday");
}

/**
 * The schedule as legacy apps must see it on `now`'s Pacific date. They know
 * only a weekday and a weekend timetable, one of which every date runs, and
 * pair ferries by the train's.
 *
 * On a day without trains, today becomes a weekday with an empty timetable. The
 * weekend one stays whole because the apps cache this for offline use, and both
 * Dec 25, 2026 and Jan 1, 2027 are followed by a weekend.
 */
export function legacyScheduleFor(schedule: PublishedSchedule, now: Date): PublishedSchedule {
  const calendars = schedule.serviceCalendars;
  if (!calendars) return schedule;
  const date = pacificDate.format(now);
  const smart = serviceOn(calendars.smart, date);
  const ferry = serviceOn(calendars.ferry, date);
  if (smart === ferry && smart !== "none") return schedule;

  const { trainSchedules, ferrySchedules } = schedule;
  const shownAs = smart === "none" ? "weekday" : smart;
  const outbound: FerryConnection[] = ferry === "none" ? [] : ferrySchedules[`${ferry}Ferries`];
  const inbound: FerryConnection[] = ferry === "none" ? [] : ferrySchedules[`${ferry}InboundFerries`];
  return {
    ...schedule,
    trainSchedules:
      smart === "none"
        ? { ...trainSchedules, weekday: { southbound: [], northbound: [] } }
        : trainSchedules,
    ferrySchedules: {
      ...ferrySchedules,
      [`${shownAs}Ferries`]: outbound,
      [`${shownAs}InboundFerries`]: inbound,
    },
    scheduleOverrides: { ...schedule.scheduleOverrides, [date]: shownAs },
  };
}

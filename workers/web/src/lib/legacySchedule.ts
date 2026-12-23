import type { SchedulePayload } from "../../../../src/data/scheduleData.js";
import { agencyDateKey } from "../../../../src/lib/timeUtils.js";
import type { DayService, FerryConnection, ServiceCalendar } from "../../../../src/types/smartSchedule.js";

type Timetable = "weekday" | "weekend";

export type PublishedSchedule = SchedulePayload & {
  scheduleOverrides?: Record<string, Timetable>;
};

/** App builds through 1.17.0, which read `scheduleOverrides`. Later builds read
 *  `serviceCalendars` and say so with `?calendars=1`. The apps fetch this from
 *  another origin; the website's own fetch sends no Origin header. */
export function isLegacyApp(request: Request): boolean {
  return (
    request.headers.has("origin") && !new URL(request.url).searchParams.has("calendars")
  );
}

function serviceOn(calendar: ServiceCalendar, date: string): DayService {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return calendar[date] ?? (day === 0 || day === 6 ? "weekend" : "weekday");
}

function nextDateRunning(calendar: ServiceCalendar, timetable: Timetable, from: string): string {
  const day = new Date(`${from}T12:00:00Z`);
  for (let i = 0; i < 14; i++) {
    const date = day.toISOString().slice(0, 10);
    if (serviceOn(calendar, date) === timetable) return date;
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return from;
}

/** Legacy apps run one of two timetables every day, so a day without trains
 *  becomes an empty weekday: they keep this offline, and a weekend follows both
 *  Dec 25, 2026 and Jan 1, 2027. */
export function legacyScheduleFor(schedule: PublishedSchedule, now: Date): PublishedSchedule {
  const { serviceCalendars: calendars, trainSchedules, ferrySchedules } = schedule;
  if (!calendars) return schedule;
  const today = agencyDateKey(now);
  const closed = serviceOn(calendars.smart, today) === "none";

  // Legacy apps pair each timetable's trains with the same timetable's ferries.
  const ferriesFor = (timetable: Timetable): [FerryConnection[], FerryConnection[]] => {
    const date =
      closed && timetable === "weekday"
        ? today
        : nextDateRunning(calendars.smart, timetable, today);
    const service = serviceOn(calendars.ferry, date);
    return service === "none"
      ? [[], []]
      : [ferrySchedules[`${service}Ferries`], ferrySchedules[`${service}InboundFerries`]];
  };
  const [weekdayFerries, weekdayInboundFerries] = ferriesFor("weekday");
  const [weekendFerries, weekendInboundFerries] = ferriesFor("weekend");

  return {
    ...schedule,
    ferrySchedules: { weekdayFerries, weekdayInboundFerries, weekendFerries, weekendInboundFerries },
    ...(closed && {
      trainSchedules: { ...trainSchedules, weekday: { southbound: [], northbound: [] } },
      scheduleOverrides: { ...schedule.scheduleOverrides, [today]: "weekday" as const },
    }),
  };
}

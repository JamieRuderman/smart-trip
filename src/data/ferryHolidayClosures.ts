import type { ServiceCalendar } from "@/types/smartSchedule";

// Golden Gate Ferry's published holiday calendar covers these dates even
// when the GTFS snapshot ends earlier.
// https://www.goldengate.org/ferry/riding-the-ferry/holiday-calendar/
export const publishedFerryClosures: ServiceCalendar = {
  "2026-12-25": "none",
  "2027-01-01": "none",
};

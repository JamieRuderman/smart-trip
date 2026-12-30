import type { FerryAlert } from "@/types/ferryAlerts";

/** The alerts covering `serviceDate` ("YYYY-MM-DD"), those ending soonest first
 *  so a one-day disruption leads a standing notice. */
export function ferryAlertsOn(alerts: FerryAlert[], serviceDate: string): FerryAlert[] {
  const lastDay = (alert: FerryAlert) => alert.endDate ?? "9999-12-31";
  return alerts
    .filter((alert) => alert.startDate <= serviceDate && serviceDate <= lastDay(alert))
    .sort((a, b) => lastDay(a).localeCompare(lastDay(b)));
}

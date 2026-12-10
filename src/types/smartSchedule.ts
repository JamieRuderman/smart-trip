// Station list, count, and zone numbers are generated from the SMART GTFS
// feed (parent stops + platform zone_ids) by scripts/updateTransitFeeds.ts.
import { STATION_COUNT, type Station } from "@/data/generated/stations.generated";
export { STATION_COUNT, type Station };

// Fare-related types
export type FareType = 
  | "adult"
  | "youth" 
  | "senior"
  | "disabled"
  | "clipper-start";

export type PaymentMethod = "clipper" | "eticket";

export interface FareInfo {
  fareType: FareType;
  paymentMethod: PaymentMethod;
  zones: number;
  /** The whole one-way fare, the ferry included when the trip rides it. */
  price: number;
  /** The SMART train's part of `price`. */
  trainPrice: number;
  /** The Larkspur ferry's part of `price`, or null when the trip doesn't ride it. */
  ferryPrice: number | null;
  description: string;
}

export interface StationZone {
  station: Station;
  zone: number;
}

export interface FerryConnection {
  depart: string;
  arrive: string;
  /** Ferry Building gate letter at the SF end, e.g. "C". Absent from schedule
   *  payloads cached before the transform emitted it. */
  sfGate?: string;
}

// Helper type for a tuple of N strings
export type TupleOf<
  T,
  N extends number,
  R extends T[] = []
> = R["length"] extends N ? R : TupleOf<T, N, [T, ...R]>;

export interface TrainTrip {
  trip: number;
  /** GTFS `trip_id`. Absent from schedule payloads fetched and cached before
   *  the transform emitted it. */
  tripId?: string;
  times: TupleOf<string, typeof STATION_COUNT>;
}

export interface TrainSchedule {
  southbound: TrainTrip[];
  northbound: TrainTrip[];
}

/** The timetable an agency runs on a date, or "none" when it doesn't run. */
export type DayService = "weekday" | "weekend" | "none";

/** "YYYY-MM-DD" → that day's service, for dates that differ from the natural
 *  day of the week. */
export type ServiceCalendar = Record<string, DayService>;

export interface ServiceCalendars {
  smart: ServiceCalendar;
  ferry: ServiceCalendar;
}

// Service alerts
export type AlertSeverity = "info" | "warning" | "critical";

export interface ServiceAlertData {
  id: string;
  fingerprint: string;
  message?: string;
  title?: string;
  severity?: AlertSeverity;
  startsAt?: string; // ISO date string (YYYY-MM-DD or full ISO)
  endsAt?: string; // ISO date string
  sourceUpdatedAt?: string; // ISO date string from feed timestamp
  active?: boolean; // explicit switch to enable/disable
}

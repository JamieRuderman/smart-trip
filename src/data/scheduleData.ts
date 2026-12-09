import { trainSchedules, type ScheduleType } from "@/data/trainSchedules";
import {
  weekdayFerries,
  weekendFerries,
  weekdayInboundFerries,
  weekendInboundFerries,
} from "@/data/ferrySchedule";
import serviceCalendars from "@/data/serviceCalendars";
import { SCHEDULE_GENERATED_AT } from "@/data/scheduleMeta";
import type {
  FerryConnection,
  ServiceCalendar,
  ServiceCalendars,
  TrainSchedule,
} from "@/types/smartSchedule";

export type FerrySchedules = {
  weekdayFerries: FerryConnection[];
  weekendFerries: FerryConnection[];
  weekdayInboundFerries: FerryConnection[];
  weekendInboundFerries: FerryConnection[];
};

/**
 * SMART's calendar for app builds that predate `serviceCalendars`, with a
 * no-service day as "weekend". This build ignores it.
 */
export type ScheduleOverrides = Record<string, ScheduleType>;

export type SchedulePayload = {
  trainSchedules: Record<ScheduleType, TrainSchedule>;
  ferrySchedules: FerrySchedules;
  scheduleOverrides?: ScheduleOverrides;
  serviceCalendars?: ServiceCalendars;
  generatedAt?: string;
};

export const bundledSchedulePayload: SchedulePayload = {
  trainSchedules,
  ferrySchedules: {
    weekdayFerries,
    weekendFerries,
    weekdayInboundFerries,
    weekendInboundFerries,
  },
  serviceCalendars,
  // Build-time stamp (the feed's fetchedAt) so a genuine offline cold-launch —
  // before any remote or cached payload loads — still reports a real timestamp
  // instead of the "Schedule timestamp unavailable" fallback.
  generatedAt: SCHEDULE_GENERATED_AT,
};

function isDateMap(
  value: unknown,
  allowed: readonly string[],
): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every((v) => allowed.includes(v as string));
}

function isValidScheduleOverrides(value: unknown): value is ScheduleOverrides {
  return isDateMap(value, ["weekday", "weekend"]);
}

function isServiceCalendar(value: unknown): value is ServiceCalendar {
  return isDateMap(value, ["weekday", "weekend", "none"]);
}

function isValidServiceCalendars(value: unknown): value is ServiceCalendars {
  if (!value || typeof value !== "object") return false;
  const calendars = value as ServiceCalendars;
  return isServiceCalendar(calendars.smart) && isServiceCalendar(calendars.ferry);
}

export function isSchedulePayload(value: unknown): value is SchedulePayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as SchedulePayload;
  const train = payload.trainSchedules;
  const ferry = payload.ferrySchedules;
  const baseValid = Boolean(
    train &&
      train.weekday &&
      train.weekend &&
      ferry &&
      Array.isArray(ferry.weekdayFerries) &&
      Array.isArray(ferry.weekendFerries) &&
      Array.isArray(ferry.weekdayInboundFerries) &&
      Array.isArray(ferry.weekendInboundFerries)
  );
  if (!baseValid) return false;
  // Calendars are optional, but if present every value must be a valid type.
  if (
    payload.scheduleOverrides !== undefined &&
    !isValidScheduleOverrides(payload.scheduleOverrides)
  ) {
    return false;
  }
  if (
    payload.serviceCalendars !== undefined &&
    !isValidServiceCalendars(payload.serviceCalendars)
  ) {
    return false;
  }
  return true;
}

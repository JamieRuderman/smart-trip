import { afterEach, describe, expect, it, vi } from "vitest";

import {
  adjacentFerry,
  ferryScheduleFor,
  ferryScheduleOn,
  findFullCorridorTrip,
  futureServiceDate,
  getFilteredTrips,
  getNextFerryDeparture,
  getScheduleMeta,
  getTodayScheduleType,
  inboundFerryTrain,
  setScheduleData,
  smartScheduleOn,
  upcomingFerries,
} from "@/lib/scheduleUtils";
import { bundledSchedulePayload, type SchedulePayload } from "@/data/scheduleData";
import { reconstructFocusedTrip } from "@/lib/focusedTrip";
import { parseTimeToMinutes } from "@/lib/timeUtils";
import type { FerryConnection } from "@/types/smartSchedule";

// The official 2026 holiday calendars (issue #182), as the bundled data the
// app ships with — the schedule an offline cold launch runs on.
const calendars = vi.hoisted(() => ({
  smart: {
    "2026-12-24": "weekend",
    "2026-12-25": "none",
    "2026-12-31": "weekend",
    "2027-01-01": "none",
  },
  ferry: {
    "2026-12-25": "none",
    "2027-01-01": "none",
  },
}));
vi.mock("@/data/serviceCalendars", () => ({
  default: calendars,
  serviceCalendars: calendars,
}));

const DEC_24 = new Date(2026, 11, 24, 9, 0);
const DEC_25 = new Date(2026, 11, 25, 9, 0);
const DEC_30 = new Date(2026, 11, 30, 9, 0);
const DEC_31 = new Date(2026, 11, 31, 9, 0);
const JAN_1 = new Date(2027, 0, 1, 9, 0);

const { weekdayFerries, weekdayInboundFerries, weekendFerries } =
  bundledSchedulePayload.ferrySchedules;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** The first run leaving at or after `time`. */
const firstFerryFrom = (ferries: FerryConnection[], time: string) =>
  ferries.find((f) => parseTimeToMinutes(f.depart) >= parseTimeToMinutes(time));

function expectHolidaySchedules() {
  expect(
    [DEC_24, DEC_25, DEC_30, DEC_31, JAN_1].map((d) => [
      smartScheduleOn(d),
      ferryScheduleOn(d),
    ]),
  ).toEqual([
    ["weekend", "weekday"],
    [null, null],
    ["weekday", "weekday"],
    ["weekend", "weekday"],
    [null, null],
  ]);
}

afterEach(() => {
  vi.useRealTimers();
  setScheduleData(bundledSchedulePayload, "bundled");
});

describe("holiday calendars", () => {
  it("resolve each agency independently from the bundled data", () => {
    expect(getScheduleMeta().source).toBe("bundled");
    expectHolidaySchedules();
  });

  it("survive an offline cached payload that predates them", () => {
    setScheduleData(
      {
        trainSchedules: bundledSchedulePayload.trainSchedules,
        ferrySchedules: bundledSchedulePayload.ferrySchedules,
        scheduleOverrides: { "2026-12-25": "weekend", "2027-01-01": "weekend" },
      } as SchedulePayload,
      "cached",
    );
    expectHolidaySchedules();
  });

  it("come from a refreshed payload that carries them", () => {
    setScheduleData(
      {
        ...bundledSchedulePayload,
        serviceCalendars: { smart: {}, ferry: { "2026-12-30": "none" } },
      },
      "remote",
    );
    expect(smartScheduleOn(DEC_25)).toBe("weekday");
    expect(ferryScheduleOn(DEC_30)).toBeNull();
    expect(ferryScheduleOn(DEC_25)).toBeNull();
    expect(ferryScheduleOn(JAN_1)).toBeNull();
  });
});

describe("rail-only trips on the holidays", () => {
  it("show no departures on Dec 25 or Jan 1, only the next day's", () => {
    expect(futureServiceDate(DEC_25, "weekend")).toBe("2026-12-26");
    expect(futureServiceDate(DEC_25, "weekday")).toBe("2026-12-28");
    expect(futureServiceDate(JAN_1, "weekend")).toBe("2027-01-02");
    expect(futureServiceDate(JAN_1, "weekday")).toBe("2027-01-04");
    expect(getTodayScheduleType(DEC_25)).toBe("weekend");
    expect(getTodayScheduleType(JAN_1)).toBe("weekend");
  });

  it("run the weekend timetable on Dec 24 and 31 and weekdays on Dec 30", () => {
    expect(futureServiceDate(DEC_24, "weekend")).toBeNull();
    expect(futureServiceDate(DEC_24, "weekday")).toBe("2026-12-28");
    expect(futureServiceDate(DEC_31, "weekend")).toBeNull();
    expect(futureServiceDate(DEC_30, "weekday")).toBeNull();
    expect(getTodayScheduleType(DEC_30)).toBe("weekday");
  });

  it("do not reconstruct a trip saved before its service day was canceled", () => {
    const [trip] = getFilteredTrips("Windsor", "Larkspur", "weekend");
    for (const serviceDate of ["2026-12-25", "2027-01-01"]) {
      expect(reconstructFocusedTrip({
        fromStation: trip.fromStation,
        toStation: trip.toStation,
        tripNumber: trip.trip,
        scheduleType: "weekend",
        serviceDate,
      })).toBeNull();
    }
  });

  it("match no live train on a shutdown day", () => {
    const [first] = getFilteredTrips("Windsor", "Larkspur", "weekend");
    vi.useFakeTimers();
    vi.setSystemTime(DEC_24);
    expect(findFullCorridorTrip(0, first.times[0], first.trip)?.trip).toBe(first.trip);
    vi.setSystemTime(DEC_25);
    expect(findFullCorridorTrip(0, first.times[0], first.trip)).toBeNull();
  });
});

describe("SF ferry connections on the holidays", () => {
  it("meet weekend trains with weekday ferries on Dec 24 and 31", () => {
    for (const day of [DEC_24, DEC_31]) {
      expect(ferryScheduleFor(day, "weekend")).toBe("weekday");
      const toSf = getFilteredTrips(
        "Petaluma Downtown",
        "Larkspur",
        "weekend",
        true,
        ferryScheduleFor(day, "weekend"),
      );
      expect(toSf.length).toBeGreaterThan(0);
      for (const trip of toSf) {
        expect(trip.outboundFerry).toEqual(firstFerryFrom(weekdayFerries, trip.arrivalTime));
      }
      expect(toSf).not.toEqual(getFilteredTrips("Petaluma Downtown", "Larkspur", "weekend", true, "weekend"));
    }
  });

  it("meet trains from SF with weekday ferries on Dec 24", () => {
    const fromSf = getFilteredTrips("Larkspur", "Windsor", "weekend", true, "weekday");
    expect(fromSf.length).toBeGreaterThan(0);
    for (const trip of fromSf) {
      expect(weekdayInboundFerries).toContainEqual(trip.inboundFerry);
    }
    const ferry = fromSf[0].inboundFerry!;
    expect(inboundFerryTrain(ferry, "weekend", ferryScheduleOn(DEC_24))?.trip).toBe(
      fromSf[0].trip,
    );
  });

  it("run the weekday ferry timetable on Dec 24, 30 and 31", () => {
    for (const day of [DEC_24, DEC_30, DEC_31]) {
      expect(upcomingFerries(startOfDay(day))).toEqual(weekdayFerries);
      expect(upcomingFerries(startOfDay(day), true)).toEqual(weekdayInboundFerries);
    }
    expect(weekdayFerries).not.toEqual(weekendFerries);
  });

  it("have no ferries on Dec 25 or Jan 1", () => {
    for (const day of [DEC_25, JAN_1]) {
      const early = startOfDay(day);
      expect(upcomingFerries(early)).toEqual([]);
      expect(upcomingFerries(early, true)).toEqual([]);
      expect(getNextFerryDeparture(early)).toBeNull();
      const ferrySchedule = ferryScheduleOn(day);
      expect(ferrySchedule).toBeNull();
      expect(getFilteredTrips("Petaluma Downtown", "Larkspur", "weekend", true, ferrySchedule)).toEqual([]);
      expect(getFilteredTrips("Larkspur", "Windsor", "weekend", true, ferrySchedule)).toEqual([]);
      expect(adjacentFerry(weekdayFerries[0], false, ferrySchedule)).toBeNull();
    }
  });
});

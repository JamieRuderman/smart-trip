import { afterEach, describe, expect, it, vi } from "vitest";

import {
  adjacentFerry,
  calculateFare,
  ferryTransfer,
  futureServiceDate,
  getAllFareOptions,
  getFilteredTrips,
  getFirstInProgressTripIndex,
  getNextFerryDeparture,
  getNextTripIndex,
  getScheduleMeta,
  getTodayScheduleType,
  inboundFerryTrain,
  scheduleSwitchOffer,
  setScheduleData,
  type ProcessedTrip,
} from "@/lib/scheduleUtils";
import {
  bundledSchedulePayload,
  isSchedulePayload,
  type SchedulePayload,
} from "@/data/scheduleData";
import type { TripRealtimeStatus } from "@/types/gtfsRt";
import type { FareType } from "@/types/smartSchedule";
import { parseTimeToMinutes } from "@/lib/timeUtils";

/** Minimal ProcessedTrip — these helpers only read departure/arrival times. */
function trip(departureTime: string, arrivalTime: string): ProcessedTrip {
  return { departureTime, arrivalTime } as ProcessedTrip;
}

describe("getNextTripIndex", () => {
  // 2026-06-18 09:00 local (TZ pinned to Pacific in setup).
  const now = new Date(2026, 5, 18, 9, 0);
  const trips = [
    trip("08:00", "08:45"),
    trip("08:30", "09:15"),
    trip("09:30", "10:15"),
    trip("10:00", "10:45"),
  ];

  it("returns the first trip that has not yet departed", () => {
    expect(getNextTripIndex(trips, now)).toBe(2); // 09:30 is the next departure
  });

  it("returns -1 when every trip has already departed", () => {
    const allPast = new Date(2026, 5, 18, 23, 0);
    expect(getNextTripIndex(trips, allPast)).toBe(-1);
  });

  it("returns 0 before the first departure", () => {
    const early = new Date(2026, 5, 18, 6, 0);
    expect(getNextTripIndex(trips, early)).toBe(0);
  });

  it("keeps a delayed trip as next past its scheduled slot until its live departure", () => {
    // 08:30 trip delayed to 09:10 — at 09:00 it has NOT departed yet, so it
    // (index 1), not the 09:30 trip, is next.
    const live = new Map([
      ["08:30", { liveDepartureTime: "09:10" } as TripRealtimeStatus],
    ]);
    expect(getNextTripIndex(trips, now, live)).toBe(1);
  });
});

describe("trips that start or end with the SF ferry", () => {
  const ferry = (depart: string, arrive: string) => ({ depart, arrive });
  // 09:00 local.
  const now = new Date(2026, 5, 18, 9, 0);

  it("judges a trip from SF departed once its ferry has left", () => {
    const trips = [
      { departureTime: "09:20", arrivalTime: "10:00", inboundFerry: ferry("08:40", "09:15") },
      { departureTime: "10:20", arrivalTime: "11:00", inboundFerry: ferry("09:40", "10:15") },
    ] as ProcessedTrip[];
    expect(getNextTripIndex(trips, now)).toBe(1);
    expect(getFirstInProgressTripIndex(trips, now)).toBe(0);
  });

  it("keeps a trip to SF in progress until its ferry arrives", () => {
    const trips = [
      { departureTime: "08:00", arrivalTime: "08:45", outboundFerry: ferry("08:50", "09:25") },
    ] as ProcessedTrip[];
    expect(getFirstInProgressTripIndex(trips, now)).toBe(0);
  });

  it("times the Larkspur transfer against the train's live time", () => {
    const toSf = { departureTime: "08:00", arrivalTime: "08:45", outboundFerry: ferry("09:00", "09:35") };
    const fromSf = { departureTime: "09:22", arrivalTime: "10:00", inboundFerry: ferry("08:40", "09:15") };
    const minutes = (t: Partial<ProcessedTrip>, status?: Partial<TripRealtimeStatus>) =>
      ferryTransfer(t as ProcessedTrip, status as TripRealtimeStatus)?.minutes;
    expect(minutes(toSf)).toBe(15);
    expect(minutes(toSf, { liveArrivalTime: "08:53" })).toBe(7);
    expect(minutes(fromSf)).toBe(7);
    expect(minutes(fromSf, { liveDepartureTime: "09:30" })).toBe(15);
    expect(ferryTransfer(fromSf)?.inbound).toBe(true);
    expect(ferryTransfer(trip("08:00", "08:45"))).toBeNull();
  });
});

describe("getFilteredTrips viaFerry", () => {
  afterEach(() => {
    setScheduleData(bundledSchedulePayload);
  });

  const run = (depart: string, arrive: string) => ({ depart, arrive });
  const toLarkspur = () => getFilteredTrips("Petaluma Downtown", "Larkspur", "weekday");
  const fromLarkspur = () => getFilteredTrips("Larkspur", "Petaluma Downtown", "weekday");

  it("gives a plain Larkspur leg no ferry", () => {
    expect(toLarkspur().length).toBeGreaterThan(0);
    expect(toLarkspur().some((t) => t.outboundFerry || t.inboundFerry)).toBe(false);
    expect(fromLarkspur().some((t) => t.outboundFerry || t.inboundFerry)).toBe(false);
  });

  it("keeps only the trains with a ferry connection on a leg to or from SF", () => {
    setScheduleData({
      ...bundledSchedulePayload,
      ferrySchedules: {
        weekdayFerries: [run("12:00", "12:35")],
        weekendFerries: [],
        weekdayInboundFerries: [run("12:00", "12:35")],
        weekendInboundFerries: [],
      },
    });
    const noon = 12 * 60;

    const toSf = getFilteredTrips("Petaluma Downtown", "Larkspur", "weekday", true, "weekday");
    expect(toSf.map((t) => t.trip)).toEqual(
      toLarkspur()
        .filter((t) => parseTimeToMinutes(t.arrivalTime) <= noon)
        .map((t) => t.trip),
    );
    expect(toSf.every((t) => t.outboundFerry?.depart === "12:00" && !t.inboundFerry)).toBe(true);

    const fromSf = getFilteredTrips("Larkspur", "Petaluma Downtown", "weekday", true, "weekday");
    expect(fromSf.map((t) => t.trip)).toEqual(
      fromLarkspur()
        .filter((t) => parseTimeToMinutes(t.departureTime) > noon + 35)
        .map((t) => t.trip),
    );
    expect(fromSf.every((t) => t.inboundFerry?.depart === "12:00" && !t.outboundFerry)).toBe(true);
  });
});

describe("getFirstInProgressTripIndex", () => {
  const trips = [
    trip("08:00", "08:45"),
    trip("08:30", "09:15"),
    trip("09:30", "10:15"),
  ];

  it("finds a trip whose departure is past but arrival is not", () => {
    // 09:00: trip 1 (08:30→09:15) has departed but not arrived.
    const now = new Date(2026, 5, 18, 9, 0);
    expect(getFirstInProgressTripIndex(trips, now)).toBe(1);
  });

  it("returns -1 in a gap between trips", () => {
    // 09:20: trip 1 arrived (09:15), trip 2 not departed (09:30).
    const now = new Date(2026, 5, 18, 9, 20);
    expect(getFirstInProgressTripIndex(trips, now)).toBe(-1);
  });

  it("returns -1 before any trip starts", () => {
    const now = new Date(2026, 5, 18, 7, 0);
    expect(getFirstInProgressTripIndex(trips, now)).toBe(-1);
  });

  it("keeps a delayed trip in progress past its scheduled arrival until its live arrival", () => {
    // 08:30→09:15 trip running late, live arrival 09:40 — at 09:20 it is
    // still in progress even though its scheduled arrival has passed.
    const now = new Date(2026, 5, 18, 9, 20);
    const live = new Map([
      ["08:30", { liveArrivalTime: "09:40" } as TripRealtimeStatus],
    ]);
    expect(getFirstInProgressTripIndex(trips, now, live)).toBe(1);
  });
});

describe("getTodayScheduleType", () => {
  afterEach(() => {
    // Reset to the bundled payload so other tests aren't affected.
    setScheduleData(bundledSchedulePayload);
  });

  it("returns 'weekday' for a regular Wednesday", () => {
    const wed = new Date(2026, 4, 20); // 2026-05-20
    expect(getTodayScheduleType(wed)).toBe("weekday");
  });

  it("returns 'weekend' for a regular Saturday", () => {
    const sat = new Date(2026, 4, 23); // 2026-05-23
    expect(getTodayScheduleType(sat)).toBe("weekend");
  });

  it("applies a holiday override that maps a weekday Monday to weekend", () => {
    // Use a synthetic far-future date so the test doesn't depend on whether
    // any specific holiday is still inside the build-time minDate floor.
    setScheduleData({
      ...bundledSchedulePayload,
      serviceCalendars: { smart: { "2099-05-25": "weekend" }, ferry: {} },
    });
    expect(getTodayScheduleType(new Date(2099, 4, 25))).toBe("weekend"); // Mon
  });

  it("uses overrides from a refreshed schedule payload", () => {
    const payload: SchedulePayload = {
      ...bundledSchedulePayload,
      serviceCalendars: { smart: { "2099-07-04": "weekday" }, ferry: {} },
    };
    setScheduleData(payload);
    // Sat 2099-07-04 — refreshed payload tells us it's a weekday schedule.
    expect(getTodayScheduleType(new Date(2099, 6, 4))).toBe("weekday");
    // Untouched dates still follow day-of-week.
    expect(getTodayScheduleType(new Date(2099, 6, 5))).toBe("weekend");
  });

  it("clears stale overrides when a refreshed payload omits the field", () => {
    // First load a payload that defines a synthetic override.
    setScheduleData({
      ...bundledSchedulePayload,
      serviceCalendars: { smart: { "2099-08-10": "weekend" }, ferry: {} },
    });
    expect(getTodayScheduleType(new Date(2099, 7, 10))).toBe("weekend"); // Mon

    // Then load a payload without the field (e.g. older cached JSON, whose
    // legacy scheduleOverrides this build ignores). We must drop the stale
    // "2099-08-10" override and revert to the bundled build-time calendars.
    const payloadWithoutOverrides = {
      trainSchedules: bundledSchedulePayload.trainSchedules,
      ferrySchedules: bundledSchedulePayload.ferrySchedules,
      scheduleOverrides: { "2099-08-10": "weekend" },
    } as SchedulePayload;
    setScheduleData(payloadWithoutOverrides);
    expect(getTodayScheduleType(new Date(2099, 7, 10))).toBe("weekday");
  });

  it("defaults to new Date() when no argument is passed", () => {
    // Just confirm it returns one of the valid values without throwing.
    expect(["weekday", "weekend"]).toContain(getTodayScheduleType());
  });

  it("uses local-time date keys, not UTC", () => {
    setScheduleData({
      ...bundledSchedulePayload,
      serviceCalendars: { smart: { "2099-05-25": "weekend" }, ferry: {} },
    });
    // 2099-05-25 23:30 local time should match the override even when UTC
    // has already rolled to 2099-05-26.
    const lateMonday = new Date(2099, 4, 25, 23, 30);
    expect(getTodayScheduleType(lateMonday)).toBe("weekend");
  });

  it("ignores a vitest fake clock by reading the provided Date directly", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 4, 23)); // a Saturday
      const explicitWed = new Date(2026, 4, 20);
      expect(getTodayScheduleType(explicitWed)).toBe("weekday");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("isSchedulePayload override validation", () => {
  function basePayload(): Record<string, unknown> {
    return {
      trainSchedules: bundledSchedulePayload.trainSchedules,
      ferrySchedules: bundledSchedulePayload.ferrySchedules,
    };
  }

  it("accepts a payload with no calendars", () => {
    expect(isSchedulePayload(basePayload())).toBe(true);
  });

  it("accepts per-agency calendars with no-service days", () => {
    expect(
      isSchedulePayload({
        ...basePayload(),
        serviceCalendars: {
          smart: { "2099-12-24": "weekend", "2099-12-25": "none" },
          ferry: { "2099-12-25": "none" },
        },
      }),
    ).toBe(true);
  });

  it("rejects calendars missing an agency or holding an unknown value", () => {
    expect(
      isSchedulePayload({ ...basePayload(), serviceCalendars: { smart: {} } }),
    ).toBe(false);
    expect(
      isSchedulePayload({
        ...basePayload(),
        serviceCalendars: { smart: {}, ferry: { "2099-12-25": "closed" } },
      }),
    ).toBe(false);
  });
});

describe("bundled schedule generatedAt", () => {
  afterEach(() => {
    setScheduleData(bundledSchedulePayload);
  });

  it("stamps a valid ISO generatedAt into the bundled payload", () => {
    // Regression guard: a missing generatedAt makes an offline cold-launch
    // surface "Schedule timestamp unavailable" in the footer.
    expect(bundledSchedulePayload.generatedAt).toBeTruthy();
    const parsed = new Date(bundledSchedulePayload.generatedAt as string);
    expect(Number.isNaN(parsed.getTime())).toBe(false);
  });

  it("surfaces a non-null generatedAt when the bundled payload is applied", () => {
    setScheduleData(bundledSchedulePayload, "bundled");
    const meta = getScheduleMeta();
    expect(meta.source).toBe("bundled");
    expect(meta.generatedAt).toBeInstanceOf(Date);
  });
});

describe("tripServesLeg", () => {
  it("returns true for a trip number that runs on the given leg", async () => {
    const { tripServesLeg, getFilteredTrips } = await import("@/lib/scheduleUtils");
    const stations = (await import("@/data/stations")).default;
    const from = stations[0];
    const to = stations[stations.length - 1];
    const sample = getFilteredTrips(from, to, "weekday")[0];
    expect(tripServesLeg(sample.trip, from, to, "weekday")).toBe(true);
  });

  it("returns false for a trip number not on the leg", async () => {
    const { tripServesLeg } = await import("@/lib/scheduleUtils");
    const stations = (await import("@/data/stations")).default;
    expect(
      tripServesLeg(999999, stations[0], stations[stations.length - 1], "weekday"),
    ).toBe(false);
  });
});

describe("scheduleSwitchOffer", () => {
  afterEach(() => {
    setScheduleData(bundledSchedulePayload, "bundled");
  });

  const SAT = new Date(2099, 4, 23, 8, 0);
  const MON = new Date(2099, 4, 25, 8, 0);

  it("offers today's schedule on a new day when the shown one differs", () => {
    expect(scheduleSwitchOffer("weekday", "2099-05-22", SAT)).toBe("weekend");
  });

  it("stays quiet once the schedule was picked or confirmed today", () => {
    expect(scheduleSwitchOffer("weekday", "2099-05-23", SAT)).toBeNull();
  });

  it("stays quiet when the shown schedule already matches today", () => {
    expect(scheduleSwitchOffer("weekend", "2099-05-22", SAT)).toBeNull();
  });

  it("still asks on Monday after a weekend the shown schedule matched", () => {
    expect(scheduleSwitchOffer("weekend", "2099-05-22", MON)).toBe("weekday");
  });

  it("does not offer tomorrow's schedule as today's during a shutdown", () => {
    setScheduleData({
      ...bundledSchedulePayload,
      serviceCalendars: { smart: { "2099-05-22": "none" }, ferry: {} },
    });
    const friday = new Date(2099, 4, 22, 8, 0);
    expect(getTodayScheduleType(friday)).toBe("weekend");
    expect(scheduleSwitchOffer("weekday", "2099-05-21", friday)).toBeNull();
  });
});

describe("futureServiceDate", () => {
  const WED = new Date(2099, 4, 20, 21, 20);
  const SAT = new Date(2099, 4, 23, 8, 0);

  it("is null for today's schedule", () => {
    expect(futureServiceDate(WED, "weekday")).toBeNull();
    expect(futureServiceDate(SAT, "weekend")).toBeNull();
  });

  it("stops if searching from a valid date would exceed the Date range", () => {
    const lastDate = new Date(8.64e15);
    const otherType = [0, 6].includes(lastDate.getDay()) ? "weekday" : "weekend";
    expect(() => futureServiceDate(lastDate, otherType)).toThrow(RangeError);
  });

  it("is the next day the other schedule runs", () => {
    expect(futureServiceDate(WED, "weekend")).toBe("2099-05-23");
    expect(futureServiceDate(SAT, "weekday")).toBe("2099-05-25");
  });

  describe("with a holiday override", () => {
    afterEach(() => {
      setScheduleData(bundledSchedulePayload);
    });

    it("skips a holiday that runs the other schedule", () => {
      // Memorial-Day-style Monday runs the weekend schedule.
      setScheduleData({
        ...bundledSchedulePayload,
        serviceCalendars: { smart: { "2099-05-25": "weekend" }, ferry: {} },
      });
      expect(futureServiceDate(SAT, "weekday")).toBe("2099-05-26");
      // Browsing the weekend schedule on that Monday is today's schedule.
      expect(futureServiceDate(new Date(2099, 4, 25, 9, 0), "weekend")).toBeNull();
    });
  });
});

describe("adjacentFerry", () => {
  afterEach(() => {
    setScheduleData(bundledSchedulePayload);
  });

  const run = (depart: string, arrive: string) => ({ depart, arrive });

  function useFerries(outbound: string[][], inbound: string[][]) {
    setScheduleData({
      ...bundledSchedulePayload,
      ferrySchedules: {
        weekdayFerries: outbound.map(([d, a]) => run(d, a)),
        weekendFerries: [],
        weekdayInboundFerries: inbound.map(([d, a]) => run(d, a)),
        weekendInboundFerries: [],
      },
    });
  }

  it("finds the next outbound run after the one the train meets", () => {
    useFerries(
      [["15:45", "16:20"], ["16:30", "17:05"], ["18:00", "18:35"]],
      [],
    );
    expect(adjacentFerry(run("16:30", "17:05"), false, "weekday")).toEqual(
      run("18:00", "18:35"),
    );
    expect(adjacentFerry(run("18:00", "18:35"), false, "weekday")).toBeNull();
  });

  it("finds the inbound run before the one that meets the train", () => {
    useFerries(
      [],
      [["15:00", "15:35"], ["15:45", "16:20"], ["17:00", "17:35"]],
    );
    expect(adjacentFerry(run("15:45", "16:20"), true, "weekday")).toEqual(
      run("15:00", "15:35"),
    );
    expect(adjacentFerry(run("15:00", "15:35"), true, "weekday")).toBeNull();
  });

  it("finds the next ferry leaving San Francisco from the inbound timetable", () => {
    useFerries([["12:30", "13:05"]], [["11:45", "12:20"], ["13:15", "13:50"]]);
    const tuesdayNoon = new Date(2099, 4, 26, 12, 0);
    expect(getNextFerryDeparture(tuesdayNoon, true)).toEqual(run("13:15", "13:50"));
    expect(getNextFerryDeparture(new Date(2099, 4, 26, 14, 0), true)).toBeNull();
  });

  it("finds the earliest train a ferry from SF is timed for", () => {
    useFerries([], [["05:00", "05:35"], ["05:10", "05:45"]]);
    const [first, second] = getFilteredTrips("Larkspur", "Windsor", "weekday", true, "weekday");
    expect(second.inboundFerry).toEqual(run("05:10", "05:45"));
    expect(inboundFerryTrain(run("05:10", "05:45"), "weekday", "weekday")?.trip).toBe(first.trip);
    expect(inboundFerryTrain(run("05:00", "05:35"), "weekday", "weekday")).toBeNull();
  });

  it("reads the timetable of the schedule type it's given", () => {
    useFerries([["16:30", "17:05"], ["18:00", "18:35"]], []);
    expect(adjacentFerry(run("16:30", "17:05"), false, "weekend")).toBeNull();
  });
});

describe("calculateFare", () => {
  it("charges only the train between stations", () => {
    expect(calculateFare("Larkspur", "Petaluma Downtown", "adult")).toMatchObject({
      zones: 3,
      price: 4.5,
      ferryPrice: null,
    });
  });

  it("adds the ferry for a trip that rides it", () => {
    const fare = (type: FareType) =>
      calculateFare("Petaluma Downtown", "Larkspur", type, true);
    expect(fare("adult")).toMatchObject({ price: 14, trainPrice: 4.5, ferryPrice: 9.5 });
    expect(fare("youth")).toMatchObject({ price: 7, trainPrice: 0, ferryPrice: 7 });
    expect(fare("disabled")).toMatchObject({ price: 9.25, trainPrice: 2.25, ferryPrice: 7 });
    expect(fare("clipper-start")).toMatchObject({ price: 7, trainPrice: 2.25, ferryPrice: 4.75 });
  });

  it("prices every fare type on a ferry trip", () => {
    expect(
      getAllFareOptions("Larkspur", "Windsor", true).map((f) => f.ferryPrice),
    ).toEqual([9.5, 7, 7, 7, 4.75]);
  });
});

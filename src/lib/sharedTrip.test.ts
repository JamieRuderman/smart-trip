import { describe, expect, it } from "vitest";
import { bundledSchedulePayload } from "@/data/scheduleData";
import { futureServiceDate, getFilteredTrips, getTodayScheduleType, setScheduleData } from "./scheduleUtils";
import { reconstructFocusedTrip } from "./focusedTrip";
import {
  androidSharedTripIntent,
  isSharedTripPath,
  matchesSharedDeparture,
  nativeSharedTripLocation,
  parseSharedTrip,
  sharedTripArrival,
  sharedTripDaysAhead,
  sharedTripServiceDate,
  sharedTripUrl,
} from "./sharedTrip";

describe("shared trip links", () => {
  it("pins a weekend ferry recommendation to the advertised Pacific day and run", () => {
    // Friday evening in Pacific time, Saturday already in UTC.
    const now = new Date("2026-11-14T05:00:00Z");
    const date = sharedTripServiceDate(now, "weekend");
    expect(date).toBe("2026-11-14");

    const trip = getFilteredTrips("Larkspur", "San Rafael", "weekend", true, "weekend")[0];
    const url = sharedTripUrl(trip, "weekend", date);
    const shared = parseSharedTrip(url.search, now)!;
    expect(shared.from).toBe("San Francisco");
    expect(shared.to).toBe("San Rafael");
    expect(shared.run.viaFerry).toBe(true);
    expect(reconstructFocusedTrip(shared.run)).toEqual(trip);
    expect(matchesSharedDeparture(shared, trip)).toBe(true);
    expect(matchesSharedDeparture({ ...shared, departure: "00:01" }, trip)).toBe(false);
    expect(matchesSharedDeparture({ ...shared, ferryDeparture: "00:01" }, trip)).toBe(false);
  });

  it("counts days ahead by the Pacific calendar", () => {
    // Friday 9 PM in Pacific time, already Saturday in UTC.
    const now = new Date("2026-11-14T05:00:00Z");
    expect(sharedTripDaysAhead("2026-11-13", now)).toBe(0);
    expect(sharedTripDaysAhead("2026-11-14", now)).toBe(1);
    expect(sharedTripDaysAhead("2026-11-20", now)).toBe(7);
    // Across the March DST change.
    expect(sharedTripDaysAhead("2027-03-15", new Date("2027-03-13T20:00:00Z"))).toBe(2);
  });

  it("rejects impossible dates and inherited station keys", () => {
    const now = new Date("2026-11-12T20:00:00Z");
    const trip = getFilteredTrips("Windsor", "Larkspur", "weekday")[0];
    const url = sharedTripUrl(trip, "weekday", "2026-11-13");
    url.searchParams.set("date", "2026-02-30");
    expect(parseSharedTrip(url.search, now)).toBeNull();
    url.searchParams.set("date", "2026-11-13");
    url.searchParams.set("from", "constructor");
    expect(parseSharedTrip(url.search, now)).toBeNull();
  });

  it("accepts past days but not dates beyond the next two weeks", () => {
    const now = new Date("2026-11-12T20:00:00Z");
    const trip = getFilteredTrips("Windsor", "Larkspur", "weekday")[0];
    const url = (date: string) => sharedTripUrl(trip, "weekday", date).search;
    expect(parseSharedTrip(url("2026-10-01"), now)).not.toBeNull();
    expect(parseSharedTrip(url("2026-11-26"), now)).not.toBeNull();
    expect(parseSharedTrip(url("2026-11-27"), now)).toBeNull();
    expect(parseSharedTrip(url("2099-06-05"), now)).toBeNull();
  });

  it("uses the next service date after a shutdown longer than two weeks", () => {
    // Close all service from Saturday May 23 through Friday June 12.
    const now = new Date(2099, 4, 23, 9);
    const smart = Object.fromEntries(
      Array.from(Array(21).keys(), (day) => [
        new Date(Date.UTC(2099, 4, 23 + day)).toISOString().slice(0, 10),
        "none" as const,
      ]),
    );
    try {
      setScheduleData({ ...bundledSchedulePayload, serviceCalendars: { smart, ferry: {} } });
      expect(getTodayScheduleType(now)).toBe("weekend");
      expect(futureServiceDate(now, "weekend")).toBe("2099-06-13");
      expect(futureServiceDate(now, "weekday")).toBe("2099-06-15");
      const trip = getFilteredTrips("Windsor", "Larkspur", "weekend")[0];
      const date = sharedTripServiceDate(now, "weekend");
      const shared = parseSharedTrip(sharedTripUrl(trip, "weekend", date).search, now);
      expect(shared?.run.serviceDate).toBe("2099-06-13");
      expect(shared && matchesSharedDeparture(shared, trip)).toBe(true);
    } finally {
      setScheduleData(bundledSchedulePayload, "bundled");
    }
  });

  it("recognizes the share route with or without a trailing slash", () => {
    expect(isSharedTripPath("/share/trip")).toBe(true);
    expect(isSharedTripPath("/share/trip/")).toBe(true);
    expect(isSharedTripPath("/share/trips")).toBe(false);
  });

  it("lets Android fall back to the store when the app isn't installed", () => {
    const intent = androidSharedTripIntent(new URL("https://smarttraintrip.com/share/trip?train=42"));
    expect(intent).toBe("intent://smarttraintrip.com/share/trip?train=42#Intent;scheme=https;package=smart.trip;end");
  });

  it("keeps late Pacific arrivals on the right side of midnight", () => {
    expect(sharedTripArrival("2026-11-13", { start: "23:00", end: "23:55" }, "00:05"))
      .toBe(Date.parse("2026-11-14T08:05:00Z"));
    expect(sharedTripArrival("2026-11-01", { start: "07:00", end: "08:00" }, "08:00"))
      .toBe(Date.parse("2026-11-01T16:00:00Z"));
  });

  it("routes only canonical share URLs into the native app", () => {
    expect(nativeSharedTripLocation("https://smarttraintrip.com/share/trip?train=42"))
      .toBe("/share/trip?train=42");
    expect(nativeSharedTripLocation("https://smarttraintrip.com.example/share/trip?train=42"))
      .toBeNull();
    expect(nativeSharedTripLocation("https://smarttraintrip.com/?trip=42")).toBeNull();
  });
});

// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import stations from "@/data/stations";
import { reconstructFocusedTrip, type FocusedTrip } from "@/lib/focusedTrip";
import { getFilteredTrips } from "@/lib/scheduleUtils";
import { GTFS_STOP_ID_TO_PLATFORM } from "@/lib/stationUtils";
import { agencyWallTimeToEpochSeconds } from "@/lib/timeUtils";
import type { GtfsRtTripUpdate } from "@/types/gtfsRt";

let updates: GtfsRtTripUpdate[] = [];
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { timestamp: 1, updates }, error: null }),
}));
vi.mock("@/hooks/useScheduleData", () => ({ useScheduleData: () => ({ version: "1" }) }));

import { useFocusedTripLive, type FocusedTripLive } from "./useFocusedTripLive";

const NORTH = stations[0];
const SOUTH = stations[stations.length - 1];
const TODAY = "2026-12-30";
const focused: FocusedTrip = {
  source: "user",
  tripNumber: getFilteredTrips(SOUTH, NORTH, "weekday")[2].trip,
  fromStation: SOUTH,
  toStation: NORTH,
  scheduleType: "weekday",
  serviceDate: TODAY,
  reminder: null,
};
const trip = reconstructFocusedTrip(focused)!;
const canceled = (over: Partial<GtfsRtTripUpdate>): GtfsRtTripUpdate => ({
  tripId: "",
  startDate: "20261230",
  directionId: 1,
  scheduleRelationship: "CANCELED",
  stopTimeUpdates: [],
  ...over,
});

function liveFor(feed: GtfsRtTripUpdate[]): FocusedTripLive["live"] {
  updates = feed;
  let result: FocusedTripLive | undefined;
  const Probe = () => {
    result = useFocusedTripLive(focused, Date.now());
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(Probe)));
  act(() => root.unmount());
  return result!.live;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 30, 5));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("sees its own cancellation when the feed sends no stop times", () => {
  expect(liveFor([canceled({ startTime: `${trip.departureTime}:00` })])?.isCanceled).toBe(true);
});

it("ignores another train's cancellation that starts as this one makes a stop", () => {
  const midway = `${trip.times[5]}:00`;
  expect(liveFor([canceled({ tripId: "other", startTime: midway, directionId: 0 })])).toBeNull();
  expect(liveFor([canceled({ tripId: "other", startTime: midway })])).toBeNull();
});

it("ignores the same train's cancellation on another day", () => {
  const [stopId] = Object.entries(GTFS_STOP_ID_TO_PLATFORM).find(
    ([, p]) => p.station === SOUTH && p.direction === "northbound",
  )!;
  const otherDay = { tripId: trip.tripId, startDate: "20261231", startTime: `${trip.departureTime}:00` };
  expect(liveFor([canceled(otherDay)])).toBeNull();
  const departureTime = agencyWallTimeToEpochSeconds("20261231", trip.departureTime);
  const stopTimeUpdates = [{ stopId, departureTime, scheduleRelationship: "SCHEDULED" as const }];
  expect(liveFor([canceled({ ...otherDay, stopTimeUpdates })])).toBeNull();
});

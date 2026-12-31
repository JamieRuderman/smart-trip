// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import stations from "@/data/stations";
import { boardingInstant, reconstructFocusedTrip, type FocusedTrip } from "@/lib/focusedTrip";
import { getFilteredTrips } from "@/lib/scheduleUtils";
import { toLocalDateKey } from "@/lib/timeUtils";

const rescheduleReminder = vi.fn();
let focusedTrip: FocusedTrip;
vi.mock("@/contexts/stationSelection", () => ({
  useStationSelection: () => ({ focusedTrip, rescheduleReminder }),
}));
let feed: { live: { liveDepartureTime?: string } | null; lastUpdated: Date | null };
vi.mock("@/hooks/useFocusedTripLive", () => ({
  useFocusedTripLive: (trip: FocusedTrip) => ({
    trip: reconstructFocusedTrip(trip),
    knownToRun: feed.lastUpdated != null,
    ...feed,
  }),
}));

import { LeaveReminderSync } from "./LeaveReminderSync";

const FIRST = stations[0];
const LAST = stations[stations.length - 1];
const MIN = 60_000;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const run: FocusedTrip = {
    source: "user",
    tripNumber: getFilteredTrips(FIRST, LAST, "weekday")[0].trip,
    fromStation: FIRST,
    toStation: LAST,
    scheduleType: "weekday",
    serviceDate: toLocalDateKey(new Date()),
    reminder: null,
  };
  const delayed = boardingInstant(run, reconstructFocusedTrip(run)!) + 20 * MIN;
  focusedTrip = {
    ...run,
    reminder: {
      leadMinutes: 15,
      reminderAt: delayed - 15 * MIN,
      notificationId: 1,
      title: "Leave",
      body: "Leave",
    },
  };
  root = createRoot(document.createElement("div"));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const render = () => act(() => root.render(createElement(LeaveReminderSync)));

it("keeps a delayed train's reminder where it is until today's feed loads", () => {
  feed = { live: null, lastUpdated: null };
  render();
  expect(rescheduleReminder).not.toHaveBeenCalled();
});

it("keeps it while a late train drops out of the feed", () => {
  feed = { live: null, lastUpdated: new Date() };
  render();
  expect(rescheduleReminder).not.toHaveBeenCalled();
});

it("moves the reminder once the feed says the train is back on time", () => {
  feed = { live: {}, lastUpdated: new Date() };
  render();
  expect(rescheduleReminder).toHaveBeenCalledTimes(1);
});

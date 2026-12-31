// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import stations from "@/data/stations";
import "@/lib/i18n";
import { boardingInstant, reconstructFocusedTrip, type FocusedTrip } from "@/lib/focusedTrip";
import { getFilteredTrips, type ProcessedTrip } from "@/lib/scheduleUtils";
import { toLocalDateKey } from "@/lib/timeUtils";

const rescheduleReminder = vi.fn();
const autoArmReminder = vi.fn();
vi.mock("@/lib/leaveReminder", () => ({
  autoArmReminder: (...args: unknown[]) => autoArmReminder(...args),
}));
let focusedTrip: FocusedTrip;
vi.mock("@/contexts/stationSelection", () => ({
  useStationSelection: () => ({ focusedTrip, rescheduleReminder }),
}));
let feed: {
  live: { liveDepartureTime?: string; isCanceled?: boolean } | null;
  lastUpdated: Date | null;
  trip?: ProcessedTrip;
};
vi.mock("@/hooks/useFocusedTripLive", () => ({
  useFocusedTripLive: (trip: FocusedTrip) => ({
    trip: reconstructFocusedTrip(trip),
    knownToRun: feed.lastUpdated != null && !feed.live?.isCanceled,
    ...feed,
  }),
}));

import { LeaveReminderSync } from "./LeaveReminderSync";

const FIRST = stations[0];
const LAST = stations[stations.length - 1];
const MIN = 60_000;
const WEEKDAY_NOON = new Date(2026, 11, 30, 12);
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(WEEKDAY_NOON);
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
  vi.useRealTimers();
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

it("moves a reminder set from the timetable when a refresh changes the timetable", () => {
  const trip = reconstructFocusedTrip(focusedTrip)!;
  const scheduled = boardingInstant(focusedTrip, trip);
  focusedTrip = {
    ...focusedTrip,
    reminder: { ...focusedTrip.reminder!, reminderAt: scheduled - 15 * MIN },
  };
  feed = { live: null, lastUpdated: null };
  render();
  expect(rescheduleReminder).not.toHaveBeenCalled();

  const retimed = { ...trip, departureTime: "16:00" };
  feed = { live: null, lastUpdated: new Date(), trip: retimed };
  render();
  expect(rescheduleReminder).toHaveBeenCalledWith(
    focusedTrip,
    boardingInstant(focusedTrip, retimed),
    expect.anything(),
  );
});

it("offline, sets a new trip's reminder from the timetable", () => {
  focusedTrip = { ...focusedTrip, reminder: null };
  feed = { live: null, lastUpdated: null };
  render();
  expect(autoArmReminder).toHaveBeenCalledWith(
    focusedTrip,
    boardingInstant(focusedTrip, reconstructFocusedTrip(focusedTrip)!),
    expect.any(Function),
    false,
  );
});

it("sets no reminder for a train the feed says is cancelled", () => {
  focusedTrip = { ...focusedTrip, reminder: null };
  feed = { live: { isCanceled: true }, lastUpdated: new Date() };
  render();
  expect(autoArmReminder).not.toHaveBeenCalled();
});

it("says a delayed train is cancelled without moving its reminder", () => {
  feed = { live: { isCanceled: true }, lastUpdated: new Date() };
  render();
  const { reminderAt, leadMinutes } = focusedTrip.reminder!;
  expect(rescheduleReminder).toHaveBeenCalledTimes(1);
  expect(rescheduleReminder).toHaveBeenCalledWith(focusedTrip, reminderAt + leadMinutes * MIN, {
    title: `Train ${focusedTrip.tripNumber} is canceled`,
    body: expect.any(String),
  });
});

describe("a reminder already saying the train is cancelled", () => {
  beforeEach(() => {
    const scheduled = boardingInstant(focusedTrip, reconstructFocusedTrip(focusedTrip)!);
    focusedTrip = {
      ...focusedTrip,
      reminder: {
        ...focusedTrip.reminder!,
        reminderAt: scheduled - 15 * MIN,
        title: `Train ${focusedTrip.tripNumber} is canceled`,
      },
    };
  });

  it("gets its leave text back when the train runs after all", () => {
    feed = { live: {}, lastUpdated: new Date() };
    render();
    expect(rescheduleReminder).toHaveBeenCalledWith(
      focusedTrip,
      boardingInstant(focusedTrip, reconstructFocusedTrip(focusedTrip)!),
      expect.objectContaining({ title: expect.stringContaining("Leave for") }),
    );
  });

  it("keeps saying so when the train drops out of the feed", () => {
    feed = { live: null, lastUpdated: new Date() };
    render();
    expect(rescheduleReminder).not.toHaveBeenCalled();
  });
});

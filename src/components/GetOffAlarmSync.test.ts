// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import stations from "@/data/stations";
import "@/lib/i18n";
import { focusedArrivalInstant, type FocusedTrip } from "@/lib/focusedTrip";
import { getFilteredTrips } from "@/lib/scheduleUtils";

const autoArmGetOffAlarm = vi.fn();
const rescheduleGetOffAlarm = vi.fn();
vi.mock("@/lib/getOffAlarm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/getOffAlarm")>()),
  autoArmGetOffAlarm: (...args: unknown[]) => autoArmGetOffAlarm(...args),
  rescheduleGetOffAlarm: (...args: unknown[]) => rescheduleGetOffAlarm(...args),
}));
let focusedTrip: FocusedTrip;
vi.mock("@/contexts/stationSelection", () => ({
  useStationSelection: () => ({ focusedTrip }),
}));
vi.mock("@/hooks/useTripUpdates", () => ({
  useTripRealtimeStatusMap: () => ({ statusMap: new Map(), lastUpdated: null }),
}));

import { GetOffAlarmSync } from "./GetOffAlarmSync";

const FIRST = stations[0];
const LAST = stations[stations.length - 1];
let root: Root;

const take = (serviceDate: string, getOffAlarm?: FocusedTrip["getOffAlarm"]) => {
  focusedTrip = {
    source: "user",
    tripNumber: getFilteredTrips(FIRST, LAST, "weekday")[0].trip,
    fromStation: FIRST,
    toStation: LAST,
    scheduleType: "weekday",
    serviceDate,
    reminder: null,
    getOffAlarm,
  };
  act(() => root.render(createElement(GetOffAlarmSync)));
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 30, 3));
  localStorage.clear();
  root = createRoot(document.createElement("div"));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("turns the alarm on for a train taken for a later day", () => {
  take("2027-01-04");
  expect(autoArmGetOffAlarm).toHaveBeenCalledWith(
    focusedTrip,
    focusedArrivalInstant(focusedTrip)! - 60_000,
    expect.anything(),
    1,
  );
});

it("waits for the live feed before turning it on for today's train", () => {
  take("2026-12-30");
  expect(autoArmGetOffAlarm).not.toHaveBeenCalled();
});

const OLD_TIME = { reminderAt: 1, notificationId: 1, title: "", body: "", leadMinutes: 1 };

it("keeps a later day's alarm on the timetable", () => {
  take("2027-01-04", OLD_TIME);
  expect(rescheduleGetOffAlarm).toHaveBeenCalledWith(
    focusedTrip,
    focusedArrivalInstant(focusedTrip)! - 60_000,
    expect.anything(),
    1,
  );
});

it("leaves today's alarm where it is until the feed has the train", () => {
  take("2026-12-30", OLD_TIME);
  expect(rescheduleGetOffAlarm).not.toHaveBeenCalled();
});

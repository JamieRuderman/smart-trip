// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import stations from "@/data/stations";
import "@/lib/i18n";
import type { FocusedTrip } from "@/lib/focusedTrip";

let mayRingLate = true;
const openSettings = vi.fn(async () => {});
vi.mock("@/lib/native/leaveAlarm", () => ({
  alarmMayRingLate: async () => mayRingLate,
  openExactTimingSettings: () => openSettings(),
}));

import { ExactAlarmHint } from "./ExactAlarmHint";

const trip: FocusedTrip = {
  source: "user",
  tripNumber: 1,
  fromStation: stations[0],
  toStation: stations[stations.length - 1],
  scheduleType: "weekday",
  serviceDate: "2099-01-01",
  reminder: null,
};
const withExitAlarm: FocusedTrip = {
  ...trip,
  getOffAlarm: { reminderAt: 1, notificationId: 1, title: "", body: "", alarmId: "alarm-1" },
};
let root: Root;
let container: HTMLElement;

const render = (focusedTrip: FocusedTrip) =>
  act(async () => root.render(createElement(ExactAlarmHint, { focusedTrip })));
const dialog = () => document.querySelector("[role='dialog']");
const press = (label: string) =>
  act(async () => {
    [...dialog()!.querySelectorAll("button")].find((b) => b.textContent === label)!.click();
  });
const reopen = async (focusedTrip: FocusedTrip) => {
  await act(async () => root.unmount());
  root = createRoot(container);
  await render(focusedTrip);
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  mayRingLate = true;
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("asks for exact alarms once an alarm that can ring late is set", async () => {
  await render(trip);
  expect(dialog()).toBeNull();
  await render(withExitAlarm);
  await press("Open settings");
  expect(openSettings).toHaveBeenCalledOnce();
  expect(dialog()).toBeNull();
});

it("doesn't ask again after a no, but keeps the row", async () => {
  await render(withExitAlarm);
  await press("Not now");
  expect(openSettings).not.toHaveBeenCalled();
  await reopen(withExitAlarm);
  expect(dialog()).toBeNull();
  expect(container.textContent).toContain("Allow exact alarms");
});

it("shows nothing when alarms already ring on time", async () => {
  mayRingLate = false;
  await render(withExitAlarm);
  expect(dialog()).toBeNull();
  expect(container.textContent).toBe("");
});

// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import stations from "@/data/stations";
import "@/lib/i18n";
import type { FocusedTrip } from "@/lib/focusedTrip";

let mayRingLate = true;
let checkDone: Promise<void> = Promise.resolve();
const openSettings = vi.fn(async () => {});
vi.mock("@/lib/native/leaveAlarm", () => ({
  alarmMayRingLate: async () => {
    await checkDone;
    return mayRingLate;
  },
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
const exitAlarmAt = (reminderAt: number): FocusedTrip => ({
  ...trip,
  getOffAlarm: { reminderAt, notificationId: 1, title: "", body: "", alarmId: "alarm-1" },
});
const withExitAlarm = exitAlarmAt(Date.now() + 60 * 60_000);
let root: Root;
let container: HTMLElement;

const render = (focusedTrip: FocusedTrip) =>
  act(async () => root.render(createElement(ExactAlarmHint, { focusedTrip })));
const dialog = () => document.querySelector("[role='dialog']");
const press = (label: string) =>
  act(async () => {
    [...dialog()!.querySelectorAll("button")].find((b) => b.textContent === label)!.click();
  });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  mayRingLate = true;
  checkDone = Promise.resolve();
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
  await act(async () => root.unmount());
  root = createRoot(container);
  await render(withExitAlarm);
  expect(dialog()).toBeNull();
  expect(container.textContent).toContain("Allow exact alarms");
});

it("doesn't ask again when the page closes with the ask still open", async () => {
  await render(withExitAlarm);
  expect(dialog()).not.toBeNull();
  await act(async () => root.unmount());
  root = createRoot(container);
  await render(withExitAlarm);
  expect(dialog()).toBeNull();
});

it("shows nothing when alarms already ring on time", async () => {
  mayRingLate = false;
  await render(withExitAlarm);
  expect(dialog()).toBeNull();
  expect(container.textContent).toBe("");
});

it("shows nothing once the exit alarm has rung", async () => {
  await render(exitAlarmAt(Date.now() - 60_000));
  expect(dialog()).toBeNull();
  expect(container.textContent).toBe("");
});

it("ignores a check that finishes after the alarm is turned off", async () => {
  let finish = () => {};
  checkDone = new Promise((resolve) => (finish = resolve));
  await render(withExitAlarm);
  await render(trip);
  await act(async () => finish());
  expect(dialog()).toBeNull();
  expect(container.textContent).toBe("");
});

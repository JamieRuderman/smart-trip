// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios" },
  registerPlugin: () => ({}),
}));
let alarmStatus = "notDetermined";
let nextId = 0;
const prompted = vi.fn();
vi.mock("@/lib/native/leaveAlarm", () => ({
  isAlarmAvailable: async () => true,
  checkAlarmAuth: async () => (alarmStatus === "authorized" ? "authorized" : "denied"),
  isAlarmAuthUndecided: async () => alarmStatus === "notDetermined",
  scheduleLeaveAlarm: async (opts: { prompt?: boolean }) => {
    if (alarmStatus === "notDetermined" && opts.prompt) {
      prompted();
      await new Promise((resolve) => setTimeout(resolve, 5));
      alarmStatus = "authorized";
    }
    return alarmStatus === "authorized"
      ? { scheduled: true, alarmId: `alarm-${++nextId}` }
      : { scheduled: false };
  },
  cancelLeaveAlarm: async () => true,
}));
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: "denied" }),
    requestPermissions: async () => ({ display: "denied" }),
    schedule: async () => {},
    cancel: async () => {},
  },
}));
vi.mock("@/lib/liveActivityController", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/liveActivityController")>()),
  ensureActivityForFocus: () => {},
}));

import stations from "@/data/stations";
import {
  FOCUSED_TRIP_CHANGED_EVENT,
  loadFocusedTrip,
  saveFocusedTrip,
  type FocusedTrip,
} from "./focusedTrip";
import { autoArmGetOffAlarm, clearGetOffAlarm, forgetExitAlarmTries } from "./getOffAlarm";
import { autoArmReminder, setLeaveReminder } from "./leaveReminder";
import { getFilteredTrips } from "./scheduleUtils";

const FIRST = stations[0];
const LAST = stations[stations.length - 1];
const MIN = 60_000;
const TEXT = { title: "Alert", body: "Body" };
const trip: FocusedTrip = {
  source: "user",
  tripNumber: getFilteredTrips(FIRST, LAST, "weekday")[0].trip,
  fromStation: FIRST,
  toStation: LAST,
  scheduleType: "weekday",
  serviceDate: "2099-01-01",
  reminder: null,
  reminderAutoPending: true,
};
const armLeave = (minutesAway: number) =>
  autoArmReminder(trip, Date.now() + minutesAway * MIN, () => TEXT, true);
const armExit = () => autoArmGetOffAlarm(trip, Date.now() + 90 * MIN, TEXT, 1);

beforeEach(() => {
  localStorage.clear();
  alarmStatus = "notDetermined";
  forgetExitAlarmTries();
  saveFocusedTrip(trip);
});
afterEach(() => vi.clearAllMocks());

it("asks for the exit alarm when the train is too close for the leave reminder", async () => {
  await Promise.all([armLeave(5), armExit()]);
  expect(prompted).toHaveBeenCalledTimes(1);
  expect(loadFocusedTrip()?.reminder).toBeNull();
  expect(loadFocusedTrip()?.getOffAlarm).toBeTruthy();
});

it("arms both from the leave reminder's one ask", async () => {
  await Promise.all([armLeave(60), armExit()]);
  expect(prompted).toHaveBeenCalledTimes(1);
  expect(loadFocusedTrip()?.reminder).not.toBeNull();
  expect(loadFocusedTrip()?.getOffAlarm).toBeTruthy();
});

it("leaves the ask to the leave reminder while that is undecided", async () => {
  await armExit();
  expect(prompted).not.toHaveBeenCalled();
});

it("announces that the leave reminder was skipped, so the exit alarm tries again", async () => {
  const changed = vi.fn();
  window.addEventListener(FOCUSED_TRIP_CHANGED_EVENT, changed);
  await armLeave(5);
  window.removeEventListener(FOCUSED_TRIP_CHANGED_EVENT, changed);
  expect(changed).toHaveBeenCalled();
});

it("arms the exit alarm when the leave reminder was turned on by hand first", async () => {
  alarmStatus = "authorized";
  await setLeaveReminder(trip, 2, Date.now() + 5 * MIN, TEXT);
  await armExit();
  expect(loadFocusedTrip()?.getOffAlarm).toBeTruthy();
});

it("arms the exit alarm again when the same train is taken again", async () => {
  alarmStatus = "authorized";
  await Promise.all([armLeave(60), armExit()]);
  await clearGetOffAlarm(trip);
  await armExit();
  expect(loadFocusedTrip()?.getOffAlarm).toBeUndefined();

  forgetExitAlarmTries();
  saveFocusedTrip(trip);
  await Promise.all([armLeave(60), armExit()]);
  expect(loadFocusedTrip()?.getOffAlarm).toBeTruthy();
});

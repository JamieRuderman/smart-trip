// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ native: true, platform: "ios" }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => env.native, getPlatform: () => (env.native ? env.platform : "web") },
  registerPlugin: () => ({}),
}));
let alarmStatus = "authorized";
let alarmAvailable = true;
let nextId = 0;
const scheduleLeaveAlarm = vi.fn(async (opts: { prompt?: boolean; fireAt: number }) => {
  if (alarmStatus === "notDetermined" && opts.prompt) alarmStatus = "authorized";
  return alarmAvailable && alarmStatus === "authorized"
    ? { scheduled: true, alarmId: `alarm-${++nextId}` }
    : { scheduled: false };
});
const cancelLeaveAlarm = vi.fn(async (id: string) => id !== "");
vi.mock("@/lib/native/leaveAlarm", () => ({
  isAlarmAvailable: async () => alarmAvailable,
  checkAlarmAuth: async () => (alarmStatus === "authorized" ? "authorized" : "denied"),
  isAlarmAuthUndecided: async () => alarmStatus === "notDetermined",
  scheduleLeaveAlarm: (opts: { prompt?: boolean; fireAt: number }) => scheduleLeaveAlarm(opts),
  cancelLeaveAlarm: (id: string) => cancelLeaveAlarm(id),
}));
let notifications = "denied";
const requestPermissions = vi.fn(async () => ({ display: notifications }));
let scheduleFails = false;
const cancelNotifications = vi.fn();
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: notifications }),
    requestPermissions: () => requestPermissions(),
    schedule: async () => {
      if (scheduleFails) throw new Error("refused");
    },
    cancel: async (opts: { notifications: { id: number }[] }) => cancelNotifications(opts.notifications[0].id),
  },
}));

const ensureActivityForFocus = vi.fn();
vi.mock("@/lib/liveActivityController", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/liveActivityController")>()),
  ensureActivityForFocus: () => ensureActivityForFocus(),
}));

import stations from "@/data/stations";
import { loadFocusedTrip, saveFocusedTrip, type FocusedTrip } from "./focusedTrip";
import {
  autoArmReminder,
  loadReminderDefault,
  loadReminderLead,
  rescheduleLeaveReminder,
  saveReminderDefault,
  saveReminderLead,
  setLeaveReminder,
} from "./leaveReminder";
import { getFilteredTrips } from "./scheduleUtils";

const FIRST = stations[0];
const LAST = stations[stations.length - 1];
const MIN = 60_000;
const text = (lead: number) => ({ title: "Leave", body: `${lead} min before` });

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
let departureAt = 0;
const autoArm = (feedKnown = true) => autoArmReminder(trip, departureAt, text, feedKnown);

beforeEach(() => {
  localStorage.clear();
  env.native = true;
  env.platform = "ios";
  scheduleFails = false;
  alarmAvailable = true;
  alarmStatus = "authorized";
  notifications = "denied";
  departureAt = Date.now() + 60 * MIN;
  saveFocusedTrip(trip);
});
afterEach(() => vi.clearAllMocks());

describe("autoArmReminder", () => {
  it("arms 15 minutes before departure by default", async () => {
    await autoArm();
    expect(loadFocusedTrip()?.reminder).toMatchObject({
      leadMinutes: 15,
      reminderAt: departureAt - 15 * MIN,
      body: "15 min before",
    });
  });

  it("uses the rider's last lead", async () => {
    saveReminderLead(25);
    await autoArm();
    expect(loadFocusedTrip()?.reminder?.leadMinutes).toBe(25);
  });

  it("stays off once the rider has turned it off", async () => {
    saveReminderDefault(false);
    await autoArm();
    expect(loadFocusedTrip()?.reminder).toBeNull();
  });

  it("skips a train too close for the lead, even if it is then delayed", async () => {
    departureAt = Date.now() + 10 * MIN;
    await autoArm();
    departureAt += 30 * MIN;
    await autoArm();
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
  });

  it("arms from the timetable before the live feed loads", async () => {
    await autoArm(false);
    expect(loadFocusedTrip()?.reminder?.reminderAt).toBe(departureAt - 15 * MIN);
  });

  it("leaves a train that looks too close undecided until the feed loads", async () => {
    departureAt = Date.now() + 10 * MIN;
    await autoArm(false);
    expect(loadFocusedTrip()?.reminder).toBeNull();
    departureAt += 30 * MIN;
    await autoArm();
    expect(loadFocusedTrip()?.reminder?.reminderAt).toBe(departureAt - 15 * MIN);
  });

  it("does not come back after being turned off, until the trip is taken again", async () => {
    await autoArm();
    await setLeaveReminder(trip, null, departureAt, text(0));
    await autoArm();
    expect(loadFocusedTrip()?.reminder).toBeNull();
    saveFocusedTrip(trip);
    await autoArm();
    expect(loadFocusedTrip()?.reminder).not.toBeNull();
  });

  it("leaves a trip taken before the reminder defaulted on alone", async () => {
    saveFocusedTrip({ ...trip, reminderAutoPending: undefined });
    await autoArm();
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
    expect(loadFocusedTrip()?.reminder).toBeNull();
  });

  it("leaves no alarm behind when turned off while still arming", async () => {
    const arming = autoArm();
    await setLeaveReminder(trip, null, departureAt, text(0));
    await arming;
    expect(loadFocusedTrip()?.reminder).toBeNull();
    expect(cancelLeaveAlarm).toHaveBeenCalledWith(`alarm-${nextId}`);
  });
});

describe("rescheduleLeaveReminder", () => {
  it("follows a delay, keeping the lead", async () => {
    await autoArm();
    await rescheduleLeaveReminder(trip, departureAt + 5 * MIN, text(15));
    expect(loadFocusedTrip()?.reminder).toMatchObject({
      leadMinutes: 15,
      reminderAt: departureAt - 10 * MIN,
    });
  });

  it("changes only the text without touching the Live Activity, which may say cancelled", async () => {
    await autoArm();
    ensureActivityForFocus.mockClear();
    const canceled = { title: "Canceled", body: "" };
    await rescheduleLeaveReminder(trip, departureAt, canceled);
    expect(loadFocusedTrip()?.reminder).toMatchObject({
      ...canceled,
      reminderAt: departureAt - 15 * MIN,
      alarmId: `alarm-${nextId}`,
    });
    expect(ensureActivityForFocus).not.toHaveBeenCalled();
    await rescheduleLeaveReminder(trip, departureAt + 5 * MIN, canceled);
    expect(ensureActivityForFocus).toHaveBeenCalledTimes(1);
  });

  it("keeps a reminder stored under an older id until the new one is scheduled", async () => {
    alarmAvailable = false;
    notifications = "granted";
    const reminder = {
      leadMinutes: 15,
      reminderAt: departureAt - 15 * MIN,
      notificationId: 42,
      ...text(15),
    };
    saveFocusedTrip({ ...trip, reminder });
    scheduleFails = true;
    await rescheduleLeaveReminder(trip, departureAt + 5 * MIN, text(15));
    expect(cancelNotifications).not.toHaveBeenCalled();
    expect(loadFocusedTrip()?.reminder).toEqual(reminder);

    scheduleFails = false;
    await rescheduleLeaveReminder(trip, departureAt + 5 * MIN, text(15));
    expect(cancelNotifications).toHaveBeenCalledWith(42);
    expect(loadFocusedTrip()?.reminder?.reminderAt).toBe(departureAt - 10 * MIN);
  });

  it("rings right away when the train made up time and the leave time has passed", async () => {
    await autoArm();
    scheduleLeaveAlarm.mockImplementationOnce(async ({ fireAt }) =>
      fireAt > Date.now() ? { scheduled: true, alarmId: "soon" } : { scheduled: false },
    );
    await rescheduleLeaveReminder(trip, Date.now() + 10 * MIN, text(15));
    expect(loadFocusedTrip()?.reminder?.alarmId).toBe("soon");
    expect(cancelLeaveAlarm).toHaveBeenCalledWith(`alarm-${nextId}`);
  });

  it("does not bring back a reminder turned off meanwhile", async () => {
    await autoArm();
    const moving = rescheduleLeaveReminder(trip, departureAt + 5 * MIN, text(15));
    await setLeaveReminder(trip, null, departureAt, text(0));
    await moving;
    expect(loadFocusedTrip()?.reminder).toBeNull();
    expect(cancelLeaveAlarm).toHaveBeenCalledWith(`alarm-${nextId}`);
  });
});

it("leaves a trip switched to meanwhile alone", async () => {
  saveFocusedTrip({ ...trip, tripNumber: trip.tripNumber + 1 });
  expect(await setLeaveReminder(trip, 15, departureAt, text(15))).toEqual({
    ok: false,
    reason: "no-focus",
  });
  expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
});

describe("asking for access", () => {
  it("asks an undecided rider on their first trip, then arms", async () => {
    alarmStatus = "notDetermined";
    await autoArm();
    expect(scheduleLeaveAlarm).toHaveBeenCalledWith(expect.objectContaining({ prompt: true }));
    expect(loadFocusedTrip()?.reminder).not.toBeNull();
  });

  it("asks only once, ever", async () => {
    alarmAvailable = false;
    notifications = "prompt";
    await autoArm();
    saveFocusedTrip(trip);
    await autoArm();
    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(loadFocusedTrip()?.reminder).toBeNull();
  });

  it("asks an Android rider once, not again right after a no", async () => {
    env.platform = "android";
    alarmStatus = "denied";
    notifications = "prompt";
    await autoArm();
    expect(scheduleLeaveAlarm).toHaveBeenCalledWith(expect.objectContaining({ prompt: true }));
    expect(requestPermissions).not.toHaveBeenCalled();
    expect(loadFocusedTrip()?.reminder).toBeNull();
  });

  it("uses allowed notifications when alarms are still undecided after the one ask", async () => {
    alarmAvailable = false;
    notifications = "prompt";
    await autoArm();
    alarmAvailable = true;
    alarmStatus = "notDetermined";
    notifications = "granted";
    saveFocusedTrip(trip);
    await autoArm();
    expect(scheduleLeaveAlarm).toHaveBeenLastCalledWith(expect.objectContaining({ prompt: false }));
    expect(loadFocusedTrip()?.reminder).toMatchObject({ leadMinutes: 15 });
    expect(loadFocusedTrip()?.reminder?.alarmId).toBeUndefined();
  });

  it("never asks a rider who already said no", async () => {
    alarmStatus = "denied";
    await autoArm();
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
    expect(requestPermissions).not.toHaveBeenCalled();
  });

  it("does not ask when the train is too close to arm", async () => {
    alarmStatus = "notDetermined";
    departureAt = Date.now() + 10 * MIN;
    await autoArm();
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
  });

  it("never asks on the web", async () => {
    env.native = false;
    alarmAvailable = false;
    notifications = "prompt";
    await autoArm();
    expect(requestPermissions).not.toHaveBeenCalled();
  });
});

describe("reminder settings", () => {
  it("defaults on, 15 minutes before, and ignores a lead it can't offer", () => {
    expect(loadReminderDefault()).toBe(true);
    expect(loadReminderLead()).toBe(15);
    saveReminderLead(500);
    expect(loadReminderLead()).toBe(15);
  });
});

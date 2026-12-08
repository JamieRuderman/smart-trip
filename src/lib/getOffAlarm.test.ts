// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => false, getPlatform: () => "web" },
  registerPlugin: () => ({}),
}));
const notifyChange = vi.fn();
const reRegisterPushForFocus = vi.fn(async (focused: FocusedTrip) => {
  void focused;
});
vi.mock("@/lib/liveActivityController", () => ({
  notifyChange: () => notifyChange(),
  reRegisterPushForFocus: (focused: FocusedTrip) => reRegisterPushForFocus(focused),
}));
const scheduleLeaveAlarm = vi.fn(
  async (opts?: { prompt?: boolean }): Promise<{ scheduled: boolean; alarmId?: string }> => {
    void opts;
    return { scheduled: true, alarmId: "alarm-new" };
  }
);
const cancelLeaveAlarm = vi.fn(async (id: string) => {
  void id;
});
const isAlarmAvailable = vi.fn(async () => true);
const checkAlarmAuth = vi.fn(async () => "authorized");
const isAlarmAuthUndecided = vi.fn(async () => true);
const alarmFireTime = vi.fn(async (id: string): Promise<number | null> => {
  void id;
  return null;
});
vi.mock("@/lib/native/leaveAlarm", () => ({
  alarmFireTime: (id: string) => alarmFireTime(id),
  isAlarmAvailable: () => isAlarmAvailable(),
  checkAlarmAuth: () => checkAlarmAuth(),
  isAlarmAuthUndecided: () => isAlarmAuthUndecided(),
  scheduleLeaveAlarm: (opts: { prompt?: boolean }) => scheduleLeaveAlarm(opts),
  cancelLeaveAlarm: (id: string) => cancelLeaveAlarm(id),
}));
const ensureNotificationPermission = vi.fn(async () => true);
const hasNotificationPermission = vi.fn(async () => false);
const cancelNotification = vi.fn(async (id: number) => {
  void id;
});
vi.mock("@/lib/notificationScheduler", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notificationScheduler")>()),
  ensureNotificationPermission: () => ensureNotificationPermission(),
  hasNotificationPermission: () => hasNotificationPermission(),
  scheduleNotification: async () => {},
  cancelNotification: (id: number) => cancelNotification(id),
}));

import {
  adoptMovedGetOffAlarm,
  autoArmGetOffAlarm,
  changeGetOffAlarmLead,
  loadExitAlarmLead,
  saveExitAlarmLead,
  clearGetOffAlarm,
  getOffAlarmTiming,
  maxExitAlarmLead,
  loadStopAlarmDefault,
  rescheduleGetOffAlarm,
  saveStopAlarmDefault,
  setGetOffAlarm,
} from "./getOffAlarm";
import {
  focusedArrivalInstant,
  loadFocusedTrip,
  saveFocusedTrip,
  FOCUSED_TRIP_STORAGE_KEY,
  type FocusedTrip,
} from "./focusedTrip";
import { getOffAlarmIdFor, reminderIdFor } from "./notificationId";
import { getFilteredTrips } from "./scheduleUtils";
import stations from "@/data/stations";
import type { TripRealtimeStatus } from "@/types/gtfsRt";

const FIRST = stations[0];
const LAST = stations[stations.length - 1];
const SAMPLE = getFilteredTrips(FIRST, LAST, "weekday")[0];

function makeFocused(overrides: Partial<FocusedTrip> = {}): FocusedTrip {
  return {
    source: "user",
    tripNumber: SAMPLE.trip,
    fromStation: FIRST,
    toStation: LAST,
    scheduleType: "weekday",
    serviceDate: "2099-01-01",
    reminder: null,
    ...overrides,
  };
}

const TEXT = { title: "Next stop", body: "Get ready" };
const FEED_AT = 0;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("getOffAlarmTiming", () => {
  it("rings a minute before the scheduled arrival by default", () => {
    const focused = makeFocused();
    const timing = getOffAlarmTiming(focused, null)!;
    expect(timing.arrivalAt).toBe(focusedArrivalInstant(focused));
    expect(timing.arrivalAt - timing.fireAt).toBe(60_000);
  });

  it("rings the chosen minutes before arrival", () => {
    const timing = getOffAlarmTiming(makeFocused(), null, 4)!;
    expect(timing.arrivalAt - timing.fireAt).toBe(4 * 60_000);
  });

  it("follows the live arrival", () => {
    const focused = makeFocused();
    const scheduled = getOffAlarmTiming(focused, null)!;
    const late = new Date(scheduled.arrivalAt + 7 * 60_000);
    const live = {
      isCanceled: false,
      liveArrivalTime: `${late.getHours()}:${String(late.getMinutes()).padStart(
        2,
        "0"
      )}`,
    } satisfies TripRealtimeStatus;
    const timing = getOffAlarmTiming(focused, live)!;
    expect(timing.fireAt - scheduled.fireAt).toBe(7 * 60_000);
  });
});

describe("get-off alarm storage", () => {
  it("never shares a notification id with the leave reminder", () => {
    expect(getOffAlarmIdFor(123, "2026-11-25")).not.toBe(
      reminderIdFor(123, "2026-11-25")
    );
  });

  it("round-trips an armed alarm and rejects a malformed one", () => {
    const armed = makeFocused({
      getOffAlarm: {
        reminderAt: 1,
        notificationId: 2,
        title: "t",
        body: "b",
        alarmId: "a",
      },
    });
    saveFocusedTrip(armed);
    expect(loadFocusedTrip()).toEqual(armed);

    localStorage.setItem(
      FOCUSED_TRIP_STORAGE_KEY,
      JSON.stringify({ ...armed, getOffAlarm: { reminderAt: "soon" } })
    );
    expect(loadFocusedTrip()).toBeNull();
  });
});

describe("setGetOffAlarm / clearGetOffAlarm", () => {
  const FIRE_AT = new Date(2099, 0, 1, 9, 0).getTime();

  it("arms the alarm and stores it on the focused trip", async () => {
    saveFocusedTrip(makeFocused());
    expect(await setGetOffAlarm(makeFocused(), FIRE_AT, TEXT, 1)).toEqual({
      ok: true,
    });
    expect(loadFocusedTrip()?.getOffAlarm).toEqual({
      reminderAt: FIRE_AT,
      leadMinutes: 1,
      notificationId: getOffAlarmIdFor(SAMPLE.trip, "2099-01-01"),
      ...TEXT,
      alarmId: "alarm-new",
    });
    expect(notifyChange).toHaveBeenCalled();
  });

  it("reports a refused permission without storing anything", async () => {
    saveFocusedTrip(makeFocused());
    scheduleLeaveAlarm.mockResolvedValueOnce({ scheduled: false });
    ensureNotificationPermission.mockResolvedValueOnce(false);
    expect(await setGetOffAlarm(makeFocused(), FIRE_AT, TEXT, 1)).toEqual({
      ok: false,
      reason: "permission",
    });
    expect(loadFocusedTrip()?.getOffAlarm).toBeUndefined();
  });

  it("rolls the alarm back when the rider switched trains meanwhile", async () => {
    saveFocusedTrip(makeFocused());
    scheduleLeaveAlarm.mockImplementationOnce(async () => {
      saveFocusedTrip(makeFocused({ serviceDate: "2099-01-02" }));
      return { scheduled: true, alarmId: "alarm-new" };
    });
    expect(await setGetOffAlarm(makeFocused(), FIRE_AT, TEXT, 1)).toEqual({
      ok: false,
      reason: "schedule-failed",
    });
    expect(cancelLeaveAlarm).toHaveBeenCalledWith("alarm-new");
    expect(loadFocusedTrip()?.getOffAlarm).toBeUndefined();
  });

  it("drops a queued request once the rider has switched trains", async () => {
    saveFocusedTrip(makeFocused());
    let release!: () => void;
    scheduleLeaveAlarm.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ scheduled: true, alarmId: "first" });
        })
    );
    const first = setGetOffAlarm(makeFocused(), FIRE_AT, TEXT, 1);
    const queued = setGetOffAlarm(makeFocused(), FIRE_AT + 60_000, TEXT, 1);
    await vi.waitFor(() => expect(scheduleLeaveAlarm).toHaveBeenCalledTimes(1));
    saveFocusedTrip(makeFocused({ serviceDate: "2099-01-02" }));
    release();
    await first;
    expect(await queued).toEqual({ ok: false, reason: "no-focus" });
    expect(scheduleLeaveAlarm).toHaveBeenCalledTimes(1);
    expect(loadFocusedTrip()?.getOffAlarm).toBeUndefined();
  });

  it("cancels and forgets the alarm when turned off", async () => {
    const armed = {
      reminderAt: FIRE_AT,
      notificationId: 5,
      ...TEXT,
      alarmId: "a1",
    };
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    await clearGetOffAlarm(makeFocused());
    expect(cancelLeaveAlarm).toHaveBeenCalledWith("a1");
    expect(cancelNotification).toHaveBeenCalledWith(5);
    expect(loadFocusedTrip()?.getOffAlarm).toBeUndefined();
  });
});

describe("rescheduleGetOffAlarm", () => {
  const FIRE_AT = new Date(2099, 0, 1, 9, 0).getTime();
  const armed = {
    reminderAt: FIRE_AT,
    notificationId: 5,
    ...TEXT,
    alarmId: "old",
  };

  it("does nothing when the time and text are unchanged", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    await rescheduleGetOffAlarm(makeFocused(), FIRE_AT, TEXT, 1, FEED_AT);
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
  });

  it("moves the alarm and retires the old one when the train runs late", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    await rescheduleGetOffAlarm(makeFocused(), FIRE_AT + 4 * 60_000, TEXT, 1, FEED_AT);
    expect(cancelLeaveAlarm).toHaveBeenCalledWith("old");
    expect(loadFocusedTrip()?.getOffAlarm).toMatchObject({
      reminderAt: FIRE_AT + 4 * 60_000,
      alarmId: "alarm-new",
    });
  });

  it("leaves an alarm that has already rung alone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(FIRE_AT + 60_000);
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    await rescheduleGetOffAlarm(makeFocused(), FIRE_AT + 4 * 60_000, TEXT, 1, FEED_AT);
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
  });

  it("rolls back a re-arm when the rider turned the alarm off meanwhile", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    scheduleLeaveAlarm.mockImplementationOnce(async () => {
      saveFocusedTrip(makeFocused());
      return { scheduled: true, alarmId: "alarm-new" };
    });
    await rescheduleGetOffAlarm(makeFocused(), FIRE_AT + 4 * 60_000, TEXT, 1, FEED_AT);
    expect(cancelLeaveAlarm).toHaveBeenCalledWith("alarm-new");
    expect(loadFocusedTrip()?.getOffAlarm).toBeUndefined();
  });

  it("skips a re-arm worked out for a lead the rider has since changed", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: { ...armed, leadMinutes: 3 } }));
    await rescheduleGetOffAlarm(makeFocused(), FIRE_AT + 4 * 60_000, TEXT, 1, FEED_AT);
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
  });

  it("retires every superseded alarm when re-arms overlap", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    scheduleLeaveAlarm
      .mockResolvedValueOnce({ scheduled: true, alarmId: "a1" })
      .mockResolvedValueOnce({ scheduled: true, alarmId: "a2" });
    await Promise.all([
      rescheduleGetOffAlarm(makeFocused(), FIRE_AT + 2 * 60_000, TEXT, 1, FEED_AT),
      rescheduleGetOffAlarm(makeFocused(), FIRE_AT + 4 * 60_000, TEXT, 1, FEED_AT),
    ]);
    expect(cancelLeaveAlarm).toHaveBeenCalledWith("old");
    expect(cancelLeaveAlarm).toHaveBeenCalledWith("a1");
    expect(loadFocusedTrip()?.getOffAlarm).toMatchObject({
      reminderAt: FIRE_AT + 4 * 60_000,
      alarmId: "a2",
    });
  });
});

describe("push backend", () => {
  const FIRE_AT = new Date(2099, 0, 1, 9, 0).getTime();
  const armed = { reminderAt: FIRE_AT, leadMinutes: 1, notificationId: 5, ...TEXT, alarmId: "old" };

  it("is told when the alarm is armed, moved or turned off", async () => {
    saveFocusedTrip(makeFocused());
    await setGetOffAlarm(makeFocused(), FIRE_AT, TEXT, 1);
    expect(reRegisterPushForFocus).toHaveBeenLastCalledWith(
      expect.objectContaining({ getOffAlarm: expect.objectContaining({ reminderAt: FIRE_AT }) }),
    );
    await rescheduleGetOffAlarm(makeFocused(), FIRE_AT + 3 * 60_000, TEXT, 1, FEED_AT);
    expect(reRegisterPushForFocus).toHaveBeenLastCalledWith(
      expect.objectContaining({
        getOffAlarm: expect.objectContaining({ reminderAt: FIRE_AT + 3 * 60_000 }),
      }),
    );
    await clearGetOffAlarm(makeFocused());
    expect(reRegisterPushForFocus).toHaveBeenLastCalledWith(
      expect.objectContaining({ getOffAlarm: undefined }),
    );
  });

  it("takes up the time the backend moved the alarm to", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    alarmFireTime.mockResolvedValueOnce(FIRE_AT + 5 * 60_000);
    await adoptMovedGetOffAlarm(makeFocused());
    expect(alarmFireTime).toHaveBeenCalledWith("old");
    expect(loadFocusedTrip()?.getOffAlarm).toEqual({ ...armed, reminderAt: FIRE_AT + 5 * 60_000 });
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
    expect(reRegisterPushForFocus).toHaveBeenCalledTimes(1);
  });

  it("isn't undone by a feed the app fetched before the move, or just after", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    alarmFireTime.mockResolvedValueOnce(FIRE_AT + 5 * 60_000);
    const before = Date.now();
    await adoptMovedGetOffAlarm(makeFocused());
    const after = Date.now();

    await rescheduleGetOffAlarm(makeFocused(), FIRE_AT, TEXT, 1, before - 20 * 60_000);
    await rescheduleGetOffAlarm(makeFocused(), FIRE_AT, TEXT, 1, before + 59_000);
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
    expect(loadFocusedTrip()?.getOffAlarm?.reminderAt).toBe(FIRE_AT + 5 * 60_000);

    await rescheduleGetOffAlarm(makeFocused(), FIRE_AT, TEXT, 1, after + 60_000);
    expect(loadFocusedTrip()?.getOffAlarm).toMatchObject({
      reminderAt: FIRE_AT,
      alarmId: "alarm-new",
    });
  });

  it("keeps the stored time when the alarm hasn't moved", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    alarmFireTime.mockResolvedValueOnce(FIRE_AT);
    await adoptMovedGetOffAlarm(makeFocused());
    await adoptMovedGetOffAlarm(makeFocused());
    expect(loadFocusedTrip()?.getOffAlarm).toEqual(armed);
    expect(notifyChange).not.toHaveBeenCalled();
  });

  it("drops a moved time for an alarm the app replaced meanwhile", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: armed }));
    alarmFireTime.mockImplementationOnce(async () => {
      saveFocusedTrip(makeFocused({ getOffAlarm: { ...armed, alarmId: "newer" } }));
      return FIRE_AT + 5 * 60_000;
    });
    await adoptMovedGetOffAlarm(makeFocused());
    expect(loadFocusedTrip()?.getOffAlarm).toMatchObject({ alarmId: "newer", reminderAt: FIRE_AT });
  });

  it("has nothing to ask about an alert on the notification channel", async () => {
    saveFocusedTrip(makeFocused({ getOffAlarm: { ...armed, alarmId: undefined } }));
    await adoptMovedGetOffAlarm(makeFocused());
    expect(alarmFireTime).not.toHaveBeenCalled();
  });
});

describe("autoArmGetOffAlarm", () => {
  const FIRE_AT = new Date(2099, 0, 1, 9, 0).getTime();
  let day = 0;
  const freshTrip = () => makeFocused({ serviceDate: `2098-12-${String(++day).padStart(2, "0")}` });

  it("defaults on until the rider turns it off", () => {
    expect(loadStopAlarmDefault()).toBe(true);
    saveStopAlarmDefault(false);
    expect(loadStopAlarmDefault()).toBe(false);
    saveStopAlarmDefault(true);
    expect(loadStopAlarmDefault()).toBe(true);
  });

  it("arms the alarm unasked when alarms are already allowed", async () => {
    const trip = freshTrip();
    saveFocusedTrip(trip);
    await autoArmGetOffAlarm(trip, FIRE_AT, TEXT, 1);
    expect(loadFocusedTrip()?.getOffAlarm?.alarmId).toBe("alarm-new");
  });

  it("never prompts: skips when alarm access isn't granted yet", async () => {
    const trip = freshTrip();
    saveFocusedTrip(trip);
    checkAlarmAuth.mockResolvedValueOnce("denied");
    await autoArmGetOffAlarm(trip, FIRE_AT, TEXT, 1);
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
    expect(loadFocusedTrip()?.getOffAlarm).toBeUndefined();
  });

  it("never asks, even when falling back to a notification", async () => {
    const trip = freshTrip();
    saveFocusedTrip(trip);
    scheduleLeaveAlarm.mockResolvedValueOnce({ scheduled: false });
    await autoArmGetOffAlarm(trip, FIRE_AT, TEXT, 1);
    expect(scheduleLeaveAlarm).toHaveBeenCalledWith(expect.objectContaining({ prompt: false }));
    expect(ensureNotificationPermission).not.toHaveBeenCalled();
    expect(loadFocusedTrip()?.getOffAlarm).toBeUndefined();
  });

  it("uses notifications when the rider declined alarms but allows them", async () => {
    const trip = freshTrip();
    saveFocusedTrip(trip);
    checkAlarmAuth.mockResolvedValueOnce("denied");
    isAlarmAuthUndecided.mockResolvedValueOnce(false);
    hasNotificationPermission.mockResolvedValue(true);
    scheduleLeaveAlarm.mockResolvedValueOnce({ scheduled: false });
    await autoArmGetOffAlarm(trip, FIRE_AT, TEXT, 1);
    expect(ensureNotificationPermission).not.toHaveBeenCalled();
    expect(loadFocusedTrip()?.getOffAlarm).toMatchObject({ reminderAt: FIRE_AT });
    hasNotificationPermission.mockResolvedValue(false);
  });

  it("stays off once the rider has turned it off", async () => {
    const trip = freshTrip();
    saveFocusedTrip(trip);
    saveStopAlarmDefault(false);
    await autoArmGetOffAlarm(trip, FIRE_AT, TEXT, 1);
    expect(scheduleLeaveAlarm).not.toHaveBeenCalled();
  });

  it("arms a trip only once, so turning it off sticks", async () => {
    const trip = freshTrip();
    saveFocusedTrip(trip);
    await autoArmGetOffAlarm(trip, FIRE_AT, TEXT, 1);
    await clearGetOffAlarm(trip);
    await autoArmGetOffAlarm(trip, FIRE_AT, TEXT, 1);
    expect(scheduleLeaveAlarm).toHaveBeenCalledTimes(1);
    expect(loadFocusedTrip()?.getOffAlarm).toBeUndefined();
  });
});

describe("exit alarm lead", () => {
  const FIRE_AT = new Date(2099, 0, 1, 9, 0).getTime();

  it("offers only leads that can still ring in time", () => {
    const now = FIRE_AT - 3 * 60_000;
    expect(maxExitAlarmLead(FIRE_AT, 1, now)).toBe(2);
    expect(maxExitAlarmLead(FIRE_AT, 1, FIRE_AT - 30 * 60_000)).toBe(5);
    expect(maxExitAlarmLead(FIRE_AT, 3, FIRE_AT - 30_000)).toBe(3);
  });

  it("remembers the rider's pick, defaulting to a minute", () => {
    expect(loadExitAlarmLead()).toBe(1);
    saveExitAlarmLead(3);
    expect(loadExitAlarmLead()).toBe(3);
    saveExitAlarmLead(9);
    expect(loadExitAlarmLead()).toBe(1);
  });

  it("moves an armed alarm by the change in lead, keeping its live time", async () => {
    saveFocusedTrip(
      makeFocused({
        getOffAlarm: { reminderAt: FIRE_AT, leadMinutes: 1, notificationId: 5, ...TEXT, alarmId: "old" },
      })
    );
    expect(await changeGetOffAlarmLead(makeFocused(), 3)).toEqual({ ok: true });
    expect(loadFocusedTrip()?.getOffAlarm).toMatchObject({
      reminderAt: FIRE_AT - 2 * 60_000,
      leadMinutes: 3,
      alarmId: "alarm-new",
    });
    expect(cancelLeaveAlarm).toHaveBeenCalledWith("old");
  });

  it("treats an alarm armed before the lead was adjustable as a minute early", async () => {
    saveFocusedTrip(
      makeFocused({ getOffAlarm: { reminderAt: FIRE_AT, notificationId: 5, ...TEXT } })
    );
    await changeGetOffAlarmLead(makeFocused(), 2);
    expect(loadFocusedTrip()?.getOffAlarm?.reminderAt).toBe(FIRE_AT - 60_000);
  });
});

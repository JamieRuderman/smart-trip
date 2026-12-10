import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => false },
}));
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    schedule: vi.fn(),
    cancel: vi.fn(),
    checkPermissions: vi.fn(),
    requestPermissions: vi.fn(),
  },
}));

import {
  armWebTimer,
  cancelNotification,
  isReminderSupported,
  isIOSWebBrowser,
} from "./notificationScheduler";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("isReminderSupported (web)", () => {
  it("is true when the Notification API exists", () => {
    vi.stubGlobal("window", { Notification: function () {} });
    expect(isReminderSupported()).toBe(true);
  });
  it("is false when the Notification API is absent", () => {
    vi.stubGlobal("window", {});
    expect(isReminderSupported()).toBe(false);
  });
});

describe("isIOSWebBrowser", () => {
  it("detects iPhone UA", () => {
    vi.stubGlobal("navigator", { userAgent: "iPhone Safari" });
    expect(isIOSWebBrowser()).toBe(true);
  });
  it("is false for desktop UA", () => {
    vi.stubGlobal("navigator", { userAgent: "Macintosh Chrome" });
    expect(isIOSWebBrowser()).toBe(false);
  });
});

describe("web reminder timers", () => {
  const maxDelay = 2_147_483_647;
  const thirtyOneDays = 31 * 24 * 60 * 60 * 1000;
  const reminder = { id: 42, title: "Leave", body: "Board" };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { setTimeout, clearTimeout });
  });

  it("waits for the actual target after a timeout longer than the browser limit", () => {
    const fired = vi.fn();
    armWebTimer({ ...reminder, at: Date.now() + thirtyOneDays }, fired);

    vi.advanceTimersByTime(maxDelay);
    expect(fired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(thirtyOneDays - maxDelay - 1);
    expect(fired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fired).toHaveBeenCalledTimes(1);
  });

  it("can cancel a long timer after its first interval finishes", async () => {
    const fired = vi.fn();
    armWebTimer({ ...reminder, at: Date.now() + thirtyOneDays }, fired);

    vi.advanceTimersByTime(maxDelay);
    await expect(cancelNotification(reminder.id)).resolves.toBe(true);
    vi.advanceTimersByTime(thirtyOneDays - maxDelay);
    expect(fired).not.toHaveBeenCalled();
  });
});

it("reports when native notification cancellation fails", async () => {
  vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
  vi.mocked(LocalNotifications.cancel).mockRejectedValueOnce(new Error("unavailable"));
  await expect(cancelNotification(42)).resolves.toBe(false);
});

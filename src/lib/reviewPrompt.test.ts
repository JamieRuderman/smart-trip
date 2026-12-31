// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const requestReview = vi.fn();
let native = true;
let platform = "ios";
let active = true;
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => native, getPlatform: () => platform } }));
vi.mock("@capacitor/app", () => ({ App: { getState: async () => ({ isActive: active }) } }));
vi.mock("@capawesome/capacitor-app-review", () => ({ AppReview: { requestReview: () => requestReview() } }));

import {
  DAYS_BETWEEN_ASKS,
  HOURS_AFTER_TRIP_TO_ASK,
  isReviewDue,
  isSmoothTrip,
  loadReviewPromptState,
  markRoughTrip,
  markReviewAsked,
  recordCompletedTrip,
  requestReviewIfDue,
  storeReviewUrl,
} from "./reviewPrompt";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 4, 18);

describe("isSmoothTrip", () => {
  it("counts a trip with no live data or a small delay", () => {
    expect(isSmoothTrip(null)).toBe(true);
    expect(isSmoothTrip({ isCanceled: false, arrivalDelayMinutes: 5 })).toBe(true);
  });

  it("skips canceled and late trips", () => {
    expect(isSmoothTrip({ isCanceled: true })).toBe(false);
    expect(isSmoothTrip({ isCanceled: false, arrivalDelayMinutes: 6 })).toBe(false);
    expect(isSmoothTrip({ isCanceled: false, delayMinutes: 8 })).toBe(false);
    expect(isSmoothTrip({ isCanceled: false, delayMinutes: 3, arrivalDelayMinutes: 9 })).toBe(false);
  });
});

describe("isReviewDue", () => {
  it("waits for the first trip", () => {
    expect(isReviewDue({ completedTrips: 0, lastCompletedAt: T0 }, T0)).toBe(false);
    expect(isReviewDue({ completedTrips: 1, lastCompletedAt: T0 }, T0)).toBe(true);
  });

  it("only asks soon after a trip", () => {
    const state = { completedTrips: 3, lastCompletedAt: T0 };
    expect(isReviewDue(state, T0 + HOURS_AFTER_TRIP_TO_ASK * HOUR)).toBe(true);
    expect(isReviewDue(state, T0 + HOURS_AFTER_TRIP_TO_ASK * HOUR + 1)).toBe(false);
    expect(isReviewDue({ completedTrips: 3 }, T0)).toBe(false);
  });

  it("asks again only after enough days and trips", () => {
    const asked = { lastAskedAt: T0, tripsAtLastAsk: 3 };
    const later = T0 + DAYS_BETWEEN_ASKS * DAY;
    expect(isReviewDue({ ...asked, completedTrips: 8, lastCompletedAt: later - DAY }, later - DAY)).toBe(false);
    expect(isReviewDue({ ...asked, completedTrips: 7, lastCompletedAt: later }, later)).toBe(false);
    expect(isReviewDue({ ...asked, completedTrips: 8, lastCompletedAt: later }, later)).toBe(true);
  });
});

describe("requestReviewIfDue", () => {
  beforeEach(() => {
    localStorage.clear();
    requestReview.mockReset().mockResolvedValue(undefined);
    native = true;
    active = true;
  });

  it("asks once after the first trip and remembers it", async () => {
    expect(await requestReviewIfDue(T0)).toBe(false);
    recordCompletedTrip("a", T0);
    expect(await requestReviewIfDue(T0 + HOUR)).toBe(true);
    expect(await requestReviewIfDue(T0 + HOUR)).toBe(false);
    expect(requestReview).toHaveBeenCalledTimes(1);
    expect(loadReviewPromptState()).toMatchObject({ lastAskedAt: T0 + HOUR, tripsAtLastAsk: 1 });
  });

  it("does not ask a rider who just opened the store from the menu", async () => {
    recordCompletedTrip("a", T0);
    markReviewAsked(T0);
    expect(await requestReviewIfDue(T0 + HOUR)).toBe(false);
    expect(requestReview).not.toHaveBeenCalled();
  });

  it("never asks on the web", async () => {
    native = false;
    for (let i = 0; i < 3; i++) recordCompletedTrip(`trip-${i}`, T0);
    expect(await requestReviewIfDue(T0)).toBe(false);
    expect(requestReview).not.toHaveBeenCalled();
  });

  it("waits while the app is in the background", async () => {
    active = false;
    for (let i = 0; i < 3; i++) recordCompletedTrip(`trip-${i}`, T0);
    expect(await requestReviewIfDue(T0)).toBe(false);
    active = true;
    expect(await requestReviewIfDue(T0)).toBe(true);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it("does not count a trip that was ever late or canceled", () => {
    markRoughTrip("late");
    recordCompletedTrip("late", T0);
    expect(loadReviewPromptState()).toEqual({ completedTrips: 0 });
    markRoughTrip("late");
    recordCompletedTrip("on-time", T0);
    expect(loadReviewPromptState()).toMatchObject({ completedTrips: 1, roughTripKey: undefined });
  });

  it("ignores fields it cannot read", () => {
    localStorage.setItem("smart-train-review-prompt", JSON.stringify({ completedTrips: 4, lastCompletedAt: "x" }));
    expect(loadReviewPromptState()).toEqual({ completedTrips: 4 });
    localStorage.setItem("smart-train-review-prompt", "{not json");
    expect(loadReviewPromptState()).toEqual({ completedTrips: 0 });
  });

  it("does not ask again after a failed request", async () => {
    requestReview.mockRejectedValue(new Error("unavailable"));
    for (let i = 0; i < 3; i++) recordCompletedTrip(`trip-${i}`, T0);
    expect(await requestReviewIfDue(T0)).toBe(false);
    expect(await requestReviewIfDue(T0)).toBe(false);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });
});

describe("storeReviewUrl", () => {
  it("opens the review page of the app's own store, and nothing on the web", () => {
    native = true;
    platform = "ios";
    expect(storeReviewUrl()).toMatch(/^https:\/\/apps\.apple\.com\/.*\?action=write-review$/);
    platform = "android";
    expect(storeReviewUrl()).toContain("play.google.com");
    native = false;
    expect(storeReviewUrl()).toBeNull();
  });
});

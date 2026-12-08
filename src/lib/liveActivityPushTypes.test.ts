import { describe, it, expect } from "vitest";
import {
  isLiveActivityRegistration,
  isLiveActivityTokenPayload,
  isRegistrationWithinHorizon,
  MAX_ID_LENGTH,
  MAX_REGISTRATION_DURATION_MS,
  MAX_REGISTRATION_FUTURE_MS,
  MAX_REGISTRATION_PAST_MS,
  type LiveActivityRegistration,
} from "./liveActivityPushTypes";

const VALID_REG = {
  id: "trip-7-2026-06-09",
  tripNumber: 7,
  serviceDate: "2026-06-09",
  fromStation: "Larkspur",
  toStation: "Santa Rosa Downtown",
  direction: "northbound",
  scheduledDeparture: "08:30",
  scheduledArrival: "09:45",
  departureEpochMs: 1_780_000_000_000,
  arrivalEpochMs: 1_780_004_500_000,
};

describe("isLiveActivityRegistration", () => {
  it("accepts a well-formed registration", () => {
    expect(isLiveActivityRegistration(VALID_REG)).toBe(true);
  });

  it("rejects a bad direction", () => {
    expect(isLiveActivityRegistration({ ...VALID_REG, direction: "east" })).toBe(false);
  });

  it("rejects a malformed serviceDate", () => {
    expect(isLiveActivityRegistration({ ...VALID_REG, serviceDate: "2026/06/09" })).toBe(false);
  });

  it.each(["id", "tripNumber", "departureEpochMs", "arrivalEpochMs"])(
    "rejects when %s is missing",
    (key) => {
      const bad = { ...VALID_REG } as Record<string, unknown>;
      delete bad[key];
      expect(isLiveActivityRegistration(bad)).toBe(false);
    },
  );

  it("accepts a ferry boarding at or before the train's departure", () => {
    expect(
      isLiveActivityRegistration({
        ...VALID_REG,
        boardingEpochMs: VALID_REG.departureEpochMs - 40 * 60_000,
      }),
    ).toBe(true);
    expect(
      isLiveActivityRegistration({
        ...VALID_REG,
        boardingEpochMs: VALID_REG.departureEpochMs + 60_000,
      }),
    ).toBe(false);
  });

  it("rejects non-objects", () => {
    expect(isLiveActivityRegistration(null)).toBe(false);
    expect(isLiveActivityRegistration("x")).toBe(false);
  });

  it("accepts an optional originStartTime and rejects a non-string one", () => {
    expect(
      isLiveActivityRegistration({ ...VALID_REG, originStartTime: "07:55" }),
    ).toBe(true);
    expect(
      isLiveActivityRegistration({ ...VALID_REG, originStartTime: 755 }),
    ).toBe(false);
  });

  it("accepts an optional tripId and rejects a non-string, empty, or oversized one", () => {
    expect(
      isLiveActivityRegistration({ ...VALID_REG, tripId: "t_6153581_b_86615_tn_0" }),
    ).toBe(true);
    expect(isLiveActivityRegistration({ ...VALID_REG, tripId: 6153581 })).toBe(false);
    expect(isLiveActivityRegistration({ ...VALID_REG, tripId: "" })).toBe(false);
    expect(
      isLiveActivityRegistration({ ...VALID_REG, tripId: "t".repeat(MAX_ID_LENGTH + 1) }),
    ).toBe(false);
  });

  it("accepts an optional reminderLeadMinutes and rejects bad ones", () => {
    expect(
      isLiveActivityRegistration({ ...VALID_REG, reminderLeadMinutes: 15 }),
    ).toBe(true);
    expect(
      isLiveActivityRegistration({ ...VALID_REG, reminderLeadMinutes: 0 }),
    ).toBe(true);
    expect(
      isLiveActivityRegistration({ ...VALID_REG, reminderLeadMinutes: -5 }),
    ).toBe(false);
    expect(
      isLiveActivityRegistration({ ...VALID_REG, reminderLeadMinutes: "15" }),
    ).toBe(false);
  });

  it("accepts an optional activityStartEpochMs before departure", () => {
    expect(
      isLiveActivityRegistration({
        ...VALID_REG,
        activityStartEpochMs: VALID_REG.departureEpochMs - 75 * 60_000,
      }),
    ).toBe(true);
  });

  it("rejects an activityStartEpochMs at/after departure", () => {
    // It's when the activity APPEARS and the DO sleeps until it — at/after
    // departure it would park the alarm past the flip the activity exists for.
    expect(
      isLiveActivityRegistration({
        ...VALID_REG,
        activityStartEpochMs: VALID_REG.departureEpochMs,
      }),
    ).toBe(false);
    expect(
      isLiveActivityRegistration({
        ...VALID_REG,
        activityStartEpochMs: VALID_REG.departureEpochMs + 60_000,
      }),
    ).toBe(false);
    expect(
      isLiveActivityRegistration({ ...VALID_REG, activityStartEpochMs: "soon" }),
    ).toBe(false);
  });

  it("rejects oversized strings (public endpoint, bounded junk)", () => {
    expect(
      isLiveActivityRegistration({ ...VALID_REG, id: "x".repeat(200) }),
    ).toBe(false);
    expect(
      isLiveActivityRegistration({ ...VALID_REG, fromStation: "x".repeat(100) }),
    ).toBe(false);
    expect(
      isLiveActivityRegistration({ ...VALID_REG, scheduledDeparture: "x".repeat(20) }),
    ).toBe(false);
  });

  it("rejects arrival at or before departure", () => {
    expect(
      isLiveActivityRegistration({
        ...VALID_REG,
        arrivalEpochMs: VALID_REG.departureEpochMs,
      }),
    ).toBe(false);
    expect(
      isLiveActivityRegistration({
        ...VALID_REG,
        arrivalEpochMs: VALID_REG.departureEpochMs - 1,
      }),
    ).toBe(false);
  });
});

describe("isLiveActivityRegistration alarms", () => {
  const exitAlarm = {
    alarmId: "6F1C2B0E-0000-4000-8000-000000000001",
    deviceToken: "ab12cd34",
    leadMinutes: 2,
    fireAtEpochMs: VALID_REG.arrivalEpochMs - 120_000,
  };

  it("accepts a registration carrying an exit alarm and a leave alarm", () => {
    expect(isLiveActivityRegistration({ ...VALID_REG, exitAlarm })).toBe(true);
    expect(isLiveActivityRegistration({ ...VALID_REG, exitAlarm, leaveAlarm: exitAlarm })).toBe(
      true,
    );
  });

  it("rejects a malformed leave alarm", () => {
    expect(
      isLiveActivityRegistration({ ...VALID_REG, leaveAlarm: { ...exitAlarm, deviceToken: "" } }),
    ).toBe(false);
  });

  it.each([
    { name: "a missing alarm id", bad: { ...exitAlarm, alarmId: undefined } },
    { name: "a device token that isn't hex", bad: { ...exitAlarm, deviceToken: "ab/../12" } },
    { name: "a negative lead", bad: { ...exitAlarm, leadMinutes: -1 } },
    { name: "a fire time that isn't a number", bad: { ...exitAlarm, fireAtEpochMs: "soon" } },
  ])("rejects $name", ({ bad }) => {
    expect(isLiveActivityRegistration({ ...VALID_REG, exitAlarm: bad })).toBe(false);
  });
});

describe("isRegistrationWithinHorizon", () => {
  const now = 1_780_000_000_000;
  const reg = (
    departureEpochMs: number,
    arrivalEpochMs: number,
  ): LiveActivityRegistration => ({
    ...VALID_REG,
    direction: "northbound",
    departureEpochMs,
    arrivalEpochMs,
  });

  it("accepts a normal same-day trip", () => {
    expect(
      isRegistrationWithinHorizon(reg(now + 30 * 60_000, now + 120 * 60_000), now),
    ).toBe(true);
  });

  it("accepts a trip that just started (within the past grace)", () => {
    expect(
      isRegistrationWithinHorizon(reg(now - 60 * 60_000, now + 30 * 60_000), now),
    ).toBe(true);
  });

  it("rejects a departure too far in the future (DoS lifetime cap)", () => {
    expect(
      isRegistrationWithinHorizon(
        reg(now + MAX_REGISTRATION_FUTURE_MS + 60_000, now + MAX_REGISTRATION_FUTURE_MS + 120_000),
        now,
      ),
    ).toBe(false);
  });

  it("rejects a departure too far in the past", () => {
    expect(
      isRegistrationWithinHorizon(
        reg(now - MAX_REGISTRATION_PAST_MS - 60_000, now + 30 * 60_000),
        now,
      ),
    ).toBe(false);
  });

  it("rejects an absurd trip duration", () => {
    expect(
      isRegistrationWithinHorizon(
        reg(now, now + MAX_REGISTRATION_DURATION_MS + 60_000),
        now,
      ),
    ).toBe(false);
  });
});

describe("isLiveActivityTokenPayload", () => {
  it("accepts a well-formed token payload", () => {
    expect(
      isLiveActivityTokenPayload({ id: "trip-7", activityId: "sys-1", token: "abc" }),
    ).toBe(true);
  });

  it("rejects an empty token", () => {
    expect(
      isLiveActivityTokenPayload({ id: "trip-7", activityId: "sys-1", token: "" }),
    ).toBe(false);
  });

  it("rejects a missing id", () => {
    expect(isLiveActivityTokenPayload({ activityId: "sys-1", token: "abc" })).toBe(false);
  });

  it("rejects an oversized token", () => {
    expect(
      isLiveActivityTokenPayload({
        id: "trip-7",
        activityId: "sys-1",
        token: "a".repeat(600),
      }),
    ).toBe(false);
  });

  it("rejects a non-hex token (URL-metacharacter injection guard)", () => {
    for (const token of ["abc/../x", "dead?beef", "ghijkl", "ab cd"]) {
      expect(
        isLiveActivityTokenPayload({ id: "trip-7", activityId: "sys-1", token }),
      ).toBe(false);
    }
    // A normal hex token still passes.
    expect(
      isLiveActivityTokenPayload({ id: "trip-7", activityId: "sys-1", token: "00ffAB12" }),
    ).toBe(true);
  });
});

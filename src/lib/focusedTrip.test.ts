// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bundledSchedulePayload } from "@/data/scheduleData";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));

import {
  anchorLiveTime,
  loadFocusedTrip,
  saveFocusedTrip,
  migrateLegacyReminders,
  reconstructFocusedTrip,
  focusedArrivalInstant,
  focusedBoardingInstant,
  focusedDepartureInstant,
  focusedTripClearInstant,
  focusedTripIsLeg,
  isFocusedTrainToday,
  keepsFerry,
  replacementRun,
  FOCUSED_TRIP_STORAGE_KEY,
  type FocusedTrip,
} from "./focusedTrip";
import { getFilteredTrips, getTodayScheduleType, setScheduleData } from "@/lib/scheduleUtils";
import { toLocalDateKey } from "@/lib/timeUtils";
import stations from "@/data/stations";
import type { Station } from "@/types/smartSchedule";
import type { TripRealtimeStatus } from "@/types/gtfsRt";

const FROM = stations[0];
const TO = stations[stations.length - 1];
const SAMPLE = getFilteredTrips(FROM, TO, "weekday")[0];

function makeFocused(overrides: Partial<FocusedTrip> = {}): FocusedTrip {
  return {
    source: "user",
    tripNumber: SAMPLE.trip,
    fromStation: FROM,
    toStation: TO,
    scheduleType: "weekday",
    serviceDate: "2099-01-01",
    reminder: null,
    ...overrides,
  };
}

describe("focusedTrip storage", () => {
  beforeEach(() => localStorage.clear());

  it("round-trips a record (future service date)", () => {
    const f = makeFocused();
    saveFocusedTrip(f);
    expect(loadFocusedTrip()).toEqual(f);
  });

  it("returns null when empty", () => {
    expect(loadFocusedTrip()).toBeNull();
  });

  it("clears a record whose service-date arrival has passed", () => {
    saveFocusedTrip(makeFocused({ serviceDate: "2020-01-01" }));
    expect(loadFocusedTrip()).toBeNull();
    expect(localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY)).toBeNull();
  });

  it("leaves an unresolved trip in storage for schedule reconciliation", () => {
    saveFocusedTrip(makeFocused({ tripNumber: 999999 }));
    expect(loadFocusedTrip()).toBeNull();
    expect(localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY)).not.toBeNull();
  });

  it("rejects malformed JSON", () => {
    localStorage.setItem(FOCUSED_TRIP_STORAGE_KEY, "{not json");
    expect(loadFocusedTrip()).toBeNull();
  });

  it("rejects a record missing serviceDate", () => {
    const bad = makeFocused() as unknown as Record<string, unknown>;
    delete bad.serviceDate;
    localStorage.setItem(FOCUSED_TRIP_STORAGE_KEY, JSON.stringify(bad));
    expect(loadFocusedTrip()).toBeNull();
  });

  it("clears when saving null", () => {
    saveFocusedTrip(makeFocused());
    saveFocusedTrip(null);
    expect(loadFocusedTrip()).toBeNull();
  });

  it("round-trips an optional liveActivityId", () => {
    const f = makeFocused({ liveActivityId: "trip-activity-1" });
    saveFocusedTrip(f);
    expect(loadFocusedTrip()).toEqual(f);
  });

  it("rejects a non-string liveActivityId", () => {
    const bad = makeFocused() as unknown as Record<string, unknown>;
    bad.liveActivityId = 123;
    localStorage.setItem(FOCUSED_TRIP_STORAGE_KEY, JSON.stringify(bad));
    expect(loadFocusedTrip()).toBeNull();
  });

  it("round-trips an optional liveActivityScheduledFor", () => {
    const f = makeFocused({
      liveActivityId: "trip-activity-1",
      liveActivityScheduledFor: Date.now() + 60 * 60_000,
    });
    saveFocusedTrip(f);
    expect(loadFocusedTrip()).toEqual(f);
  });

  it("rejects a non-numeric liveActivityScheduledFor", () => {
    // A malformed value would break ensureActivityForFocus's strict instant
    // comparison and churn the pending activity on every ensure.
    const bad = makeFocused() as unknown as Record<string, unknown>;
    bad.liveActivityScheduledFor = "soon";
    localStorage.setItem(FOCUSED_TRIP_STORAGE_KEY, JSON.stringify(bad));
    expect(loadFocusedTrip()).toBeNull();
  });

  it("round-trips the activity commit time and dismissal flag", () => {
    const f = makeFocused({
      liveActivityId: "trip-activity-1",
      liveActivityCommittedAt: Date.now(),
      liveActivityDismissed: true,
    });
    saveFocusedTrip(f);
    expect(loadFocusedTrip()).toEqual(f);
  });

  it("rejects a malformed activity commit time or dismissal flag", () => {
    for (const [key, value] of [
      ["liveActivityCommittedAt", "now"],
      ["liveActivityDismissed", false],
    ] as const) {
      const bad = makeFocused() as unknown as Record<string, unknown>;
      bad[key] = value;
      localStorage.setItem(FOCUSED_TRIP_STORAGE_KEY, JSON.stringify(bad));
      expect(loadFocusedTrip()).toBeNull();
    }
  });

  it("leaves an armed, still-future reminder untouched", () => {
    const f = makeFocused({
      reminder: {
        leadMinutes: 15,
        reminderAt: Date.now() + 60 * 60_000,
        notificationId: 7,
        title: "t",
        body: "b",
      },
    });
    saveFocusedTrip(f);
    const loaded = loadFocusedTrip();
    expect(loaded?.reminder?.firedAt).toBeUndefined();
    expect(loaded).toEqual(f);
  });

  it("stamps firedAt (keeping the reminder) once reminderAt has passed", () => {
    const f = makeFocused({
      reminder: {
        leadMinutes: 15,
        reminderAt: Date.now() - 60_000,
        notificationId: 7,
        title: "t",
        body: "b",
      },
    });
    saveFocusedTrip(f);
    const loaded = loadFocusedTrip();
    // Reminder is preserved (not dropped) so the card can show "time to go".
    expect(loaded?.reminder).not.toBeNull();
    expect(loaded?.reminder?.leadMinutes).toBe(15);
    expect(typeof loaded?.reminder?.firedAt).toBe("number");
    // Persisted, so a re-read sees the same fired stamp.
    expect(loadFocusedTrip()?.reminder?.firedAt).toBe(loaded?.reminder?.firedAt);
  });

  it("does not re-stamp firedAt on a reminder that already fired", () => {
    const firedAt = Date.now() - 5 * 60_000;
    const f = makeFocused({
      reminder: {
        leadMinutes: 15,
        reminderAt: Date.now() - 10 * 60_000,
        notificationId: 7,
        title: "t",
        body: "b",
        firedAt,
      },
    });
    saveFocusedTrip(f);
    expect(loadFocusedTrip()?.reminder?.firedAt).toBe(firedAt);
  });
});

describe("focusedArrivalInstant / focusedDepartureInstant", () => {
  it("resolves arrival after departure on the same service date", () => {
    const f = makeFocused();
    const dep = focusedDepartureInstant(f);
    const arr = focusedArrivalInstant(f);
    expect(dep).not.toBeNull();
    expect(arr).not.toBeNull();
    // SAMPLE is a normal (non-overnight) daytime run: arrival is after departure.
    expect(arr!).toBeGreaterThan(dep!);
  });

  it("returns null when the trip is no longer in the schedule", () => {
    expect(focusedArrivalInstant(makeFocused({ tripNumber: 999999 }))).toBeNull();
  });
});

describe("trips that start or end with the SF ferry", () => {
  beforeEach(() => localStorage.clear());

  const FROM_SF = getFilteredTrips(TO, FROM, "weekday", true, "weekday")[0];
  const focusFromSf = makeFocused({
    tripNumber: FROM_SF.trip,
    fromStation: TO,
    toStation: FROM,
    viaFerry: true,
  });

  it("boards a trip from SF at its ferry, whatever the train's live time", () => {
    const [h, m] = FROM_SF.inboundFerry!.depart.split(":").map(Number);
    const ferryAt = new Date(2099, 0, 1, h, m).getTime();
    expect(focusedBoardingInstant(focusFromSf)).toBe(ferryAt);
    expect(focusedBoardingInstant(focusFromSf, "23:59")).toBe(ferryAt);
  });

  it("boards any other trip at the train, moved to its live departure", () => {
    const f = makeFocused();
    const scheduled = focusedDepartureInstant(f)!;
    expect(focusedBoardingInstant(f)).toBe(scheduled);
    expect(focusedBoardingInstant(f, "23:59")).toBe(anchorLiveTime(scheduled, "23:59"));
  });

  it("rebuilds the trip with its ferry only on a ferry leg", () => {
    expect(reconstructFocusedTrip(focusFromSf)?.inboundFerry).toEqual(FROM_SF.inboundFerry);
    expect(
      reconstructFocusedTrip({ ...focusFromSf, viaFerry: undefined })?.inboundFerry,
    ).toBeUndefined();
  });

  it("round-trips the ferry flag and rejects any other value", () => {
    saveFocusedTrip(focusFromSf);
    expect(loadFocusedTrip()).toEqual(focusFromSf);
    localStorage.setItem(
      FOCUSED_TRIP_STORAGE_KEY,
      JSON.stringify({ ...focusFromSf, viaFerry: false }),
    );
    expect(loadFocusedTrip()).toBeNull();
  });

  it("tells a ferry leg apart from the same stations without it", () => {
    expect(focusedTripIsLeg(focusFromSf, TO, FROM, "weekday", true)).toBe(true);
    expect(focusedTripIsLeg(focusFromSf, TO, FROM, "weekday")).toBe(false);
    expect(focusedTripIsLeg(makeFocused(), FROM, TO, "weekday", true)).toBe(false);
  });
});

describe("focusedTripClearInstant", () => {
  const SCHED = new Date(2026, 5, 9, 9, 24, 0, 0).getTime();
  const GRACE = 2 * 60_000;

  it("clears at scheduled arrival + grace when on time (live == scheduled)", () => {
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: SCHED,
        liveArrivalAt: SCHED,
        feedLoaded: true,
        graceMs: GRACE,
      }),
    ).toBe(SCHED + GRACE);
  });

  it("waits for live arrival + grace when the train is delayed (no early clear)", () => {
    const late = SCHED + 10 * 60_000;
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: SCHED,
        liveArrivalAt: late,
        feedLoaded: true,
        graceMs: GRACE,
      }),
    ).toBe(late + GRACE);
  });

  it("never clears before scheduled + grace even if live runs early", () => {
    const early = SCHED - 5 * 60_000;
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: SCHED,
        liveArrivalAt: early,
        feedLoaded: true,
        graceMs: GRACE,
      }),
    ).toBe(SCHED + GRACE);
  });

  it("falls back to scheduled + grace once the feed is loaded but has no live arrival (train passed the stop)", () => {
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: SCHED,
        liveArrivalAt: null,
        feedLoaded: true,
        graceMs: GRACE,
      }),
    ).toBe(SCHED + GRACE);
  });

  it("waits for a cancelled train's delayed reminder to ring", () => {
    const reminderAt = SCHED + 15 * 60_000;
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: SCHED,
        liveArrivalAt: null,
        reminderAt,
        feedLoaded: true,
        graceMs: GRACE,
      }),
    ).toBe(reminderAt + GRACE);
  });

  it("defers (null) while the vehicle position shows the train still short of the destination", () => {
    // Delayed run past its scheduled arrival whose arrival prediction dropped
    // out of the trip updates feed — the positions feed is the only evidence
    // it's still en route, and it must veto the scheduled+grace fallback.
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: SCHED,
        liveArrivalAt: null,
        feedLoaded: true,
        graceMs: GRACE,
        vehicleShortOfDestination: true,
      }),
    ).toBeNull();
    // The veto also outranks a stale last-seen live arrival.
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: SCHED,
        liveArrivalAt: SCHED + 5 * 60_000,
        feedLoaded: true,
        graceMs: GRACE,
        vehicleShortOfDestination: true,
      }),
    ).toBeNull();
  });

  it("resumes the normal clear rules once the vehicle is no longer short of the destination", () => {
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: SCHED,
        liveArrivalAt: null,
        feedLoaded: true,
        graceMs: GRACE,
        vehicleShortOfDestination: false,
      }),
    ).toBe(SCHED + GRACE);
  });

  it("defers (null) when the feed has not loaded yet, so a delayed run isn't cleared early on boot", () => {
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: SCHED,
        liveArrivalAt: null,
        feedLoaded: false,
        graceMs: GRACE,
      }),
    ).toBeNull();
  });

  it("returns null without a scheduled arrival", () => {
    expect(
      focusedTripClearInstant({
        scheduledArrivalAt: null,
        liveArrivalAt: null,
        feedLoaded: true,
        graceMs: GRACE,
      }),
    ).toBeNull();
  });
});

describe("anchorLiveTime", () => {
  // Static anchor: 2026-06-09 08:30 local.
  const STATIC = new Date(2026, 5, 9, 8, 30, 0, 0).getTime();

  it("anchors a same-day live time onto the static instant's day", () => {
    expect(anchorLiveTime(STATIC, "08:34")).toBe(
      new Date(2026, 5, 9, 8, 34, 0, 0).getTime(),
    );
  });

  it("keeps a live time slightly before the static one on the same day", () => {
    expect(anchorLiveTime(STATIC, "08:28")).toBe(
      new Date(2026, 5, 9, 8, 28, 0, 0).getTime(),
    );
  });

  it("rolls forward when the static instant is just before midnight", () => {
    const lateStatic = new Date(2026, 5, 9, 23, 55, 0, 0).getTime();
    // Live 00:10 belongs to the NEXT calendar day (closest to the anchor).
    expect(anchorLiveTime(lateStatic, "00:10")).toBe(
      new Date(2026, 5, 10, 0, 10, 0, 0).getTime(),
    );
  });

  it("rolls backward when the static instant is just after midnight", () => {
    const overnightStatic = new Date(2026, 5, 10, 0, 5, 0, 0).getTime();
    // Live 23:58 belongs to the PREVIOUS calendar day.
    expect(anchorLiveTime(overnightStatic, "23:58")).toBe(
      new Date(2026, 5, 9, 23, 58, 0, 0).getTime(),
    );
  });

  it("strips schedule markers from the live time", () => {
    expect(anchorLiveTime(STATIC, "08:45*")).toBe(
      new Date(2026, 5, 9, 8, 45, 0, 0).getTime(),
    );
  });
});

describe("isFocusedTrainToday", () => {
  // A Wednesday; FROM → TO (Windsor → Larkspur) is southbound.
  const now = new Date(2026, 2, 11, 8, 0);
  const today = makeFocused({
    scheduleType: getTodayScheduleType(now),
    serviceDate: toLocalDateKey(now),
  });

  it("matches the focused run's number and direction on its service day", () => {
    expect(isFocusedTrainToday(today, SAMPLE.trip, true, now)).toBe(true);
  });

  it("rejects another train, the opposite direction, or no focus", () => {
    expect(isFocusedTrainToday(today, SAMPLE.trip + 1, true, now)).toBe(false);
    expect(isFocusedTrainToday(today, SAMPLE.trip, false, now)).toBe(false);
    expect(isFocusedTrainToday(null, SAMPLE.trip, true, now)).toBe(false);
  });

  it("rejects a same-numbered focus on the other schedule type", () => {
    const other = today.scheduleType === "weekday" ? "weekend" : "weekday";
    expect(
      isFocusedTrainToday({ ...today, scheduleType: other }, SAMPLE.trip, true, now),
    ).toBe(false);
  });

  it("rejects a same-schedule focus on a later service day", () => {
    const tomorrow = { ...today, serviceDate: "2026-03-12" };
    expect(isFocusedTrainToday(tomorrow, SAMPLE.trip, true, now)).toBe(false);
  });
});

describe("focusedTripIsLeg", () => {
  const focused = makeFocused();

  it("matches the focused leg on its schedule", () => {
    expect(focusedTripIsLeg(focused, FROM, TO, "weekday")).toBe(true);
  });

  it("rejects the same train on another leg in the same direction", () => {
    expect(focusedTripIsLeg(focused, stations[1], TO, "weekday")).toBe(false);
    expect(focusedTripIsLeg(focused, FROM, stations[stations.length - 2], "weekday")).toBe(false);
  });

  it("rejects the reversed leg", () => {
    expect(focusedTripIsLeg(focused, TO, FROM, "weekday")).toBe(false);
  });

  it("rejects the other schedule type or no focus", () => {
    expect(focusedTripIsLeg(focused, FROM, TO, "weekend")).toBe(false);
    expect(focusedTripIsLeg(null, FROM, TO, "weekday")).toBe(false);
  });
});

describe("reconstructFocusedTrip", () => {
  it("finds the trip for the focused leg + number", () => {
    expect(reconstructFocusedTrip(makeFocused())?.trip).toBe(SAMPLE.trip);
  });

  it("returns null when the trip is gone", () => {
    expect(reconstructFocusedTrip(makeFocused({ tripNumber: 999999 }))).toBeNull();
  });
});

const LEGACY_KEY = "smart-train-departure-reminders";

describe("migrateLegacyReminders", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => setScheduleData(bundledSchedulePayload, "bundled"));

  it("uses weekend service when migrating a reminder on a holiday Monday", () => {
    const serviceDate = "2099-05-25";
    setScheduleData({
      ...bundledSchedulePayload,
      serviceCalendars: { smart: { [serviceDate]: "weekend" }, ferry: {} },
    }, "bundled");
    const [trip] = getFilteredTrips(FROM, TO, "weekend");
    const [hours, minutes] = trip.departureTime.split(":").map(Number);
    const departureAt = new Date(2099, 4, 25, hours, minutes).getTime();
    localStorage.setItem(LEGACY_KEY, JSON.stringify([{
      id: 19,
      tripNumber: trip.trip,
      fromStation: FROM,
      toStation: TO,
      departureAt,
      reminderAt: departureAt - 10 * 60_000,
      leadMinutes: 10,
      title: "Leave",
      body: "Board",
    }]));

    expect(migrateLegacyReminders()?.scheduleType).toBe("weekend");
    expect(loadFocusedTrip()?.reminder?.notificationId).toBe(19);
  });

  it("promotes the most-recent future reminder with serviceDate + notificationId", () => {
    const future = Date.now() + 40 * 60_000;
    localStorage.setItem(
      LEGACY_KEY,
      JSON.stringify([
        {
          id: 1,
          tripNumber: SAMPLE.trip,
          fromStation: FROM,
          toStation: TO,
          departureAt: future,
          reminderAt: future - 10 * 60_000,
          leadMinutes: 10,
          title: "t",
          body: "b",
        },
      ]),
    );
    const m = migrateLegacyReminders();
    expect(m?.tripNumber).toBe(SAMPLE.trip);
    expect(m?.serviceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Reuses the legacy reminder's own id — that's the id the OS scheduled the
    // pre-upgrade notification under, so keeping it lets Stop/cancel reach it.
    expect(m?.reminder?.notificationId).toBe(1);
    expect(m).not.toHaveProperty("departureAt");
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it("falls back to a derived id when the legacy reminder lacks one", () => {
    const future = Date.now() + 40 * 60_000;
    localStorage.setItem(
      LEGACY_KEY,
      JSON.stringify([
        {
          tripNumber: SAMPLE.trip,
          fromStation: FROM,
          toStation: TO,
          departureAt: future,
          reminderAt: future - 10 * 60_000,
          leadMinutes: 10,
          title: "t",
          body: "b",
        },
      ]),
    );
    const m = migrateLegacyReminders();
    expect(typeof m?.reminder?.notificationId).toBe("number");
  });

  it("returns null when all legacy reminders are past", () => {
    const past = Date.now() - 60 * 60_000;
    localStorage.setItem(
      LEGACY_KEY,
      JSON.stringify([
        { id: 1, tripNumber: 11, fromStation: FROM, toStation: TO, departureAt: past, reminderAt: past, leadMinutes: 5, title: "t", body: "b" },
      ]),
    );
    expect(migrateLegacyReminders()).toBeNull();
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it("is a no-op without a legacy key", () => {
    expect(migrateLegacyReminders()).toBeNull();
  });
});

describe("replacementRun", () => {
  const SERVICE_DATE = "2099-01-05";
  /** `hhmm` on SERVICE_DATE as an epoch instant. */
  const instant = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return new Date(2099, 0, 5, h, m).getTime();
  };
  const leg = (from: Station, to: Station) =>
    getFilteredTrips(from, to, "weekday");

  // A southbound train that stops at Santa Rosa North and then Santa Rosa
  // Downtown — the rider picked it from Downtown but is closest to North.
  const fromDowntown = leg("Santa Rosa Downtown", "Larkspur");
  const fromNorth = leg("Santa Rosa North", "Larkspur");
  const picked = fromDowntown.find((d) =>
    fromNorth.some((n) => n.trip === d.trip),
  )!;
  const pickedAtNorth = fromNorth.find((n) => n.trip === picked.trip)!;
  const run = {
    tripNumber: picked.trip,
    fromStation: "Santa Rosa Downtown" as Station,
    toStation: "Larkspur" as Station,
    scheduleType: "weekday" as const,
    serviceDate: SERVICE_DATE,
  };

  it("keeps the same train when it also serves the corrected leg", () => {
    const now = instant(pickedAtNorth.departureTime) - 10 * 60_000;
    expect(
      replacementRun(run, "Santa Rosa North", "Larkspur", now),
    ).toEqual({
      run: { ...run, fromStation: "Santa Rosa North" },
      departureAt: instant(pickedAtNorth.departureTime),
    });
  });

  it("falls back to the closest train still to come once that one has left", () => {
    const now = instant(pickedAtNorth.departureTime);
    const next = replacementRun(run, "Santa Rosa North", "Larkspur", now);
    expect(next).not.toBeNull();
    expect(next!.run.tripNumber).not.toBe(picked.trip);
    const chosen = fromNorth.find((t) => t.trip === next!.run.tripNumber)!;
    expect(next!.departureAt).toBe(instant(chosen.departureTime));
    expect(next!.departureAt).toBeGreaterThan(now);
  });

  it("swaps to the train closest to the picked time on the reverse leg", () => {
    const reverse = leg("Larkspur", "Santa Rosa Downtown");
    const target = instant(picked.departureTime);
    const now = target - 60 * 60_000;
    const next = replacementRun(run, "Larkspur", "Santa Rosa Downtown", now);
    expect(next?.run).toMatchObject({
      fromStation: "Larkspur",
      toStation: "Santa Rosa Downtown",
      serviceDate: SERVICE_DATE,
    });
    const gap = (hhmm: string) => Math.abs(instant(hhmm) - target);
    const chosen = reverse.find((t) => t.trip === next!.run.tripNumber)!;
    expect(instant(chosen.departureTime)).toBeGreaterThan(now);
    for (const t of reverse) {
      if (instant(t.departureTime) > now) {
        expect(gap(chosen.departureTime)).toBeLessThanOrEqual(gap(t.departureTime));
      }
    }
  });

  /** Live status for `picked` only. */
  const livePicked =
    (status: Partial<TripRealtimeStatus>) => (trip: { trip: number }) =>
      trip.trip === picked.trip
        ? { isCanceled: false, ...status }
        : null;

  it.each([
    { label: "canceled", status: { isCanceled: true } },
    { label: "skipping the new boarding station", status: { skippedStations: ["Santa Rosa North"] } },
    { label: "skipping the destination", status: { skippedStations: ["Larkspur"] } },
  ])("skips a train $label live, even the same one", ({ status }) => {
    const now = instant(pickedAtNorth.departureTime) - 10 * 60_000;
    const next = replacementRun(
      run,
      "Santa Rosa North",
      "Larkspur",
      now,
      { liveStatus: livePicked(status) },
    );
    expect(next).not.toBeNull();
    expect(next!.run.tripNumber).not.toBe(picked.trip);
    expect(next!.departureAt).toBeGreaterThan(now);
  });

  it("keeps a late train that's past its scheduled time but hasn't left", () => {
    const scheduled = instant(pickedAtNorth.departureTime);
    const late = new Date(scheduled + 6 * 60_000);
    const liveDepartureTime = `${String(late.getHours()).padStart(2, "0")}:${String(late.getMinutes()).padStart(2, "0")}`;
    const next = replacementRun(
      run,
      "Santa Rosa North",
      "Larkspur",
      scheduled + 2 * 60_000,
      { liveStatus: livePicked({ liveDepartureTime }) },
    );
    expect(next).toEqual({
      run: { ...run, fromStation: "Santa Rosa North" },
      departureAt: late.getTime(),
    });
  });

  it("aims for the given target, e.g. the picked train's live departure", () => {
    const reverse = leg("Larkspur", "Santa Rosa Downtown");
    const target = instant(picked.departureTime) + 45 * 60_000;
    const now = instant(picked.departureTime) - 60 * 60_000;
    const next = replacementRun(run, "Larkspur", "Santa Rosa Downtown", now, {
      target,
    });
    expect(next).not.toBeNull();
    const gap = (hhmm: string) => Math.abs(instant(hhmm) - target);
    const chosen = reverse.find((t) => t.trip === next!.run.tripNumber)!;
    for (const t of reverse) {
      if (instant(t.departureTime) > now) {
        expect(gap(chosen.departureTime)).toBeLessThanOrEqual(gap(t.departureTime));
      }
    }
  });

  it("returns null when no train is left that day", () => {
    expect(
      replacementRun(run, "Larkspur", "Santa Rosa Downtown", instant("23:59")),
    ).toBeNull();
  });
});

describe("correcting the boarding station of a trip to SF", () => {
  const toSf = {
    tripNumber: getFilteredTrips("Petaluma Downtown", "Larkspur", "weekday", true, "weekday")[0].trip,
    fromStation: "Petaluma Downtown" as Station,
    toStation: "Larkspur" as Station,
    viaFerry: true as const,
    scheduleType: "weekday" as const,
    serviceDate: "2099-01-05",
  };

  it("keeps SF when leaving from another station, not when swapping ends", () => {
    expect(keepsFerry(toSf, "Petaluma North", "Larkspur")).toBe(true);
    expect(keepsFerry(toSf, "Larkspur", "Petaluma Downtown")).toBe(false);
    expect(
      keepsFerry({ ...toSf, viaFerry: undefined }, "Petaluma North", "Larkspur"),
    ).toBe(false);
  });

  it("replaces it with a train that still meets a ferry", () => {
    const next = replacementRun(toSf, "Petaluma North", "Larkspur", 0, {
      target: new Date(2099, 0, 5, 12, 0).getTime(),
    });
    expect(next?.run.viaFerry).toBe(true);
    const ferryTrains = getFilteredTrips("Petaluma North", "Larkspur", "weekday", true, "weekday");
    expect(ferryTrains.some((t) => t.trip === next?.run.tripNumber)).toBe(true);
  });
});

import { describe, it, expect } from "vitest";
import {
  computeLiveTripStatus,
  decidePushAction,
  liveExitAlarmFireAt,
  liveLeaveAlarmFireAt,
  planAlarmMove,
  vehicleShortOfDestinationForReg,
  type FeedTripUpdate,
  type FeedVehiclePositions,
} from "./liveActivityStatus.js";
import type { LiveActivityRegistration } from "../src/lib/liveActivityPushTypes.js";

// Real SMART platform stop_ids from the generated map: Larkspur northbound =
// "71011", San Rafael northbound = "71021". Using northbound platforms so they
// resolve against a northbound registration.
const FROM_STOP = "71011"; // Larkspur / northbound
const TO_STOP = "71021"; // San Rafael / northbound

const SCHED_DEP_MS = Date.parse("2026-06-09T08:30:00-07:00");
const SCHED_ARR_MS = Date.parse("2026-06-09T08:50:00-07:00");

const REG: LiveActivityRegistration = {
  id: "trip-7-2026-06-09",
  tripNumber: 7,
  serviceDate: "2026-06-09",
  fromStation: "Larkspur",
  toStation: "San Rafael",
  direction: "northbound",
  scheduledDeparture: "08:30",
  scheduledArrival: "08:50",
  departureEpochMs: SCHED_DEP_MS,
  arrivalEpochMs: SCHED_ARR_MS,
};

function feed(opts: {
  depUnix: number;
  arrUnix?: number;
  canceled?: boolean;
}): FeedTripUpdate[] {
  return [
    {
      scheduleRelationship: opts.canceled ? "CANCELED" : "SCHEDULED",
      stopTimeUpdates: [
        { stopId: FROM_STOP, departureTime: opts.depUnix },
        ...(opts.arrUnix != null
          ? [{ stopId: TO_STOP, arrivalTime: opts.arrUnix }]
          : []),
      ],
    },
  ];
}

describe("computeLiveTripStatus", () => {
  it("returns on-time status (delay 0) when live matches scheduled", () => {
    const status = computeLiveTripStatus({
      reg: REG,
      updates: feed({ depUnix: SCHED_DEP_MS / 1000, arrUnix: SCHED_ARR_MS / 1000 }),
      now: SCHED_DEP_MS - 60_000,
    });
    expect(status).not.toBeNull();
    expect(status!.delayMinutes).toBe(0);
    expect(status!.departureEpochMs).toBe(SCHED_DEP_MS);
    expect(status!.isEnded).toBe(false);
  });

  it("computes a delay and shifts both targets when the live departure is late", () => {
    const lateDep = SCHED_DEP_MS / 1000 + 5 * 60; // +5 min
    const lateArr = SCHED_ARR_MS / 1000 + 5 * 60;
    const status = computeLiveTripStatus({
      reg: REG,
      updates: feed({ depUnix: lateDep, arrUnix: lateArr }),
      now: SCHED_DEP_MS,
    });
    expect(status!.delayMinutes).toBe(5);
    expect(status!.departureEpochMs).toBe(SCHED_DEP_MS + 5 * 60_000);
    expect(status!.arrivalEpochMs).toBe(lateArr * 1000);
  });

  it("reports the arrival delay when the departure is on time but the trip slips en route", () => {
    // Boarding still present and on time; the destination's live arrival is
    // 8 min late. The pill must read "Delayed" in step with the in-app card
    // (client effectiveDelayMinutes: departure delay, else arrival delay).
    const status = computeLiveTripStatus({
      reg: REG,
      updates: feed({
        depUnix: SCHED_DEP_MS / 1000,
        arrUnix: SCHED_ARR_MS / 1000 + 8 * 60,
      }),
      now: SCHED_DEP_MS,
    });
    expect(status!.delayMinutes).toBe(8);
    expect(status!.departureEpochMs).toBe(SCHED_DEP_MS);
    expect(status!.arrivalEpochMs).toBe(SCHED_ARR_MS + 8 * 60_000);
  });

  it("falls back to scheduled-arrival + delay when the feed omits arrival", () => {
    const lateDep = SCHED_DEP_MS / 1000 + 3 * 60;
    const status = computeLiveTripStatus({
      reg: REG,
      updates: feed({ depUnix: lateDep }),
      now: SCHED_DEP_MS,
    });
    expect(status!.arrivalEpochMs).toBe(SCHED_ARR_MS + 3 * 60_000);
  });

  it("treats an under-threshold live slip as on-time (matches the client threshold)", () => {
    // 90 s late: the client floors anything under MIN_DELAY_SECONDS (2 min)
    // to on-time, so the push backend must too — otherwise the Live Activity
    // shows "Delayed" while the in-app card reads "On time".
    const slip = SCHED_DEP_MS / 1000 + 90;
    const status = computeLiveTripStatus({
      reg: REG,
      updates: feed({ depUnix: slip, arrUnix: SCHED_ARR_MS / 1000 + 90 }),
      now: SCHED_DEP_MS - 30 * 60_000,
    });
    expect(status!.delayMinutes).toBe(0);
    // Countdown target stays on the scheduled departure, not the +90 s jitter.
    expect(status!.departureEpochMs).toBe(SCHED_DEP_MS);
  });

  it("reports a delay once the slip reaches the shared threshold", () => {
    const lateDep = SCHED_DEP_MS / 1000 + 125; // 2:05 late
    const status = computeLiveTripStatus({
      reg: REG,
      updates: feed({ depUnix: lateDep }),
      now: SCHED_DEP_MS - 5 * 60_000,
    });
    expect(status!.delayMinutes).toBe(2);
    expect(status!.departureEpochMs).toBe(SCHED_DEP_MS + 125_000);
  });

  it("treats an under-threshold en-route arrival slip as on-time after boarding is pruned", () => {
    // Boarding stop gone (en route); destination arrival is 45 s past schedule.
    const status = computeLiveTripStatus({
      reg: { ...REG, originStartTime: "08:10" },
      updates: [
        {
          scheduleRelationship: "SCHEDULED",
          startTime: "08:10:00",
          stopTimeUpdates: [{ stopId: TO_STOP, arrivalTime: SCHED_ARR_MS / 1000 + 45 }],
        },
      ],
      now: SCHED_DEP_MS + 60_000,
    });
    expect(status!.delayMinutes).toBe(0);
  });

  it("treats a SKIPPED destination on a running train as a skipped stop", () => {
    const status = computeLiveTripStatus({
      reg: REG,
      updates: [
        {
          scheduleRelationship: "SCHEDULED",
          stopTimeUpdates: [
            { stopId: FROM_STOP, departureTime: SCHED_DEP_MS / 1000 },
            { stopId: TO_STOP, scheduleRelationship: "SKIPPED" },
          ],
        },
      ],
      now: SCHED_DEP_MS - 60_000,
    });
    expect(status).toMatchObject({ isCanceled: true, isStopSkipped: true, isEnded: false });
  });

  it("treats a SKIPPED boarding stop as a skipped stop once the run is identified", () => {
    const status = computeLiveTripStatus({
      reg: { ...REG, originStartTime: "08:10" },
      updates: [
        {
          scheduleRelationship: "SCHEDULED",
          startTime: "08:10:00",
          stopTimeUpdates: [
            { stopId: FROM_STOP, scheduleRelationship: "SKIPPED" },
            { stopId: TO_STOP, arrivalTime: SCHED_ARR_MS / 1000 },
          ],
        },
      ],
      now: SCHED_DEP_MS - 60_000,
    });
    expect(status).toMatchObject({ isCanceled: true, isStopSkipped: true });
  });

  it("keeps a cancelled run cancelled even when its stops are marked SKIPPED", () => {
    const status = computeLiveTripStatus({
      reg: REG,
      updates: [
        {
          scheduleRelationship: "CANCELED",
          stopTimeUpdates: [
            { stopId: FROM_STOP, departureTime: SCHED_DEP_MS / 1000, scheduleRelationship: "SKIPPED" },
            { stopId: TO_STOP, scheduleRelationship: "SKIPPED" },
          ],
        },
      ],
      now: SCHED_DEP_MS - 60_000,
    });
    expect(status).toMatchObject({ isCanceled: true, isStopSkipped: false });
  });

  it("ignores SKIPPED stops outside the rider's leg", () => {
    const status = computeLiveTripStatus({
      reg: REG,
      updates: [
        {
          scheduleRelationship: "SCHEDULED",
          stopTimeUpdates: [
            { stopId: FROM_STOP, departureTime: SCHED_DEP_MS / 1000 },
            { stopId: "71012", scheduleRelationship: "SKIPPED" },
            { stopId: TO_STOP, arrivalTime: SCHED_ARR_MS / 1000 },
          ],
        },
      ],
      now: SCHED_DEP_MS - 60_000,
    });
    expect(status).toMatchObject({ isCanceled: false, isStopSkipped: false });
  });

  it("does not count an early live departure as negative delay", () => {
    const earlyDep = SCHED_DEP_MS / 1000 - 2 * 60;
    const status = computeLiveTripStatus({
      reg: REG,
      updates: feed({ depUnix: earlyDep }),
      now: SCHED_DEP_MS - 5 * 60_000,
    });
    expect(status!.delayMinutes).toBe(0);
    expect(status!.departureEpochMs).toBe(SCHED_DEP_MS);
  });

  it("flags cancellation", () => {
    const status = computeLiveTripStatus({
      reg: REG,
      updates: feed({ depUnix: SCHED_DEP_MS / 1000, canceled: true }),
      now: SCHED_DEP_MS,
    });
    expect(status!.isCanceled).toBe(true);
  });

  it("marks ended once now is past live arrival", () => {
    const status = computeLiveTripStatus({
      reg: REG,
      updates: feed({ depUnix: SCHED_DEP_MS / 1000, arrUnix: SCHED_ARR_MS / 1000 }),
      now: SCHED_ARR_MS + 1000,
    });
    expect(status!.isEnded).toBe(true);
  });

  it("returns null when no update resolves to the boarding station/direction", () => {
    const wrongDirection: FeedTripUpdate[] = [
      { stopTimeUpdates: [{ stopId: "71012", departureTime: SCHED_DEP_MS / 1000 }] }, // Larkspur SOUTHbound
    ];
    expect(
      computeLiveTripStatus({ reg: REG, updates: wrongDirection, now: SCHED_DEP_MS }),
    ).toBeNull();
  });

  it("ignores a departure far outside the match window", () => {
    const farOff = SCHED_DEP_MS / 1000 + 4 * 60 * 60; // +4h
    expect(
      computeLiveTripStatus({ reg: REG, updates: feed({ depUnix: farOff }), now: SCHED_DEP_MS }),
    ).toBeNull();
  });

  describe("en-route after the boarding stop is pruned", () => {
    // 511 drops a stop from the feed once the train departs it, so an en-route
    // trip has no boarding stop_time_update — only its remaining (destination)
    // stops and the trip-level startTime. Identify by originStartTime + derive
    // from the destination so the locked-screen countdown still corrects.
    const regWithOrigin = { ...REG, originStartTime: "08:10" };
    const destinationOnly = (arrUnix: number): FeedTripUpdate[] => [
      {
        scheduleRelationship: "SCHEDULED",
        startTime: "08:10:00",
        stopTimeUpdates: [{ stopId: TO_STOP, arrivalTime: arrUnix }],
      },
    ];

    it("corrects from the destination arrival (on time) when boarding is gone", () => {
      const status = computeLiveTripStatus({
        reg: regWithOrigin,
        updates: destinationOnly(SCHED_ARR_MS / 1000),
        now: SCHED_DEP_MS + 5 * 60_000, // departed, en route
      });
      expect(status).not.toBeNull();
      expect(status!.delayMinutes).toBe(0);
      expect(status!.arrivalEpochMs).toBe(SCHED_ARR_MS);
      expect(status!.departureEpochMs).toBe(SCHED_DEP_MS);
      expect(status!.isEnded).toBe(false);
    });

    it("derives the delay from a late destination arrival", () => {
      const lateArr = SCHED_ARR_MS / 1000 + 6 * 60; // +6 min
      const status = computeLiveTripStatus({
        reg: regWithOrigin,
        updates: destinationOnly(lateArr),
        now: SCHED_DEP_MS + 5 * 60_000,
      });
      expect(status!.delayMinutes).toBe(6);
      expect(status!.arrivalEpochMs).toBe(lateArr * 1000);
      expect(status!.departureEpochMs).toBe(SCHED_DEP_MS + 6 * 60_000);
    });

    it("marks ended from the destination arrival", () => {
      const status = computeLiveTripStatus({
        reg: regWithOrigin,
        updates: destinationOnly(SCHED_ARR_MS / 1000),
        now: SCHED_ARR_MS + 1000,
      });
      expect(status!.isEnded).toBe(true);
    });

    it("still null when neither boarding nor destination stop is present (scheduled)", () => {
      expect(
        computeLiveTripStatus({
          reg: regWithOrigin,
          updates: [
            { scheduleRelationship: "SCHEDULED", startTime: "08:10:00", stopTimeUpdates: [] },
          ],
          now: SCHED_DEP_MS + 5 * 60_000,
        }),
      ).toBeNull();
    });

    it("uses the boarding delay within the identified run when that stop is present", () => {
      // Boarding still present (pre-/at-departure): the live departure gives the
      // precise +5 delay, and arrival follows it.
      const lateDep = SCHED_DEP_MS / 1000 + 5 * 60;
      const status = computeLiveTripStatus({
        reg: regWithOrigin,
        updates: [
          {
            scheduleRelationship: "SCHEDULED",
            startTime: "08:10:00",
            stopTimeUpdates: [{ stopId: FROM_STOP, departureTime: lateDep }],
          },
        ],
        now: SCHED_DEP_MS,
      });
      expect(status!.delayMinutes).toBe(5);
      expect(status!.arrivalEpochMs).toBe(SCHED_ARR_MS + 5 * 60_000);
    });

    it("identifies by origin time, not a different run sharing the boarding station", () => {
      // The correct run (08:10) has only its destination left; a LATER run still
      // lists the boarding station within the 2h window. Identity must win — the
      // delay comes from the correct run's destination (+2), not the wrong run's
      // boarding (+60). This is the bug that produced a bogus 65-min delay.
      const updates: FeedTripUpdate[] = [
        {
          scheduleRelationship: "SCHEDULED",
          startTime: "08:10:00",
          stopTimeUpdates: [{ stopId: TO_STOP, arrivalTime: SCHED_ARR_MS / 1000 + 2 * 60 }],
        },
        {
          scheduleRelationship: "SCHEDULED",
          startTime: "09:40:00",
          stopTimeUpdates: [{ stopId: FROM_STOP, departureTime: SCHED_DEP_MS / 1000 + 60 * 60 }],
        },
      ];
      const status = computeLiveTripStatus({
        reg: regWithOrigin,
        updates,
        now: SCHED_DEP_MS + 5 * 60_000,
      });
      expect(status!.delayMinutes).toBe(2);
      expect(status!.arrivalEpochMs).toBe(SCHED_ARR_MS + 2 * 60_000);
    });
  });

  describe("GTFS trip id matching", () => {
    const TRIP_ID = "t_6153517_b_86615_tn_0";
    const regWithOrigin = { ...REG, originStartTime: "08:10" };
    const regWithId = { ...regWithOrigin, tripId: TRIP_ID };
    /** The registered run (08:10 origin, service day 2026-06-09) with its
     *  boarding stop live at `depUnix`. */
    const run = (overrides: Partial<FeedTripUpdate>, depUnix: number): FeedTripUpdate => ({
      scheduleRelationship: "SCHEDULED",
      startTime: "08:10:00",
      startDate: "20260609",
      stopTimeUpdates: [{ stopId: FROM_STOP, departureTime: depUnix }],
      ...overrides,
    });

    it("matches by trip id even when the feed's start time disagrees with the origin time", () => {
      const status = computeLiveTripStatus({
        reg: regWithId,
        updates: [run({ tripId: TRIP_ID, startTime: "08:11:00" }, SCHED_DEP_MS / 1000 + 4 * 60)],
        now: SCHED_DEP_MS,
      });
      expect(status!.delayMinutes).toBe(4);
      expect(status!.departureEpochMs).toBe(SCHED_DEP_MS + 4 * 60_000);
    });

    it("prefers the trip id over an opposite-direction run sharing the origin time", () => {
      const updates: FeedTripUpdate[] = [
        {
          tripId: "t_southbound",
          scheduleRelationship: "SCHEDULED",
          startTime: "08:10:00",
          startDate: "20260609",
          stopTimeUpdates: [{ stopId: "71012", arrivalTime: SCHED_ARR_MS / 1000 }],
        },
        run({ tripId: TRIP_ID }, SCHED_DEP_MS / 1000 + 6 * 60),
      ];
      expect(
        computeLiveTripStatus({ reg: regWithId, updates, now: SCHED_DEP_MS })!.delayMinutes,
      ).toBe(6);
    });

    it("falls back to the origin time when either side lacks a trip id", () => {
      const depUnix = SCHED_DEP_MS / 1000 + 3 * 60;
      expect(
        computeLiveTripStatus({
          reg: regWithOrigin,
          updates: [run({ tripId: TRIP_ID }, depUnix)],
          now: SCHED_DEP_MS,
        })!.delayMinutes,
      ).toBe(3);
      expect(
        computeLiveTripStatus({ reg: regWithId, updates: [run({}, depUnix)], now: SCHED_DEP_MS })!
          .delayMinutes,
      ).toBe(3);
    });

    it("ignores a run from another service day on the origin-time fallback", () => {
      const depUnix = SCHED_DEP_MS / 1000 + 3 * 60;
      const status = computeLiveTripStatus({
        reg: regWithOrigin,
        updates: [run({ startDate: "20260610" }, depUnix)],
        now: SCHED_DEP_MS,
      });
      expect(status).toBeNull();
    });

    it("falls back to the origin time, not a closer boarding match, when the id is stale", () => {
      // An earlier run departs exactly on schedule; a boarding-stop fallback would take it.
      const updates: FeedTripUpdate[] = [
        run({ tripId: "t_earlier_run", startTime: "07:40:00" }, SCHED_DEP_MS / 1000),
        run({ tripId: "t_regenerated" }, SCHED_DEP_MS / 1000 + 4 * 60),
      ];
      expect(
        computeLiveTripStatus({ reg: regWithId, updates, now: SCHED_DEP_MS })!.delayMinutes,
      ).toBe(4);
    });

    it("does not match the trip id on another service day", () => {
      const updates: FeedTripUpdate[] = [
        run(
          { tripId: TRIP_ID, startDate: "20260608", startTime: "07:40:00" },
          SCHED_DEP_MS / 1000 + 30 * 60,
        ),
        run({ tripId: "t_today" }, SCHED_DEP_MS / 1000 + 3 * 60),
      ];
      expect(
        computeLiveTripStatus({ reg: regWithId, updates, now: SCHED_DEP_MS })!.delayMinutes,
      ).toBe(3);
    });

    it("matches the trip id when the feed omits the service day", () => {
      const status = computeLiveTripStatus({
        reg: regWithId,
        updates: [
          run({ tripId: TRIP_ID, startDate: undefined, startTime: "08:11:00" }, SCHED_DEP_MS / 1000 + 5 * 60),
        ],
        now: SCHED_DEP_MS,
      });
      expect(status!.delayMinutes).toBe(5);
    });

    it("flags a run cancelled by trip id after its stops and start time were dropped", () => {
      const status = computeLiveTripStatus({
        reg: regWithId,
        updates: [{ tripId: TRIP_ID, scheduleRelationship: "CANCELED", stopTimeUpdates: [] }],
        now: SCHED_DEP_MS - 60_000,
      });
      expect(status!.isCanceled).toBe(true);
      expect(status!.departureEpochMs).toBe(SCHED_DEP_MS);
    });
  });

  describe("cancelled-without-stop-updates fallback", () => {
    const CANCELED_NO_STOPS: FeedTripUpdate[] = [
      { scheduleRelationship: "CANCELED", startTime: "08:10:00", stopTimeUpdates: [] },
    ];
    const regWithOrigin = { ...REG, originStartTime: "08:10" };

    it("flags cancellation by origin start time when stop updates are gone", () => {
      const status = computeLiveTripStatus({
        reg: regWithOrigin,
        updates: CANCELED_NO_STOPS,
        now: SCHED_DEP_MS - 60_000,
      });
      expect(status).not.toBeNull();
      expect(status!.isCanceled).toBe(true);
      // No stop data → no delay to derive; scheduled targets stand.
      expect(status!.delayMinutes).toBe(0);
      expect(status!.departureEpochMs).toBe(SCHED_DEP_MS);
      expect(status!.arrivalEpochMs).toBe(SCHED_ARR_MS);
    });

    it("does not fire without originStartTime on the registration", () => {
      expect(
        computeLiveTripStatus({
          reg: REG,
          updates: CANCELED_NO_STOPS,
          now: SCHED_DEP_MS,
        }),
      ).toBeNull();
    });

    it("does not match a non-cancelled update or a different start time", () => {
      expect(
        computeLiveTripStatus({
          reg: regWithOrigin,
          updates: [{ scheduleRelationship: "SCHEDULED", startTime: "08:10:00", stopTimeUpdates: [] }],
          now: SCHED_DEP_MS,
        }),
      ).toBeNull();
      expect(
        computeLiveTripStatus({
          reg: regWithOrigin,
          updates: [{ scheduleRelationship: "CANCELED", startTime: "09:10:00", stopTimeUpdates: [] }],
          now: SCHED_DEP_MS,
        }),
      ).toBeNull();
    });
  });

  describe("finished-run fallback (pruned from the feed after arrival)", () => {
    // 511 drops a run from the feed once it completes — exactly when an `end`
    // could no longer be matched — so a past-arrival run that's gone is treated
    // as finished and ended, instead of leaving the countdown stuck at 0:00.
    const regWithOrigin = { ...REG, originStartTime: "08:10" };
    // The run's startTime no longer appears (only an unrelated later run does).
    const otherRun: FeedTripUpdate[] = [
      { scheduleRelationship: "SCHEDULED", startTime: "09:40:00", stopTimeUpdates: [] },
    ];

    it("ends as soon as arrival is reached and the run is gone", () => {
      const status = computeLiveTripStatus({
        reg: regWithOrigin,
        updates: otherRun,
        now: SCHED_ARR_MS,
      });
      expect(status).not.toBeNull();
      expect(status!.isEnded).toBe(true);
      expect(status!.arrivalEpochMs).toBe(SCHED_ARR_MS);
    });

    it("does not end before arrival when the run is gone", () => {
      expect(
        computeLiveTripStatus({
          reg: regWithOrigin,
          updates: otherRun,
          now: SCHED_ARR_MS - 1,
        }),
      ).toBeNull();
    });

    it("ends a no-origin registration too once arrival is past and unmatched", () => {
      expect(
        computeLiveTripStatus({
          reg: REG, // no originStartTime → boarding-stop matching finds nothing
          updates: [],
          now: SCHED_ARR_MS,
        })!.isEnded,
      ).toBe(true);
    });

    it("defers the terminal fallback while the vehicle is still short of the destination", () => {
      // The trip-updates feed lost the run entirely, but the positions feed
      // shows the train still en route — the veto must hold the activity.
      expect(
        computeLiveTripStatus({
          reg: regWithOrigin,
          updates: otherRun,
          now: SCHED_ARR_MS + 5 * 60_000,
          vehicleShortOfDestination: true,
        }),
      ).toBeNull();
      // Veto released (arrived / stale / unmatched) → normal rules resume.
      expect(
        computeLiveTripStatus({
          reg: regWithOrigin,
          updates: otherRun,
          now: SCHED_ARR_MS + 5 * 60_000,
          vehicleShortOfDestination: false,
        })!.isEnded,
      ).toBe(true);
    });

    it("does NOT end a late train still present in the feed past scheduled arrival", () => {
      // Past the SCHEDULED arrival, but the run still carries a live (later)
      // destination arrival, so it's matched and stays en route — never ended
      // early by the fallback.
      const lateArr = SCHED_ARR_MS / 1000 + 8 * 60;
      const status = computeLiveTripStatus({
        reg: regWithOrigin,
        updates: [
          {
            scheduleRelationship: "SCHEDULED",
            startTime: "08:10:00",
            stopTimeUpdates: [{ stopId: TO_STOP, arrivalTime: lateArr }],
          },
        ],
        now: SCHED_ARR_MS + 3 * 60_000, // past scheduled, before live arrival
      });
      expect(status!.isEnded).toBe(false);
      expect(status!.arrivalEpochMs).toBe(lateArr * 1000);
    });
  });
});

describe("decidePushAction", () => {
  const base = {
    departureEpochMs: SCHED_DEP_MS,
    arrivalEpochMs: SCHED_ARR_MS,
    delayMinutes: 0,
    isCanceled: false,
    isStopSkipped: false,
    isEnded: false,
  };

  it("pushes update when there is no prior send", () => {
    const { action, phase } = decidePushAction({
      status: base,
      lastSent: null,
      now: SCHED_DEP_MS - 60_000,
    });
    expect(action).toBe("update");
    expect(phase).toBe("pre-departure");
  });

  it("skips when delay + phase are unchanged", () => {
    const { action } = decidePushAction({
      status: base,
      lastSent: { delayMinutes: 0, phase: "pre-departure", isEnded: false },
      now: SCHED_DEP_MS - 60_000,
    });
    expect(action).toBe("none");
  });

  it("pushes update when the delay changed", () => {
    const { action } = decidePushAction({
      status: { ...base, delayMinutes: 4 },
      lastSent: { delayMinutes: 0, phase: "pre-departure", isEnded: false },
      now: SCHED_DEP_MS - 60_000,
    });
    expect(action).toBe("update");
  });

  it("pushes update on the departure→arrival phase flip even at the same delay", () => {
    const { action, phase } = decidePushAction({
      status: base,
      lastSent: { delayMinutes: 0, phase: "pre-departure", isEnded: false },
      now: SCHED_DEP_MS + 1000,
    });
    expect(phase).toBe("en-route");
    expect(action).toBe("update");
  });

  it("pushes update when cancellation flips even at the same delay + phase", () => {
    const lastSent = {
      delayMinutes: 0,
      phase: "pre-departure" as const,
      isEnded: false,
      isCanceled: false,
    };
    expect(
      decidePushAction({
        status: { ...base, isCanceled: true },
        lastSent,
        now: SCHED_DEP_MS - 60_000,
      }).action,
    ).toBe("update");
    // …and once the cancelled state was sent, it goes quiet again.
    expect(
      decidePushAction({
        status: { ...base, isCanceled: true },
        lastSent: { ...lastSent, isCanceled: true },
        now: SCHED_DEP_MS - 60_000,
      }).action,
    ).toBe("none");
  });

  it("pushes update when a skipped stop replaces a cancellation", () => {
    expect(
      decidePushAction({
        status: { ...base, isCanceled: true, isStopSkipped: true },
        lastSent: { delayMinutes: 0, phase: "pre-departure", isEnded: false, isCanceled: true },
        now: SCHED_DEP_MS - 60_000,
      }).action,
    ).toBe("update");
  });

  it("treats a legacy lastSent without isCanceled as not-cancelled", () => {
    expect(
      decidePushAction({
        status: { ...base, isCanceled: true },
        lastSent: { delayMinutes: 0, phase: "pre-departure", isEnded: false },
        now: SCHED_DEP_MS - 60_000,
      }).action,
    ).toBe("update");
  });

  it("ends once when arrived, then goes quiet", () => {
    const ended = { ...base, isEnded: true };
    expect(
      decidePushAction({ status: ended, lastSent: null, now: SCHED_ARR_MS + 1000 }).action,
    ).toBe("end");
    expect(
      decidePushAction({
        status: ended,
        lastSent: { delayMinutes: 0, phase: "en-route", isEnded: true },
        now: SCHED_ARR_MS + 1000,
      }).action,
    ).toBe("none");
  });
});

describe("vehicleShortOfDestinationForReg", () => {
  // REG is northbound Larkspur → San Rafael; the origin terminal is Larkspur,
  // so the vehicle-match key is startTime 08:30 / dir 1 / date 20260609.
  const regWithOrigin: LiveActivityRegistration = {
    ...REG,
    originStartTime: "08:30",
  };
  const NOW = SCHED_ARR_MS + 5 * 60_000;
  const NOW_SEC = Math.floor(NOW / 1000);

  const vp = (v: Partial<FeedVehiclePositions["vehicles"][number]>): FeedVehiclePositions => ({
    timestamp: NOW_SEC - 10,
    vehicles: [
      {
        trip: { startTime: "08:30:15", startDate: "20260609", directionId: 1 },
        stopId: TO_STOP, // San Rafael northbound
        currentStatus: "IN_TRANSIT_TO",
        timestamp: NOW_SEC - 10,
        ...v,
      },
    ],
  });

  it("is true while the matched train is approaching (not stopped at) the destination", () => {
    expect(vehicleShortOfDestinationForReg(vp({}), regWithOrigin, NOW)).toBe(true);
    // Still at the boarding terminal, upstream of the destination.
    expect(
      vehicleShortOfDestinationForReg(vp({ stopId: FROM_STOP }), regWithOrigin, NOW),
    ).toBe(true);
  });

  it("is false once stopped at the destination", () => {
    expect(
      vehicleShortOfDestinationForReg(
        vp({ currentStatus: "STOPPED_AT" }),
        regWithOrigin,
        NOW,
      ),
    ).toBe(false);
  });

  it("is false when the report or feed is stale", () => {
    expect(
      vehicleShortOfDestinationForReg(
        vp({ timestamp: NOW_SEC - 120 }),
        regWithOrigin,
        NOW,
      ),
    ).toBe(false);
    const staleFeed = { ...vp({}), timestamp: NOW_SEC - 300 };
    expect(vehicleShortOfDestinationForReg(staleFeed, regWithOrigin, NOW)).toBe(false);
  });

  it("is false when unmatched, missing data, or no origin time on the registration", () => {
    expect(vehicleShortOfDestinationForReg(null, regWithOrigin, NOW)).toBe(false);
    expect(vehicleShortOfDestinationForReg(vp({}), REG, NOW)).toBe(false); // no originStartTime
    expect(
      vehicleShortOfDestinationForReg(
        vp({ trip: { startTime: "09:30:15", startDate: "20260609", directionId: 1 } }),
        regWithOrigin,
        NOW,
      ),
    ).toBe(false); // different run
    expect(
      vehicleShortOfDestinationForReg(
        vp({ trip: { startTime: "08:30:15", startDate: "20260609", directionId: 0 } }),
        regWithOrigin,
        NOW,
      ),
    ).toBe(false); // opposite direction
  });

  it("matches by trip id when the start time drifted or the registration has no origin time", () => {
    const drifted = vp({
      trip: { tripId: "t_A", startTime: "08:31:15", startDate: "20260609", directionId: 1 },
    });
    expect(vehicleShortOfDestinationForReg(drifted, { ...regWithOrigin, tripId: "t_A" }, NOW)).toBe(
      true,
    );
    expect(vehicleShortOfDestinationForReg(drifted, { ...REG, tripId: "t_A" }, NOW)).toBe(true);
    const undated = vp({
      trip: { tripId: "t_A", startTime: "08:31:15", startDate: "", directionId: 1 },
    });
    expect(vehicleShortOfDestinationForReg(undated, { ...REG, tripId: "t_A" }, NOW)).toBe(true);
  });

  it("falls back to the origin time when the vehicle's trip id differs", () => {
    const reg = { ...regWithOrigin, tripId: "t_A" };
    expect(
      vehicleShortOfDestinationForReg(
        vp({ trip: { tripId: "t_B", startTime: "08:30:15", startDate: "20260609", directionId: 1 } }),
        reg,
        NOW,
      ),
    ).toBe(true);
    expect(
      vehicleShortOfDestinationForReg(
        vp({ trip: { tripId: "t_A", startTime: "09:30:15", startDate: "20260608", directionId: 1 } }),
        reg,
        NOW,
      ),
    ).toBe(false); // same id on another day, different start time
  });
});

describe("exit alarm", () => {
  const MIN = 60_000;
  const ALARM_REG: LiveActivityRegistration = {
    ...REG,
    originStartTime: "08:10",
    exitAlarm: {
      alarmId: "alarm-a",
      deviceToken: "ab12",
      leadMinutes: 2,
      fireAtEpochMs: SCHED_ARR_MS - 2 * MIN,
    },
  };
  /** The registration's run, arriving `lateSec` late; the boarding stop is in
   *  the feed only when `depLateSec` is given. */
  const run = (lateSec: number, depLateSec?: number): FeedTripUpdate[] => [
    {
      scheduleRelationship: "SCHEDULED",
      startTime: "08:10:00",
      stopTimeUpdates: [
        ...(depLateSec != null
          ? [{ stopId: FROM_STOP, departureTime: SCHED_DEP_MS / 1000 + depLateSec }]
          : []),
        { stopId: TO_STOP, arrivalTime: SCHED_ARR_MS / 1000 + lateSec },
      ],
    },
  ];
  const NOW = SCHED_DEP_MS + 5 * MIN;

  describe("liveExitAlarmFireAt", () => {
    it("is null without an exit alarm", () => {
      expect(liveExitAlarmFireAt({ ...ALARM_REG, exitAlarm: undefined }, run(600))).toBeNull();
    });

    it("rings off the live arrival's clock minute when the train is late", () => {
      // 6:40 late → the 08:56 minute, like the app's "HH:MM" live arrival.
      expect(liveExitAlarmFireAt(ALARM_REG, run(400))).toBe(SCHED_ARR_MS + 4 * MIN);
    });

    it("rings off the timetable when the arrival is under two minutes late", () => {
      expect(liveExitAlarmFireAt(ALARM_REG, run(119))).toBe(SCHED_ARR_MS - 2 * MIN);
    });

    it("follows the live arrival when only the departure is late", () => {
      expect(liveExitAlarmFireAt(ALARM_REG, run(70, 180))).toBe(SCHED_ARR_MS - MIN);
    });

    it("is null when the feed has no arrival for the rider's stop", () => {
      expect(liveExitAlarmFireAt(ALARM_REG, [])).toBeNull();
      expect(
        liveExitAlarmFireAt(ALARM_REG, [
          { startTime: "08:10:00", stopTimeUpdates: [{ stopId: FROM_STOP, departureTime: 1 }] },
        ]),
      ).toBeNull();
    });

    it("is null for a cancelled run", () => {
      const [update] = run(400);
      expect(
        liveExitAlarmFireAt(ALARM_REG, [{ ...update, scheduleRelationship: "CANCELED" }]),
      ).toBeNull();
    });
  });

  describe("liveLeaveAlarmFireAt", () => {
    const LEAVE_REG: LiveActivityRegistration = {
      ...REG,
      originStartTime: "08:10",
      leaveAlarm: {
        alarmId: "alarm-l",
        deviceToken: "ab12",
        leadMinutes: 15,
        fireAtEpochMs: SCHED_DEP_MS - 15 * MIN,
      },
    };

    it("rings off the live departure's clock minute when the train is late", () => {
      // Leaving 9:20 late → the 08:39 minute, like the app's "HH:MM" live departure.
      expect(liveLeaveAlarmFireAt(LEAVE_REG, run(0, 560))).toBe(SCHED_DEP_MS - 6 * MIN);
    });

    it("rings off the timetable when the departure is under two minutes late", () => {
      expect(liveLeaveAlarmFireAt(LEAVE_REG, run(600, 119))).toBe(SCHED_DEP_MS - 15 * MIN);
    });

    it("is null without a leave alarm, or once the boarding stop is gone", () => {
      expect(liveLeaveAlarmFireAt({ ...LEAVE_REG, leaveAlarm: undefined }, run(0, 560))).toBeNull();
      expect(liveLeaveAlarmFireAt(LEAVE_REG, run(600))).toBeNull();
      expect(liveLeaveAlarmFireAt(LEAVE_REG, [])).toBeNull();
    });

    it("never moves the alarm of a trip that starts on the ferry", () => {
      const ferry = { ...LEAVE_REG, boardingEpochMs: SCHED_DEP_MS - 40 * MIN };
      expect(liveLeaveAlarmFireAt(ferry, run(0, 560))).toBeNull();
    });
  });

  describe("planAlarmMove", () => {
    const plan = (
      updates: FeedTripUpdate[] | null,
      pushed: Parameters<typeof planAlarmMove>[0]["pushed"] = null,
      reg = ALARM_REG,
      now = NOW,
    ) =>
      planAlarmMove({
        alarm: reg.exitAlarm,
        liveFireAt: updates && liveExitAlarmFireAt(reg, updates),
        pushed,
        now,
      });

    it("has nothing to move without an alarm", () => {
      expect(
        planAlarmMove({ alarm: undefined, liveFireAt: SCHED_ARR_MS, pushed: null, now: NOW }),
      ).toBeNull();
    });

    it("moves the alarm later once the train is late", () => {
      expect(plan(run(400))).toBe(SCHED_ARR_MS + 4 * MIN);
    });

    it("leaves an on-time alarm, and one the feed can't place, alone", () => {
      expect(plan(run(0))).toBeNull();
      expect(plan([])).toBeNull();
      expect(plan(null)).toBeNull();
    });

    it("doesn't push again for a time it already pushed", () => {
      const pushed = { alarmId: "alarm-a", fireAtEpochMs: SCHED_ARR_MS + 4 * MIN };
      expect(plan(run(400), pushed)).toBeNull();
    });

    it("ignores a one-minute slip later, but not one earlier", () => {
      const pushed = { alarmId: "alarm-a", fireAtEpochMs: SCHED_ARR_MS + 4 * MIN };
      expect(plan(run(460), pushed)).toBeNull();
      expect(plan(run(340), pushed)).toBe(SCHED_ARR_MS + 3 * MIN);
    });

    it("moves the alarm back when a late train makes the time up", () => {
      const pushed = { alarmId: "alarm-a", fireAtEpochMs: SCHED_ARR_MS + 4 * MIN };
      expect(plan(run(30), pushed)).toBe(SCHED_ARR_MS - 2 * MIN);
    });

    it("rings as soon as it can when the earlier time has already passed", () => {
      const pushed = { alarmId: "alarm-a", fireAtEpochMs: SCHED_ARR_MS + 4 * MIN };
      const now = SCHED_ARR_MS - MIN;
      expect(plan(run(0), pushed, ALARM_REG, now)).toBe(now + 30_000);
    });

    it("leaves an alarm that has already rung alone", () => {
      expect(plan(run(400), null, ALARM_REG, SCHED_ARR_MS - MIN)).toBeNull();
    });

    it("starts from the time the app registered for a re-armed alarm", () => {
      const pushed = { alarmId: "alarm-a", fireAtEpochMs: SCHED_ARR_MS + 4 * MIN };
      const rearmed: LiveActivityRegistration = {
        ...ALARM_REG,
        exitAlarm: {
          ...ALARM_REG.exitAlarm!,
          alarmId: "alarm-b",
          fireAtEpochMs: SCHED_ARR_MS + 8 * MIN,
        },
      };
      expect(plan(run(600), pushed, rearmed)).toBeNull();
      expect(plan(run(30), pushed, rearmed)).toBe(SCHED_ARR_MS - 2 * MIN);
    });

    it("doesn't repeat a push the app re-armed away from", () => {
      const pushed = { alarmId: "alarm-a", fireAtEpochMs: SCHED_ARR_MS + 4 * MIN };
      const overridden: LiveActivityRegistration = {
        ...ALARM_REG,
        exitAlarm: { ...ALARM_REG.exitAlarm!, alarmId: "alarm-b" },
      };
      expect(plan(run(400), pushed, overridden)).toBeNull();
      expect(plan(run(540), pushed, overridden)).toBe(SCHED_ARR_MS + 7 * MIN);
    });
  });
});

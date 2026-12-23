// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "../index.js";
import { legacyScheduleFor, type PublishedSchedule } from "./legacySchedule.js";

const train = (trip: number) => ({ trip, times: ["08:00"] });
const ferry = (depart: string) => ({ depart, arrive: "23:00" });

const schedule: PublishedSchedule = {
  generatedAt: "2026-12-22T19:44:09.659Z",
  trainSchedules: {
    weekday: { southbound: [train(1)], northbound: [train(2)] },
    weekend: { southbound: [train(3)], northbound: [train(4)] },
  },
  ferrySchedules: {
    weekdayFerries: [ferry("06:00")],
    weekendFerries: [ferry("10:00")],
    weekdayInboundFerries: [ferry("07:00")],
    weekendInboundFerries: [ferry("11:00")],
  },
  scheduleOverrides: { "2026-12-24": "weekend", "2026-12-25": "weekend" },
  serviceCalendars: {
    smart: { "2026-11-27": "weekend", "2026-12-24": "weekend", "2026-12-25": "none" },
    ferry: { "2026-11-27": "weekend", "2026-12-25": "none" },
  },
};

const at = (iso: string) => legacyScheduleFor(schedule, new Date(iso));

describe("legacyScheduleFor", () => {
  it("shows no trains or ferries on a shutdown day and keeps the weekend timetable", () => {
    const christmas = at("2026-12-25T12:00:00-08:00");
    expect(christmas.scheduleOverrides?.["2026-12-25"]).toBe("weekday");
    expect(christmas.trainSchedules.weekday).toEqual({ southbound: [], northbound: [] });
    expect(christmas.ferrySchedules.weekdayFerries).toEqual([]);
    expect(christmas.ferrySchedules.weekdayInboundFerries).toEqual([]);
    expect(christmas.trainSchedules.weekend).toEqual(schedule.trainSchedules.weekend);
    expect(christmas.ferrySchedules.weekendFerries).toEqual(schedule.ferrySchedules.weekendFerries);
  });

  it.each(["2026-12-23", "2026-12-24"])("pairs Christmas Eve's trains with weekday ferries on %s", (date) => {
    const eve = at(`${date}T12:00:00-08:00`);
    expect(eve.scheduleOverrides?.["2026-12-24"]).toBe("weekend");
    expect(eve.trainSchedules).toEqual(schedule.trainSchedules);
    expect(eve.ferrySchedules.weekendFerries).toEqual(schedule.ferrySchedules.weekdayFerries);
    expect(eve.ferrySchedules.weekendInboundFerries).toEqual(
      schedule.ferrySchedules.weekdayInboundFerries,
    );
  });

  it.each(["2026-11-27", "2026-12-16", "2026-12-26"])("leaves %s alone", (date) => {
    expect(at(`${date}T12:00:00-08:00`)).toEqual(schedule);
  });

  it("changes over at midnight Pacific", () => {
    expect(at("2026-12-25T23:59:00-08:00").trainSchedules.weekday.southbound).toEqual([]);
    expect(at("2026-12-26T00:00:00-08:00")).toEqual(schedule);
  });
});

describe("GET /data/schedules.json", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const get = async (path: string, origin?: string) => {
    vi.useFakeTimers({ now: new Date("2026-12-25T12:00:00-08:00") });
    const env = { ASSETS: { fetch: async () => Response.json(schedule) } } as unknown as Env;
    const response = await worker.fetch(
      new Request(`https://smarttraintrip.com${path}`, {
        headers: origin ? { origin } : {},
      }),
      env,
    );
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    return response.json();
  };

  it.each(["capacitor://localhost", "https://localhost"])(
    "rewrites the holiday for installed apps at %s",
    async (origin) => {
      const body = (await get("/data/schedules.json", origin)) as PublishedSchedule;
      expect(body.trainSchedules.weekday.southbound).toEqual([]);
    },
  );

  it("sends the website and newer apps the published schedule", async () => {
    expect(await get("/data/schedules.json")).toEqual(schedule);
    expect(await get("/data/schedules.json?calendars=1", "capacitor://localhost")).toEqual(schedule);
  });
});

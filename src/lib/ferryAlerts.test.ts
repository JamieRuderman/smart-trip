import { describe, expect, it } from "vitest";
import { ferryAlertsOn } from "./ferryAlerts";
import type { FerryAlert } from "@/types/ferryAlerts";

const alert = (id: string, startDate: string, endDate: string | null): FerryAlert => ({
  id,
  title: id,
  startDate,
  endDate,
});

const alerts = [
  alert("gate", "2026-12-10", null),
  alert("monday", "2026-12-14", "2026-12-14"),
  alert("week", "2026-12-14", "2026-12-18"),
];
const idsOn = (date: string) => ferryAlertsOn(alerts, date).map((a) => a.id);

describe("ferryAlertsOn", () => {
  it("lists every alert covering the day, soonest to end first", () => {
    expect(idsOn("2026-12-14")).toEqual(["monday", "week", "gate"]);
  });

  it("leaves a one-day alert off the days around it", () => {
    expect(idsOn("2026-12-13")).toEqual(["gate"]);
    expect(idsOn("2026-12-15")).toEqual(["week", "gate"]);
  });

  it("is empty before any alert starts", () => {
    expect(idsOn("2026-12-09")).toEqual([]);
  });
});

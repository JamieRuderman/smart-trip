// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bundledSchedulePayload, type SchedulePayload } from "@/data/scheduleData";
import { useFocusedTripLive } from "@/hooks/useFocusedTripLive";
import {
  restoreCachedSchedule,
  SCHEDULE_STORAGE_KEY,
  useScheduleSync,
} from "@/hooks/useScheduleData";
import {
  loadFocusedTrip,
  saveFocusedTrip,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import {
  getFilteredTrips,
  getScheduleMeta,
  setScheduleData,
  smartScheduleOn,
} from "@/lib/scheduleUtils";

vi.mock("@/App", () => ({ default: () => null }));
vi.mock("@/hooks/useTripUpdates", () => ({
  findRealtimeStatus: () => null,
  useTripRealtimeStatusMap: () => ({
    statusMap: new Map(),
    canceledByStartTime: new Map(),
    lastUpdated: null,
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BUNDLED = { ...bundledSchedulePayload, generatedAt: "2099-05-21T14:00:00Z" };
const NOW = new Date(2099, 4, 23, 0);
const SERVICE_DATE = "2099-05-23";
const [run] = getFilteredTrips("Larkspur", "Windsor", "weekend", true, "weekday");
const FOCUSED: FocusedTrip = {
  source: "user",
  fromStation: "Larkspur",
  toStation: "Windsor",
  tripNumber: run.trip,
  scheduleType: "weekend",
  serviceDate: SERVICE_DATE,
  viaFerry: true,
  reminder: {
    leadMinutes: 30,
    notificationId: 1,
    reminderAt: new Date(2099, 4, 23, 1).getTime(),
    title: "Ferry reminder",
    body: "Leave for the ferry",
  },
};

function payload(generatedAt: string, ferry: "none" | "weekday"): SchedulePayload {
  return {
    ...BUNDLED,
    generatedAt,
    serviceCalendars: { smart: {}, ferry: { [SERVICE_DATE]: ferry } },
  };
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  setScheduleData(payload(BUNDLED.generatedAt, "none"), "bundled");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setScheduleData(bundledSchedulePayload, "bundled");
});

describe("offline schedule at app launch", () => {
  it("restores a saved ferry trip and its reminder before routing", async () => {
    localStorage.setItem(
      SCHEDULE_STORAGE_KEY,
      JSON.stringify(payload("2099-05-22T14:00:00Z", "weekday")),
    );
    saveFocusedTrip(FOCUSED);
    const host = document.createElement("div");
    host.id = "root";
    document.body.append(host);

    await act(async () => {
      await import("../main");
    });

    expect(getScheduleMeta().source).toBe("cached");
    expect(window.location.pathname).toBe("/trip");
    expect(loadFocusedTrip()).toEqual(FOCUSED);
    host.remove();
  });

  it("keeps a newer bundled holiday when the cache predates it", () => {
    setScheduleData(
      { ...BUNDLED, serviceCalendars: { smart: { [SERVICE_DATE]: "none" }, ferry: {} } },
      "bundled",
    );
    localStorage.setItem(
      SCHEDULE_STORAGE_KEY,
      JSON.stringify(payload("2099-05-20T14:00:00Z", "weekday")),
    );
    restoreCachedSchedule();

    expect(getScheduleMeta().source).toBe("bundled");
    expect(smartScheduleOn(SERVICE_DATE)).toBeNull();
  });
});

describe("schedule refresh", () => {
  it("rebuilds the connection when a refreshed calendar adds weekday ferries", async () => {
    const fresh = payload("2099-05-22T14:00:00Z", "weekday");
    let finish: (response: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => {
      finish = resolve;
    })));

    function Trip() {
      useScheduleSync();
      const { trip } = useFocusedTripLive(FOCUSED, NOW.getTime());
      return trip?.inboundFerry?.depart ?? "No connection";
    }

    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(createElement(Trip)));
    expect(host.textContent).toBe("No connection");

    await act(async () => finish(Response.json(fresh)));
    expect(host.textContent).toBe(run.inboundFerry?.depart);
    expect(getScheduleMeta().source).toBe("remote");
    expect(JSON.parse(localStorage.getItem(SCHEDULE_STORAGE_KEY) ?? "null")).toEqual(fresh);

    await act(async () => root.unmount());
  });
});

// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bundledSchedulePayload, type SchedulePayload } from "@/data/scheduleData";
import { useFocusedTrip } from "@/hooks/useFocusedTrip";
import { useFocusedTripLive } from "@/hooks/useFocusedTripLive";
import {
  restoreCachedSchedule,
  SCHEDULE_STORAGE_KEY,
  useScheduleSync,
} from "@/hooks/useScheduleData";
import {
  FOCUSED_TRIP_STORAGE_KEY,
  loadFocusedTrip,
  saveFocusedTrip,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import { cancelAlertChannels } from "@/lib/alertChannel";
import { reconcileFocusedTripSchedule } from "@/lib/liveActivityController";
import { armWebTimer } from "@/lib/notificationScheduler";
import { APP_REFRESH_EVENT } from "@/lib/refreshEvents";
import { openTripViewOnLaunch } from "@/lib/tripView";
import {
  getFilteredTrips,
  getScheduleMeta,
  setScheduleData,
  smartScheduleOn,
} from "@/lib/scheduleUtils";

vi.mock("@/App", () => ({ default: () => null }));
vi.mock("@/lib/alertChannel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/alertChannel")>()),
  cancelAlertChannels: vi.fn(async () => true),
}));
vi.mock("@/lib/notificationScheduler", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notificationScheduler")>()),
  armWebTimer: vi.fn(),
}));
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
  vi.clearAllMocks();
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
  it("keeps the focus offline and restores it and its timer when a later fetch recovers the ferry", async () => {
    localStorage.setItem(
      SCHEDULE_STORAGE_KEY,
      JSON.stringify(payload("2099-05-20T14:00:00Z", "weekday")),
    );
    saveFocusedTrip(FOCUSED);
    restoreCachedSchedule();
    openTripViewOnLaunch();
    expect(localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY)).not.toBeNull();
    const fetchSchedule = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json({
        ...payload("2099-05-22T14:00:00Z", "weekday"),
        serviceCalendars: undefined,
      }))
      .mockResolvedValueOnce(Response.json(payload("2099-05-22T14:00:00Z", "weekday")));
    vi.stubGlobal("fetch", fetchSchedule);

    function Trip() {
      useScheduleSync(reconcileFocusedTripSchedule);
      const { focusedTrip } = useFocusedTrip();
      return focusedTrip?.reminder?.title ?? "No visible trip";
    }
    const host = document.createElement("div");
    const root = createRoot(host);

    await act(async () => root.render(createElement(Trip)));
    expect(host.textContent).toBe("No visible trip");
    expect(localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY)).not.toBeNull();

    const refresh = () => window.dispatchEvent(new Event(APP_REFRESH_EVENT));
    await act(async () => { refresh(); });
    expect(getScheduleMeta().source).toBe("remote");
    expect(localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY)).not.toBeNull();
    expect(cancelAlertChannels).not.toHaveBeenCalled();

    await act(async () => { refresh(); });
    expect(host.textContent).toBe(FOCUSED.reminder?.title);
    expect(loadFocusedTrip()).toEqual(FOCUSED);
    expect(armWebTimer).toHaveBeenCalledWith(
      expect.objectContaining({ id: FOCUSED.reminder?.notificationId, at: FOCUSED.reminder?.reminderAt }),
      expect.any(Function),
    );
    await act(async () => root.unmount());
  });

  it("cancels both saved alerts before deleting a trip that the remote timetable removes", async () => {
    const reminder = { ...FOCUSED.reminder!, alarmId: "leave" };
    const getOffAlarm = { ...reminder, notificationId: 2, alarmId: "get-off" };
    saveFocusedTrip({ ...FOCUSED, reminder, getOffAlarm });

    let finishCancellation: () => void = () => {};
    vi.mocked(cancelAlertChannels).mockImplementationOnce(() =>
      new Promise<boolean>((resolve) => { finishCancellation = () => resolve(true); }),
    );
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(payload("2099-05-22T14:00:00Z", "none"))));

    function App() {
      useScheduleSync(reconcileFocusedTripSchedule);
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(createElement(App)));
    expect(cancelAlertChannels).toHaveBeenCalledWith(reminder);
    expect(cancelAlertChannels).toHaveBeenCalledWith(getOffAlarm);
    expect(localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY)).not.toBeNull();

    await act(async () => finishCancellation());
    expect(localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY)).toBeNull();
    await act(async () => root.unmount());
  });

  it("retains alert IDs after failed cancellation and clears the trip on a later refresh", async () => {
    const reminder = { ...FOCUSED.reminder!, alarmId: "leave" };
    const getOffAlarm = { ...reminder, notificationId: 2, alarmId: "get-off" };
    const focus = { ...FOCUSED, reminder, getOffAlarm };
    saveFocusedTrip(focus);
    vi.mocked(cancelAlertChannels).mockResolvedValueOnce(false);

    await reconcileFocusedTripSchedule(true);
    expect(JSON.parse(localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY)!)).toEqual(focus);

    await reconcileFocusedTripSchedule(true);
    expect(vi.mocked(cancelAlertChannels).mock.calls).toEqual([
      [reminder], [getOffAlarm], [reminder], [getOffAlarm],
    ]);
    expect(localStorage.getItem(FOCUSED_TRIP_STORAGE_KEY)).toBeNull();
  });

  it("keeps a replacement focus chosen while the canceled trip's alerts are being cleared", async () => {
    saveFocusedTrip(FOCUSED);
    let finishCancellation: () => void = () => {};
    vi.mocked(cancelAlertChannels).mockImplementationOnce(() =>
      new Promise<boolean>((resolve) => { finishCancellation = () => resolve(true); }),
    );

    const clearing = reconcileFocusedTripSchedule(true);
    const [railTrip] = getFilteredTrips("Larkspur", "Windsor", "weekend");
    const replacement = { ...FOCUSED, tripNumber: railTrip.trip, viaFerry: undefined, reminder: null };
    saveFocusedTrip(replacement);
    finishCancellation();
    await clearing;

    expect(loadFocusedTrip()).toEqual(replacement);
  });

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

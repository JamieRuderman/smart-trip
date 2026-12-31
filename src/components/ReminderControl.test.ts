// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import stations from "@/data/stations";
import "@/lib/i18n";
import { boardingInstant, reconstructFocusedTrip, type FocusedTrip } from "@/lib/focusedTrip";
import { getFilteredTrips } from "@/lib/scheduleUtils";
import { formatClockTime } from "@/lib/timeUtils";

const setReminder = vi.fn(async () => ({ ok: true }));
vi.mock("@/contexts/stationSelection", () => ({
  useStationSelection: () => ({ setReminder }),
}));
let pickLead: (minutes: number) => void;
vi.mock("./ui/wheel-picker", () => ({
  WheelPicker: ({ onChange }: { onChange: (minutes: number) => void }) => {
    pickLead = onChange;
    return null;
  },
}));

import { ReminderControl } from "./ReminderControl";

const MIN = 60_000;
const FIRST = stations[0];
const LAST = stations[stations.length - 1];
let root: Root;
let container: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("keeps a cancelled train's delayed time and wording when the lead changes", async () => {
  const run: FocusedTrip = {
    source: "user",
    tripNumber: getFilteredTrips(FIRST, LAST, "weekday")[0].trip,
    fromStation: FIRST,
    toStation: LAST,
    scheduleType: "weekday",
    serviceDate: "2026-12-30",
    reminder: null,
  };
  const trip = reconstructFocusedTrip(run)!;
  const delayed = boardingInstant(run, trip) + 20 * MIN;
  const now = delayed - 60 * MIN;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  const focusedTrip: FocusedTrip = {
    ...run,
    reminder: {
      leadMinutes: 15,
      reminderAt: delayed - 15 * MIN,
      notificationId: 1,
      title: "",
      body: "",
    },
  };
  act(() =>
    root.render(
      createElement(ReminderControl, {
        focusedTrip,
        trip,
        live: { isCanceled: true },
        minutesUntil: 40,
        isCanceledOrSkipped: true,
        isFutureService: false,
        currentTime: new Date(now),
        timeFormat: "12h",
      }),
    ),
  );
  expect(container.textContent).toContain(formatClockTime(delayed - 15 * MIN, "12h", "en"));

  act(() => pickLead(20));
  await act(async () => root.unmount());
  expect(setReminder).toHaveBeenCalledWith(
    focusedTrip,
    20,
    delayed,
    expect.objectContaining({ title: `Train ${run.tripNumber} is canceled` }),
  );
});

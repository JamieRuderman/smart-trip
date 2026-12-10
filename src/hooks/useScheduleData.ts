import { useEffect, useSyncExternalStore } from "react";
import {
  isSchedulePayload,
  type SchedulePayload,
} from "@/data/scheduleData";
import { scheduleUrl } from "@/lib/env";
import { APP_REFRESH_EVENT } from "@/lib/refreshEvents";
import {
  getScheduleMeta,
  parseGeneratedAt,
  setScheduleData,
  subscribeSchedule,
  type ScheduleSource,
} from "@/lib/scheduleUtils";

export const SCHEDULE_STORAGE_KEY = "smart-schedule-payload";

export type { ScheduleSource };

export interface ScheduleDataState {
  /** Refresh token. Stable when nothing has changed; advances whenever the
   *  underlying schedule cache is rebuilt. Other hooks key memos off this. */
  version: string;
  /** Origin of the currently-applied schedule. */
  source: ScheduleSource;
  /** Parsed `generatedAt` timestamp from the payload, or null if missing
   *  (older bundled fallbacks may lack one). */
  generatedAt: Date | null;
}

function loadCachedPayload(): SchedulePayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SCHEDULE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isSchedulePayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function applyScheduleUpdate(payload: SchedulePayload, source: "cached" | "remote"): boolean {
  const current = getScheduleMeta().generatedAt;
  const incoming = parseGeneratedAt(payload.generatedAt);
  if (current && (!incoming || incoming < current)) {
    return false;
  }
  return setScheduleData(payload, source);
}

/** Restore the offline schedule before launch routing or the providers read a
 *  focused trip. Both reconstruct the ferry leg from the active calendar. */
export function restoreCachedSchedule(): void {
  const cached = loadCachedPayload();
  if (cached) applyScheduleUpdate(cached, "cached");
}

function storeCachedPayload(payload: SchedulePayload): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SCHEDULE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors (quota, privacy mode).
  }
}

let inFlightRefresh: Promise<void> | null = null;
// True until the first remote check settles, so a shared link to a newly added
// trip reads as loading rather than missing.
let refreshing = true;
const refreshingListeners = new Set<() => void>();

function setRefreshing(value: boolean): void {
  if (refreshing === value) return;
  refreshing = value;
  refreshingListeners.forEach((listener) => listener());
}

function subscribeRefreshing(listener: () => void): () => void {
  refreshingListeners.add(listener);
  return () => {
    refreshingListeners.delete(listener);
  };
}

function getRefreshing(): boolean {
  return refreshing;
}

type ScheduleApplied = (hasServiceCalendars: boolean) => Promise<void>;

function refreshSchedulePayload(onApplied?: ScheduleApplied): Promise<void> {
  if (inFlightRefresh) return inFlightRefresh;

  setRefreshing(true);
  inFlightRefresh = fetch(scheduleUrl, { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (isSchedulePayload(data) && applyScheduleUpdate(data, "remote")) {
        storeCachedPayload(data);
        return onApplied?.(data.serviceCalendars !== undefined);
      }
    })
    .catch(() => {
      // Ignore network errors and keep bundled or cached data.
    })
    .finally(() => {
      inFlightRefresh = null;
      setRefreshing(false);
    });
  return inFlightRefresh;
}

/** Mount once at the app root to refresh on launch and on app refresh
 *  (foreground, focus, reconnect). */
export function useScheduleSync(onApplied?: ScheduleApplied): void {
  useEffect(() => {
    const refresh = () => void refreshSchedulePayload(onApplied);
    refresh();
    window.addEventListener(APP_REFRESH_EVENT, refresh);
    return () => {
      window.removeEventListener(APP_REFRESH_EVENT, refresh);
    };
  }, [onApplied]);
}

export function useScheduleData(): ScheduleDataState {
  const meta = useSyncExternalStore(subscribeSchedule, getScheduleMeta, getScheduleMeta);
  return {
    version: String(meta.version),
    source: meta.source,
    generatedAt: meta.generatedAt,
  };
}

export function useScheduleRefreshing(): boolean {
  return useSyncExternalStore(subscribeRefreshing, getRefreshing, getRefreshing);
}

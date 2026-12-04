import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { AppReview } from "@capawesome/capacitor-app-review";
import { logger } from "@/lib/logger";
import type { TripRealtimeStatus } from "@/types/gtfsRt";

const STORAGE_KEY = "smart-train-review-prompt";

const TRIPS_BEFORE_FIRST_ASK = 3;
const TRIPS_BETWEEN_ASKS = 5;
export const DAYS_BETWEEN_ASKS = 120;
const MAX_DELAY_MIN = 5;
export const HOURS_AFTER_TRIP_TO_ASK = 6;

export interface ReviewPromptState {
  completedTrips: number;
  lastCompletedAt?: number;
  lastAskedAt?: number;
  tripsAtLastAsk?: number;
  roughTripKey?: string;
}

export function isSmoothTrip(live: TripRealtimeStatus | null): boolean {
  if (!live) return true;
  return !live.isCanceled && Math.max(live.delayMinutes ?? 0, live.arrivalDelayMinutes ?? 0) <= MAX_DELAY_MIN;
}

export function isReviewDue(state: ReviewPromptState, now: number): boolean {
  if (state.lastCompletedAt == null || now - state.lastCompletedAt > HOURS_AFTER_TRIP_TO_ASK * 3_600_000) {
    return false;
  }
  if (state.lastAskedAt == null) return state.completedTrips >= TRIPS_BEFORE_FIRST_ASK;
  const daysSince = (now - state.lastAskedAt) / 86_400_000;
  const tripsSince = state.completedTrips - (state.tripsAtLastAsk ?? 0);
  return daysSince >= DAYS_BETWEEN_ASKS && tripsSince >= TRIPS_BETWEEN_ASKS;
}

const finite = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

export function loadReviewPromptState(): ReviewPromptState {
  let parsed: Record<string, unknown> | null;
  try {
    parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    return { completedTrips: 0 };
  }
  return {
    completedTrips: finite(parsed?.completedTrips) ?? 0,
    lastCompletedAt: finite(parsed?.lastCompletedAt),
    lastAskedAt: finite(parsed?.lastAskedAt),
    tripsAtLastAsk: finite(parsed?.tripsAtLastAsk),
    roughTripKey: typeof parsed?.roughTripKey === "string" ? parsed.roughTripKey : undefined,
  };
}

function saveReviewPromptState(state: ReviewPromptState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable; the count just restarts.
  }
}

export function markRoughTrip(tripKey: string) {
  const state = loadReviewPromptState();
  if (state.roughTripKey !== tripKey) saveReviewPromptState({ ...state, roughTripKey: tripKey });
}

export function recordCompletedTrip(tripKey: string, now = Date.now()) {
  const { roughTripKey, ...state } = loadReviewPromptState();
  if (roughTripKey === tripKey) {
    saveReviewPromptState(state);
    return;
  }
  saveReviewPromptState({ ...state, completedTrips: state.completedTrips + 1, lastCompletedAt: now });
}

export async function requestReviewIfDue(now = Date.now()): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  if (!isReviewDue(loadReviewPromptState(), now)) return false;
  try {
    if (!(await App.getState()).isActive) return false;
  } catch {
    return false;
  }
  const state = loadReviewPromptState();
  if (!isReviewDue(state, now)) return false;
  saveReviewPromptState({ ...state, lastAskedAt: now, tripsAtLastAsk: state.completedTrips });
  try {
    await AppReview.requestReview();
    return true;
  } catch (error) {
    logger.warn("In-app review request failed", error);
    return false;
  }
}

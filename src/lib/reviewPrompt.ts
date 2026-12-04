import { Capacitor } from "@capacitor/core";
import { AppReview } from "@capawesome/capacitor-app-review";
import { logger } from "@/lib/logger";

const STORAGE_KEY = "smart-train-review-prompt";

export const TRIPS_BEFORE_FIRST_ASK = 3;
export const TRIPS_BETWEEN_ASKS = 5;
export const DAYS_BETWEEN_ASKS = 120;
export const MAX_ARRIVAL_DELAY_MIN = 5;
export const HOURS_AFTER_TRIP_TO_ASK = 6;

export interface ReviewPromptState {
  completedTrips: number;
  lastCompletedAt?: number;
  lastAskedAt?: number;
  tripsAtLastAsk?: number;
}

export function isSmoothTrip(live: { isCanceled: boolean; arrivalDelayMinutes?: number } | null): boolean {
  if (!live) return true;
  return !live.isCanceled && (live.arrivalDelayMinutes ?? 0) <= MAX_ARRIVAL_DELAY_MIN;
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

export function loadReviewPromptState(): ReviewPromptState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<ReviewPromptState>) : null;
    if (parsed && typeof parsed.completedTrips === "number") return parsed as ReviewPromptState;
  } catch {
    // Unreadable state starts the count over rather than blocking the trip flow.
  }
  return { completedTrips: 0 };
}

function saveReviewPromptState(state: ReviewPromptState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable; the count just restarts.
  }
}

export function recordCompletedTrip(now = Date.now()) {
  const state = loadReviewPromptState();
  saveReviewPromptState({ ...state, completedTrips: state.completedTrips + 1, lastCompletedAt: now });
}

export async function requestReviewIfDue(now = Date.now()): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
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

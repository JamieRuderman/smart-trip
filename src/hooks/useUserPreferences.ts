import { useCallback, useSyncExternalStore } from "react";
import type { FareType } from "@/types/smartSchedule";
import { APP_CONSTANTS, FARE_TYPES } from "@/lib/fareConstants";
import { logger } from "@/lib/logger";

export interface UserPreferences {
  selectedFareType: FareType;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  selectedFareType: "adult",
};

const STORAGE_KEY = APP_CONSTANTS.PREFERENCES_STORAGE_KEY;

function loadPreferences(): UserPreferences {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as { selectedFareType?: string };
      const fareType = parsed.selectedFareType;
      // "none" was stored by the old "Show all fares" button.
      if (fareType && Object.keys(FARE_TYPES).includes(fareType)) {
        return { selectedFareType: fareType as FareType };
      }
    }
  } catch (error) {
    logger.warn("Failed to load user preferences", error);
  }
  return DEFAULT_PREFERENCES;
}

let current: UserPreferences | null = null;
const listeners = new Set<() => void>();

function getSnapshot(): UserPreferences {
  current ??= loadPreferences();
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function savePreferences(newPreferences: Partial<UserPreferences>) {
  current = { ...getSnapshot(), ...newPreferences };
  listeners.forEach((listener) => listener());
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch (error) {
    logger.warn("Failed to save user preferences", error);
  }
}

/** User preferences persisted to localStorage and shared by every caller. */
export function useUserPreferences() {
  const preferences = useSyncExternalStore(subscribe, getSnapshot);

  const updateSelectedFareType = useCallback((fareType: FareType) => {
    savePreferences({ selectedFareType: fareType });
  }, []);

  return {
    preferences,
    updateSelectedFareType,
  };
}

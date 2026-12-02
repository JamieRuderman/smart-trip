import { useUserPreferences } from "@/hooks/useUserPreferences";
import { isFerryLeg, placeStation, type Place } from "@/lib/places";
import { calculateFare } from "@/lib/scheduleUtils";

/** One-way price of the trip for the rider's chosen fare type, or null without a trip. */
export function useRouteFare(from: Place | "" | null, to: Place | "" | null): number | null {
  const { preferences } = useUserPreferences();
  if (!from || !to || placeStation(from) === placeStation(to)) return null;
  return calculateFare(
    placeStation(from),
    placeStation(to),
    preferences.selectedFareType,
    isFerryLeg(from, to),
  ).price;
}

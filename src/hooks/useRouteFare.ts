import { useUserPreferences } from "@/hooks/useUserPreferences";
import { isFerryLeg, placeStation, validPlace, type Place } from "@/lib/places";
import { calculateFare } from "@/lib/scheduleUtils";

/** One-way price of the trip for the rider's chosen fare type, or null without a trip. */
export function useRouteFare(from: Place | "" | null, to: Place | "" | null): number | null {
  const { preferences } = useUserPreferences();
  if (!from || !to || !validPlace(from) || !validPlace(to)) return null;
  const fromStation = placeStation(from);
  const toStation = placeStation(to);
  if (fromStation === toStation) return null;
  return calculateFare(fromStation, toStation, preferences.selectedFareType, isFerryLeg(from, to)).price;
}

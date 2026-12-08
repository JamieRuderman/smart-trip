import type { Station } from "@/types/smartSchedule";
import { FERRY_CONSTANTS } from "./fareConstants";
import { getStationIndex, validStation } from "./stationUtils";

/** San Francisco: not a SMART station, reached by the Golden Gate ferry from
 *  Larkspur. */
export const SAN_FRANCISCO = "San Francisco";

/** A trip end the rider can pick — a SMART station, or San Francisco. */
export type Place = Station | typeof SAN_FRANCISCO;

/** The SMART station a place is reached from. */
export function placeStation(place: Place): Station {
  return place === SAN_FRANCISCO ? FERRY_CONSTANTS.FERRY_STATION : place;
}

/** `place` when it's San Francisco or on the line, else null — for a selection
 *  that may be empty ("") or a stale stored name. */
export function validPlace(place: Place | ""): Place | null {
  return place === SAN_FRANCISCO ? place : validStation(place);
}

/** The span of line indexes a trip covers, once both its ends are picked. */
export function tripRange(
  from: Place | "" | null,
  to: Place | "" | null,
): { min: number; max: number } | null {
  const a = from && validPlace(from);
  const b = to && validPlace(to);
  if (!a || !b) return null;
  const ends = [getStationIndex(placeStation(a)), getStationIndex(placeStation(b))];
  return { min: Math.min(...ends), max: Math.max(...ends) };
}

/** Whether a trip between these ends rides the ferry at its Larkspur end. */
export function isFerryLeg(from: Place | "", to: Place | ""): boolean {
  return from === SAN_FRANCISCO || to === SAN_FRANCISCO;
}

/** The ends a rider picked, from a leg's stations and whether its Larkspur end
 *  continues by ferry to San Francisco. */
export function legPlaces(
  fromStation: Station,
  toStation: Station,
  viaFerry: boolean,
): { from: Place; to: Place } {
  const place = (station: Station): Place =>
    viaFerry && station === FERRY_CONSTANTS.FERRY_STATION ? SAN_FRANCISCO : station;
  return { from: place(fromStation), to: place(toStation) };
}

/** Route of a place's page: a station, or San Francisco's ferry terminal. */
export const PLACE_PATH = "/station/:place";

export function placePath(place: Place): string {
  return `/station/${encodeURIComponent(place)}`;
}

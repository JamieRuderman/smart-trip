import { TOKEN } from "@/components/SmartLineDiagram/tokens";
import { SAN_FRANCISCO, placeStation, validPlace, type Place } from "./places";
import { getStationIndex, stationTrackColor } from "./stationUtils";

/** A stop's piece of the line: the track toward the previous stop, its ring,
 *  and the track toward the next stop. */
export interface StopLineColors {
  above: string;
  dot: string;
  below: string;
}

/**
 * A station list's stop colors, matching the line map: zone colors, until both
 * trip ends are picked — then everything outside the trip turns the muted track
 * color, and the track stops colored at each end's ring.
 */
export function stopLineColors(
  place: Place,
  from: Place | "",
  to: Place | "",
): StopLineColors {
  const zone = stationTrackColor(placeStation(place));
  const a = validPlace(from);
  const b = validPlace(to);
  const trip = a && b;
  const uniform = (color: string) => ({ above: color, dot: color, below: color });

  if (place === SAN_FRANCISCO) {
    if (place === a || place === b) return uniform(zone);
    return uniform(trip ? TOKEN.mutedTrack : TOKEN.detailStroke);
  }
  if (!trip) return uniform(zone);

  const i = getStationIndex(place);
  const ends = [getStationIndex(placeStation(a)), getStationIndex(placeStation(b))];
  const min = Math.min(...ends);
  const max = Math.max(...ends);
  const paint = (inTrip: boolean) => (inTrip ? zone : TOKEN.mutedTrack);
  return {
    above: paint(i > min && i <= max),
    dot: paint(i >= min && i <= max),
    below: paint(i >= min && i < max),
  };
}

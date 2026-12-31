import { useMemo } from "react";
import { useScheduleData } from "@/hooks/useScheduleData";
import {
  isFocusedTripToday,
  reconstructFocusedTrip,
  type FocusedTrip,
} from "@/lib/focusedTrip";
import {
  findRealtimeStatus,
  useTripRealtimeStatusMap,
} from "@/hooks/useTripUpdates";
import { isLegSkipped } from "@/lib/legSkip";
import type { ProcessedTrip } from "@/lib/scheduleUtils";
import type { TripRealtimeStatus } from "@/types/gtfsRt";

export interface FocusedTripLive {
  /** The focused trip reconstructed from the schedule, or null when it's no
   *  longer in the timetable. */
  trip: ProcessedTrip | null;
  /** Realtime status for the focused leg, or null when the feed has nothing
   *  for it OR the focus is a future-service run (see below). */
  live: TripRealtimeStatus | null;
  /** When the GTFS-RT data was last fetched (null if never — i.e. not loaded). */
  lastUpdated: Date | null;
  /** Not cancelled or skipping the leg. False for today's run until the feed
   *  loads, since a cancelled one looks like it runs before then. */
  knownToRun: boolean;
}

/**
 * Shared focused-trip realtime derivation used by the My Trip view, the
 * schedule's trip bar, and the app-root workers that track the focused trip
 * ({@link LiveActivitySync}, {@link FocusedTripAutoClear}). Reconstructs the trip, looks up its realtime
 * status (primary by departure time, cancelled-fallback by origin start time),
 * and gates that status to the focus's own service date — the RT feed describes
 * TODAY's runs only, so a future-service focus (e.g. a weekend trip picked on a
 * weekday) must not inherit live data from a same-numbered run today.
 *
 * `now` (epoch ms) is passed in so each caller keeps its own tick cadence.
 */
export function useFocusedTripLive(
  focusedTrip: FocusedTrip,
  now: number,
): FocusedTripLive {
  const { version } = useScheduleData();
  const trip = useMemo(
    () => reconstructFocusedTrip(focusedTrip),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reconstruction reads the active schedule
    [focusedTrip, version],
  );
  const trips = useMemo(() => (trip ? [trip] : []), [trip]);
  const { statusMap, canceledByStartTime, lastUpdated } =
    useTripRealtimeStatusMap(
      focusedTrip.fromStation,
      focusedTrip.toStation,
      trips,
      focusedTrip.serviceDate.replace(/-/g, ""),
    );

  const realtimeStatus = useMemo(
    () => (trip ? findRealtimeStatus({ statusMap, canceledByStartTime }, trip) : null),
    [statusMap, canceledByStartTime, trip],
  );

  const today = isFocusedTripToday(focusedTrip, new Date(now));
  const live = today ? realtimeStatus : null;
  const knownToRun =
    !today ||
    (lastUpdated != null &&
      !live?.isCanceled &&
      !isLegSkipped(live, focusedTrip.fromStation, focusedTrip.toStation));

  return { trip, live, lastUpdated, knownToRun };
}

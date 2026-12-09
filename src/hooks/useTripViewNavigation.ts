import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useStationSelection, type PreviewTrip } from "@/contexts/stationSelection";
import { isFocusedTrainToday } from "@/lib/focusedTrip";
import {
  findFullCorridorTrip,
  ferryScheduleFor,
  getTodayScheduleType,
  tripServesLeg,
  type ProcessedTrip,
} from "@/lib/scheduleUtils";
import { isSouthbound, stationIndexMap } from "@/lib/stationUtils";
import { pickDisplayFromStation } from "@/lib/pickDisplayFromStation";
import { SAN_FRANCISCO } from "@/lib/places";
import stations from "@/data/stations";
import type { MapTrain } from "@/hooks/useMapTrains";
import { hasInAppHistory, TRIP_VIEW_PATH } from "@/lib/tripView";
import { upTarget } from "@/lib/sitemap";

/** Open the trip page — My Trip, or `preview`'s train — keeping the current
 *  query params (the selected leg) like the other in-app links. The train goes
 *  into the URL too, so the history entry can bring it back. */
export function useOpenTripView(): (
  preview?: PreviewTrip | null,
  options?: { replace?: boolean },
) => void {
  const navigate = useNavigate();
  const location = useLocation();
  const { setPreviewTrip } = useStationSelection();
  return useCallback(
    (preview: PreviewTrip | null = null, options?: { replace?: boolean }) => {
      setPreviewTrip(preview);
      const params = new URLSearchParams(location.search);
      for (const key of ["trip", "type", "tripFrom", "tripTo"]) params.delete(key);
      if (preview) {
        params.set("trip", String(preview.tripNumber));
        params.set("type", preview.scheduleType);
        if (preview.from !== params.get("from")) params.set("tripFrom", preview.from);
        if (preview.to !== params.get("to")) params.set("tripTo", preview.to);
      }
      navigate({ pathname: TRIP_VIEW_PATH, search: `?${params}` }, options);
    },
    [navigate, location.search, setPreviewTrip],
  );
}

/**
 * Go up: back to the trip or map page that opened this one, else to the sitemap parent.
 * Pops when that page is in the history below, else replaces this entry so system Back doesn't bounce.
 */
export function useGoUp(): () => void {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    const { path, steps } = upTarget(location.pathname);
    if (steps != null) navigate(-steps);
    else navigate({ pathname: path, search: location.search }, { replace: true });
  }, [navigate, location.pathname, location.search]);
}

/** Leave the My Trip view, back to the schedule when there's nowhere to pop. */
export function useLeaveTripView(): () => void {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    if (hasInAppHistory()) navigate(-1);
    else navigate({ pathname: "/", search: location.search }, { replace: true });
  }, [navigate, location.search]);
}

/** Open the trip page for a train tapped on a map: My Trip when it's the
 *  rider's focused train, else a preview on their selected leg when the train
 *  serves it and hasn't reached its start yet, else on the run the map shows
 *  (from where the train is now). */
export function useOpenTrainPage(): (trip: ProcessedTrip) => void {
  const {
    fromPlace,
    toPlace,
    fromStation,
    toStation,
    viaFerry,
    focusedTrip,
  } = useStationSelection();
  const openTripView = useOpenTripView();
  return useCallback(
    (trip: ProcessedTrip) => {
      const now = new Date();
      const scheduleType = getTodayScheduleType(now);
      const southbound = isSouthbound(trip.fromStation, trip.toStation);
      if (isFocusedTrainToday(focusedTrip, trip.trip, southbound, now)) {
        openTripView();
      } else if (
        fromPlace &&
        toPlace &&
        fromStation &&
        toStation &&
        tripServesLeg(
          trip.trip,
          fromStation,
          toStation,
          scheduleType,
          viaFerry,
          ferryScheduleFor(now, scheduleType),
        ) &&
        (southbound
          ? stationIndexMap[trip.fromStation] <= stationIndexMap[fromStation]
          : stationIndexMap[trip.fromStation] >= stationIndexMap[fromStation])
      ) {
        openTripView({ tripNumber: trip.trip, from: fromPlace, to: toPlace, scheduleType });
      } else {
        openTripView({
          tripNumber: trip.trip,
          from: trip.inboundFerry ? SAN_FRANCISCO : trip.fromStation,
          to: trip.outboundFerry ? SAN_FRANCISCO : trip.toStation,
          scheduleType,
        });
      }
    },
    [focusedTrip, fromPlace, toPlace, fromStation, toStation, viaFerry, openTripView],
  );
}

/** Open the trip page for a live train marker: its run from the station it
 *  last served to the end of the line. Does nothing for a marker that can't be
 *  matched to the timetable. */
export function useOpenMapTrain(): (train: MapTrain) => void {
  const openTrainPage = useOpenTrainPage();
  return useCallback(
    (train: MapTrain) => {
      if (train.tripNumber == null || train.directionId == null || train.startTime == null) {
        return;
      }
      const southbound = train.directionId === 0;
      const match = findFullCorridorTrip(train.directionId, train.startTime, train.tripNumber);
      if (!match) return;
      openTrainPage({
        ...match,
        fromStation: pickDisplayFromStation(train, southbound),
        toStation: southbound ? stations[stations.length - 1] : stations[0],
      });
    },
    [openTrainPage],
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStationSelection } from "@/contexts/stationSelection";
import { useScheduleData } from "@/hooks/useScheduleData";
import { getFilteredTrips } from "@/lib/scheduleUtils";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { useServiceAlerts } from "@/hooks/useServiceAlerts";
import { useGeolocation } from "@/hooks/useGeolocation";
import {
  getClosestStationWithMargin,
  isClosestStationConfident,
} from "@/lib/stationUtils";
import { focusedTripIsLeg } from "@/lib/focusedTrip";
import {
  HEADER_HEIGHTS,
  HEADER_MAX_HEIGHTS,
  useResponsiveHeaderHeights,
  useStickyHeaderCollapse,
} from "@/hooks/useHeaderHeights";
import { StickyHeader } from "./StickyHeader";
import { ScheduleResults } from "./ScheduleResults";
import { FareSection } from "./FareSection";
import BottomInfoBar from "./BottomInfoBar";
import { ServiceAlert } from "./ServiceAlert";
import { AndroidBetaCard } from "./AndroidBetaCard";
import { OfflineBanner } from "./OfflineBanner";
import { NoTripsFound } from "./NoTripsFound";
import { MapDiagramPreviewCard } from "./MapDiagramPreviewCard";
import { ActiveTripBar } from "./ActiveTripBar";
import { EmptyState } from "./EmptyState";
import { TripDetailSheet } from "./TripDetailSheet";
import { ScheduleDaySwitchPrompt } from "./ScheduleDaySwitchPrompt";
import { getDevFixture } from "@/lib/devFixtures";
import { useOpenTripView } from "@/hooks/useTripViewNavigation";
import { AppMenuSheet } from "./menu/AppMenuSheet";
import type { MenuView } from "./menu/menuView";

// Opening a train leaves this page, so component state would collapse the
// earlier trains the rider expanded by the time they come back.
let showAllTripsOnReturn = false;

export function TrainScheduleApp() {
  const { version: scheduleDataVersion } = useScheduleData();
  const headerContainerRef = useRef<HTMLDivElement>(null);
  const headerHeights = useResponsiveHeaderHeights();
  useStickyHeaderCollapse(headerContainerRef, headerHeights);
  const maxHeaderHeight =
    headerHeights.logo === HEADER_HEIGHTS.logo.large
      ? HEADER_MAX_HEIGHTS.large
      : HEADER_MAX_HEIGHTS.small;
  const {
    fromPlace,
    toPlace,
    fromStation,
    toStation,
    viaFerry,
    scheduleType,
    setFromStation,
    setToStation,
    setScheduleType,
    swapStations,
    setPreviewTrip,
    focusedTrip,
  } = useStationSelection();

  const currentTime = useMinuteClock();
  const openTripView = useOpenTripView();

  // The previewed train lives until the rider is back on the schedule, so a
  // trip page reached again through history still shows it.
  useEffect(() => setPreviewTrip(null), [setPreviewTrip]);

  const [showAllTrips, setShowAllTrips] = useState(() => showAllTripsOnReturn);
  useEffect(() => {
    showAllTripsOnReturn = showAllTrips;
  }, [showAllTrips]);
  const toggleShowAllTrips = useCallback(() => {
    setShowAllTrips((prev) => !prev);
  }, []);

  // `scheduleDataVersion` is a refresh token from useScheduleData(); included
  // so trips recompute when cached/remote schedule data swaps in memory.
  const filteredTrips = useMemo(() => {
    if (!fromStation || !toStation) return [];
    return getFilteredTrips(fromStation, toStation, scheduleType, viaFerry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromStation, toStation, viaFerry, scheduleType, scheduleDataVersion]);

  const { alerts } = useServiceAlerts(fromStation, toStation);

  // One-shot location for closest-station auto-select. We fetch a single fix
  // (native: on mount; web: on explicit request) rather than watching — the
  // schedule page has no live-location UI, so a continuous watch would drain
  // battery for no visible benefit. `requestLocation` re-fetches on demand for
  // the "use my location" button.
  const {
    lat,
    lng,
    accuracy,
    timestampMs,
    loading: locationLoading,
    requestLocation,
  } = useGeolocation({
    watch: false,
    autoRequestOnNative: true,
  });
  const closestFix =
    lat != null && lng != null ? getClosestStationWithMargin(lat, lng) : null;
  const closestStation = closestFix?.station ?? null;
  // A coarse fix (cell/Wi-Fi, off by ~1 km) can sit nearer a neighboring
  // station than the true one; only trust the pick when its accuracy radius
  // fits inside the margin to the runner-up.
  const closestStationConfident =
    closestFix != null &&
    isClosestStationConfident(closestFix.marginKm, accuracy);

  // Auto-select from station when location first resolves (native or first web grant).
  // Skip if the closest station is already the destination — that would create an invalid route.
  // Skip low-confidence fixes so a coarse first fix doesn't silently mis-snap.
  const didAutoSelect = useRef(false);
  useEffect(() => {
    if (
      closestStation &&
      closestStationConfident &&
      !fromStation &&
      !didAutoSelect.current &&
      closestStation !== toStation
    ) {
      didAutoSelect.current = true;
      setFromStation(closestStation);
    }
  }, [closestStation, closestStationConfident, fromStation, toStation, setFromStation]);

  // When the user explicitly taps the location button we ALWAYS request a fresh
  // fix rather than reusing whatever position resolved on mount — a stale or
  // coarse first fix must not be re-served on every tap. A ref marks the manual
  // request as in flight; the effect below applies the result once the fresh
  // fix lands (keyed on its timestamp so an identical repeat pick still clears
  // the flag).
  const locationRequestedRef = useRef(false);
  // Timestamp of the fix present when the tap fired; only a strictly newer fix
  // counts as the fresh result, so a failed/timed-out re-request never falls
  // back to re-applying the stale mount fix.
  const requestedAtFixTsRef = useRef<number | null>(null);

  const applyClosestStation = useCallback(
    (station: NonNullable<typeof closestStation>) => {
      setFromStation(station);
      if (station === toStation) {
        setToStation("");
      }
    },
    [setFromStation, setToStation, toStation],
  );

  useEffect(() => {
    if (!locationRequestedRef.current || locationLoading) return;
    if (closestStation == null || timestampMs == null) return;
    if (timestampMs === requestedAtFixTsRef.current) return;
    locationRequestedRef.current = false;
    applyClosestStation(closestStation);
  }, [applyClosestStation, closestStation, locationLoading, timestampMs]);

  const handleRequestLocation = useCallback(() => {
    locationRequestedRef.current = true;
    requestedAtFixTsRef.current = timestampMs;
    requestLocation();
  }, [requestLocation, timestampMs]);

  // Dev-only: ?devTrip=<scenario> opens the sheet with fixture data
  const devFixture = useMemo(() => {
    if (!import.meta.env.DEV) return null;
    const param = new URLSearchParams(window.location.search).get("devTrip");
    return param ? getDevFixture(param) : null;
  }, []);

  // Highlight the focused trip's row blue only when the home leg IS the focused
  // leg: the row and its sheet show this leg's times, stops and fare, so the
  // same train on another leg would read as "My Trip" with the wrong trip. The
  // row stays in the list (the trip bar below also links to it); the
  // duplication is intentional.
  const focusedTripNumber =
    fromStation &&
    toStation &&
    focusedTripIsLeg(focusedTrip, fromStation, toStation, scheduleType, viaFerry)
      ? focusedTrip.tripNumber
      : null;

  const openTrip = useCallback(
    (tripNumber: number) => {
      openTripView(
        tripNumber === focusedTripNumber || !fromPlace || !toPlace
          ? null
          : { tripNumber, from: fromPlace, to: toPlace, scheduleType },
      );
    },
    [focusedTripNumber, fromPlace, toPlace, scheduleType, openTripView],
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<MenuView>("root");
  const openMenu = useCallback((view: MenuView = "root") => {
    setMenuView(view);
    setMenuOpen(true);
  }, []);
  const openRootMenu = useCallback(() => openMenu(), [openMenu]);
  const openHowToPay = useCallback(() => openMenu("pay"), [openMenu]);

  return (
    <div
      className="min-h-[100dvh] bg-card md:bg-background relative"
      ref={headerContainerRef}
    >
      <StickyHeader
        fromStation={fromPlace}
        toStation={toPlace}
        headerHeights={headerHeights}
        onFromStationChange={setFromStation}
        onToStationChange={setToStation}
        onSwapStations={swapStations}
        closestStation={closestStation}
        locationLoading={locationLoading}
        onRequestLocation={handleRequestLocation}
        onOpenMenu={openRootMenu}
      />

      <main
        className="flex flex-col min-h-[100vh] container mx-auto px-4 pb-4 md:pb-6 space-y-4"
        role="main"
        aria-label="Train schedule planning interface"
        style={{
          overflowAnchor: "none",
          paddingTop: `calc(${maxHeaderHeight}px + var(--safe-area-top))`,
        }}
      >
        {/* Connectivity banner — only renders when offline */}
        <OfflineBanner />

        {/* Service Alerts */}
        <ServiceAlert alerts={alerts} />

        <AndroidBetaCard />

        {/* Live Train Map */}
        <MapDiagramPreviewCard />

        {/* Empty State - No stations selected */}
        {(!fromStation || !toStation) && <EmptyState />}

        {/* Schedule Results */}
        {filteredTrips.length > 0 && fromStation && toStation && (
          <ScheduleResults
            filteredTrips={filteredTrips}
            fromStation={fromStation}
            toStation={toStation}
            currentTime={currentTime}
            showAllTrips={showAllTrips}
            onToggleShowAllTrips={toggleShowAllTrips}
            timeFormat="12h"
            scheduleType={scheduleType}
            onScheduleTypeChange={setScheduleType}
            onSelectTrip={openTrip}
            focusedTripNumber={focusedTripNumber}
          />
        )}
        {fromStation && toStation && filteredTrips.length === 0 && (
          <NoTripsFound
            scheduleType={scheduleType}
            onScheduleTypeChange={setScheduleType}
          />
        )}

        {/* Fare Section */}
        {fromPlace && toPlace && (
          <FareSection from={fromPlace} to={toPlace} onShowHowToPay={openHowToPay} />
        )}

        {/* Bottom bar */}
        <BottomInfoBar />

        {/* The way back to the full-page My Trip view while a trip is
            focused (floating; reserves its own space at the page's end). */}
        <ActiveTripBar currentTime={currentTime} />
      </main>

      <AppMenuSheet
        isOpen={menuOpen}
        view={menuView}
        onViewChange={setMenuView}
        onClose={() => setMenuOpen(false)}
      />

      {/* Dev fixture sheet — only rendered in dev mode via ?devTrip=<scenario> */}
      {devFixture && (
        <TripDetailSheet
          isOpen={true}
          onClose={() => {}}
          trip={devFixture.trip}
          fromStation={devFixture.trip.fromStation}
          toStation={devFixture.trip.toStation}
          currentTime={currentTime}
          lastUpdated={null}
          realtimeStatus={devFixture.realtimeStatus}
          timeFormat="12h"
          isNextTrip={false}
          scheduleType={scheduleType}
          vehiclePositionOverride={devFixture.vehiclePosition}
        />
      )}

      <ScheduleDaySwitchPrompt currentTime={currentTime} />
    </div>
  );
}

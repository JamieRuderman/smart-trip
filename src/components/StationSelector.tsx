import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowUpDown,
  MapPin,
  CornerDownRight,
  Ship,
  LocateFixed,
  Loader2,
} from "lucide-react";
import { getAllStations, getStationIndex } from "@/lib/stationUtils";
import { stopLineColors } from "@/lib/stopLineColors";
import { SAN_FRANCISCO, placeStation, type Place } from "@/lib/places";
import type { Station } from "@/types/smartSchedule";
import { PillBadge } from "./PillBadge";
import { StopLineSlice } from "./StopLine";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export type StationSelectorProps = {
  fromStation: Place | "";
  toStation: Place | "";
  onFromStationChange: (place: Place) => void;
  onToStationChange: (place: Place) => void;
  onSwapStations: () => void;
  closestStation?: Station | null;
  locationLoading?: boolean;
  onRequestLocation?: () => void;
};

const PlaceName = ({ place }: { place: Place }) => (
  <div className="flex items-center gap-2">
    <span>{place}</span>
    {place === SAN_FRANCISCO && <Ship className="h-4 w-4" aria-hidden="true" />}
  </div>
);

const PlaceSelectItem = ({
  place,
  ferryHint,
  badge,
  ...props
}: {
  place: Place;
  /** Subtitle under San Francisco. */
  ferryHint: string;
  badge?: React.ReactNode;
} & Omit<React.ComponentProps<typeof SelectItem>, "value">) => (
  <SelectItem value={place} {...props}>
    <div className="flex items-center w-full">
      {place === SAN_FRANCISCO ? (
        <span className="flex flex-col">
          <PlaceName place={place} />
          <span className="text-xs text-muted-foreground">{ferryHint}</span>
        </span>
      ) : (
        <span>{place}</span>
      )}
      {badge}
    </div>
  </SelectItem>
);

const TAP_SLOP_PX = 10;

export function StationSelector({
  fromStation,
  toStation,
  onFromStationChange,
  onToStationChange,
  onSwapStations,
  closestStation,
  locationLoading,
  onRequestLocation,
}: StationSelectorProps) {
  // Show location button whenever a handler is provided — on all platforms
  const showLocationButton = !!onRequestLocation;
  const { t } = useTranslation();
  const places: Place[] = getAllStations();
  const ferryHint = t("header.viaLarkspurFerry");
  const lastIndex = places.length - 1;
  const [highlighted, setHighlighted] = useState<Place | null>(null);
  // Radix focuses the first row when a list opens with nothing chosen, so only
  // follow focus once the rider navigates with keys.
  const keyboardNav = useRef(false);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const resetHighlight = () => {
    keyboardNav.current = false;
    pressStart.current = null;
    setHighlighted(null);
  };
  const endPress = () => {
    if (!pressStart.current) return;
    pressStart.current = null;
    setHighlighted(null);
  };
  const pointAt = (place: Place) => {
    keyboardNav.current = false;
    setHighlighted(place);
  };
  const listHighlight = {
    // A touch leaves the list before its click picks the row, so clearing on a
    // touch leave would blink the preview off just as the rider chooses.
    onPointerLeave: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && !keyboardNav.current) {
        setHighlighted(null);
      }
    },
    onKeyDown: () => {
      keyboardNav.current = true;
    },
    // The phone's WebView scrolls the list without a pointercancel, which left a
    // scrolled-past station previewed as if it had been picked.
    onScrollCapture: endPress,
  };

  const item = (
    place: Place,
    selected: Place | "",
    other: Place | "",
    otherLabel: string,
  ) => {
    const sf = place === SAN_FRANCISCO;
    const index = getStationIndex(placeStation(place));
    const endpoint = place === selected || place === other;
    const end = highlighted ?? selected;
    return (
      <PlaceSelectItem
        key={place}
        place={place}
        ferryHint={ferryHint}
        role="option"
        onPointerDown={(e) => {
          if (e.pointerType === "mouse") return;
          pressStart.current = { x: e.clientX, y: e.clientY };
          pointAt(place);
        }}
        onPointerUp={(e) => {
          const start = pressStart.current;
          if (!start) return;
          const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
          if (moved > TAP_SLOP_PX) endPress();
        }}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse") pointAt(place);
        }}
        onPointerCancel={endPress}
        onFocus={() => {
          if (keyboardNav.current) setHighlighted(place);
        }}
        className={cn("pl-10", place === other && "font-bold")}
        gutter={
          <StopLineSlice
            colors={stopLineColors(place, end, other)}
            isFirst={sf || index === 0}
            isLast={sf || index === lastIndex}
            endpoint={endpoint}
            halo={place === selected}
            className="left-0 w-10"
          />
        }
        badge={
          <>
            {place === other && (
              <PillBadge label={otherLabel} color="ontime" className="ml-2" />
            )}
            {place === closestStation && (
              <PillBadge
                label={t("header.nearYou")}
                color="ontime"
                className="ml-2"
              />
            )}
          </>
        }
      />
    );
  };

  const fromItem = (place: Place) =>
    item(place, fromStation, toStation, t("header.endStation"));

  const toItem = (place: Place) =>
    item(place, toStation, fromStation, t("header.startStation"));

  return (
    <div className="flex items-center gap-3 mb-2">
      {/* Visual Indicators */}
      <div className="flex flex-col items-center">
        <MapPin className="h-5 w-5 text-primary fill" />
        <div className="w-px h-6 border-l border-dotted border-muted-foreground my-2"></div>
        <CornerDownRight
          className="h-3 w-3 text-primary ml-2"
          style={{ strokeWidth: 3 }}
        />
      </div>

      {/* Station Selectors */}
      <div className="flex-1 min-w-0 space-y-3">
        <Select
          value={fromStation}
          onValueChange={onFromStationChange}
          onOpenChange={resetHighlight}
        >
          <SelectTrigger
            className="h-11"
            aria-label={t("header.selectDepartureStation")}
          >
            {fromStation ? (
              <PlaceName place={fromStation} />
            ) : (
              <SelectValue placeholder={t("header.departure")} />
            )}
          </SelectTrigger>
          <SelectContent
            role="listbox"
            aria-label={t("header.availableStations")}
            {...listHighlight}
          >
            {places.map(fromItem)}
            <SelectSeparator />
            {fromItem(SAN_FRANCISCO)}
          </SelectContent>
        </Select>

        <Select
          value={toStation}
          onValueChange={onToStationChange}
          onOpenChange={resetHighlight}
        >
          <SelectTrigger
            className="h-11"
            aria-label={t("header.selectArrivalStation")}
          >
            {toStation ? (
              <PlaceName place={toStation} />
            ) : (
              <SelectValue placeholder={t("header.destination")} />
            )}
          </SelectTrigger>
          <SelectContent
            role="listbox"
            aria-label={t("header.availableStations")}
            {...listHighlight}
          >
            {places.map(toItem)}
            <SelectSeparator />
            {toItem(SAN_FRANCISCO)}
          </SelectContent>
        </Select>
      </div>

      {/* Right column: location button (top) + swap button (bottom) */}
      <div className="flex flex-col justify-between self-stretch shrink-0 gap-3">
        {showLocationButton && (
          <Button
            variant="outline"
            size="icon"
            className="h-11 w-11"
            onClick={onRequestLocation}
            disabled={locationLoading}
            aria-label={t("header.useMyLocation")}
            title={t("header.useMyLocation")}
          >
            {locationLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        )}
        <Button
          variant="outline"
          size="icon"
          onClick={onSwapStations}
          className="h-11 w-11"
          disabled={!fromStation || !toStation}
          aria-label={t("header.swapStations")}
          title={t("header.swapStations")}
        >
          <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

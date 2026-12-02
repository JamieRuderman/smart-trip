import { memo } from "react";
import smartLogo from "@/assets/smart-logo.svg";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { HeartHandshake } from "lucide-react";
import type { Station } from "@/types/smartSchedule";
import type { Place } from "@/lib/places";
import { type HeaderHeights } from "@/hooks/useHeaderHeights";
import { ShrinkingContainer } from "./ShrinkingContainer";
import { StationSelector } from "./StationSelector";
import { useTranslation } from "react-i18next";
import { MenuButton } from "./menu/MenuButton";

export type StickyHeaderProps = {
  fromStation: Place | "";
  toStation: Place | "";
  headerHeights: HeaderHeights;
  onFromStationChange: (place: Place) => void;
  onToStationChange: (place: Place) => void;
  onSwapStations: () => void;
  closestStation?: Station | null;
  locationLoading?: boolean;
  onRequestLocation?: () => void;
};

export const StickyHeader = memo(function StickyHeader({
  fromStation,
  toStation,
  headerHeights,
  onFromStationChange,
  onToStationChange,
  onSwapStations,
  closestStation,
  locationLoading,
  onRequestLocation,
}: StickyHeaderProps) {
  const { t } = useTranslation();

  return (
    <div
      className="fixed inset-x-0 top-0 z-30"
      style={{ overflowAnchor: "none" }}
    >
      {/* Logo Header */}
      <header
        className="bg-smart-train-green mx-auto w-full max-w-screen-xl pt-safe flex flex-col items-center"
        role="banner"
      >
        <ShrinkingContainer
          heightVar="--header-logo-height"
          maxHeight={headerHeights.logo}
          className="w-full max-w-4xl"
        >
          <div className="relative flex h-full items-center justify-center">
            <img
              src={smartLogo}
              alt="Sonoma-Marin Area Rail Transit Logo"
              className="h-[calc(100%-12px)] max-w-[calc(100%-7.5rem)] object-contain sm:max-w-[calc(100%-16rem)]"
            />
            <h1 className="sr-only">SMART Train Schedule Application</h1>
            <MenuButton className="absolute right-3 top-2" />
          </div>
        </ShrinkingContainer>
      </header>

      {/* Route Selector with layered background */}
      <div className="container mx-auto px-4 max-w-screen-xl relative">
        <div
          className="absolute inset-x-0 top-0 h-[50%] bg-smart-train-green xl:rounded-b-[2rem] pointer-events-none"
          aria-hidden="true"
        />
        {/* Single Route Selector */}
        <Card className="max-w-4xl mx-auto relative z-1 shadow-md">
          <CardHeader className="px-5 py-2">
            <ShrinkingContainer
              heightVar="--header-title-height"
              maxHeight={headerHeights.title}
            >
              <CardTitle
                id="route-planning-title"
                className="flex flex-wrap items-center justify-between my-2"
              >
                {t("header.planYourTrip")}
                <a
                  href="https://github.com/JamieRuderman/smart-train-schedule"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Community app on GitHub"
                >
                  <Badge
                    variant="subtle"
                    className="gap-1 tracking-normal font-normal text-foreground/70 hover:bg-muted/70"
                  >
                    <HeartHandshake
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    {t("header.communityApp")}
                  </Badge>
                </a>
              </CardTitle>
            </ShrinkingContainer>
          </CardHeader>
          <CardContent className="px-5 pb-2">
            <StationSelector
              fromStation={fromStation}
              toStation={toStation}
              onFromStationChange={onFromStationChange}
              onToStationChange={onToStationChange}
              onSwapStations={onSwapStations}
              closestStation={closestStation}
              locationLoading={locationLoading}
              onRequestLocation={onRequestLocation}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
});

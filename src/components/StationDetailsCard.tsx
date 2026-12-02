import type { ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import {
  Accessibility,
  Bike,
  Bus,
  BusFront,
  MapPin,
  ParkingSquare,
  type LucideIcon,
} from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { ExternalLink } from "@/components/info/infoParts";
import { STATION_DETAILS, type StationParking } from "@/data/stationDetails";
import { STATION_COORDINATES } from "@/data/stations";
import type { Station } from "@/types/smartSchedule";

function mapsUrl(station: Station): string {
  const { lat, lng } = STATION_COORDINATES[station];
  return Capacitor.getPlatform() === "ios"
    ? `https://maps.apple.com/?ll=${lat},${lng}&q=${encodeURIComponent(station)}`
    : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

function DetailRow({
  icon: Icon,
  lead,
  children,
}: {
  icon: LucideIcon;
  lead: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium text-foreground">{lead}</p>
        {children && (
          <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{children}</div>
        )}
      </div>
    </li>
  );
}

function useParkingText(parking: StationParking): { lead: string; body?: string } {
  const { t } = useTranslation();
  switch (parking.kind) {
    case "lot":
      return {
        lead: t("stationDetails.parking.lotLead"),
        body: t("stationDetails.parking.lotBody", { zone: parking.parkMobileZone }),
      };
    case "parkAndRide":
      return { lead: t("stationDetails.parking.parkAndRideLead") };
    case "none":
      return {
        lead: t("stationDetails.parking.noneLead"),
        body: parking.nearbyPublic ? t("stationDetails.parking.nearbyPublic") : undefined,
      };
    case "novatoCity":
      return {
        lead: t("stationDetails.parking.novatoLead"),
        body: t("stationDetails.parking.novatoBody"),
      };
    case "civicCenter":
      return {
        lead: t("stationDetails.parking.civicLead"),
        body: t("stationDetails.parking.civicBody"),
      };
  }
}

export function StationDetailsCard({ station }: { station: Station }) {
  const { t } = useTranslation();
  const details = STATION_DETAILS[station];
  const parking = useParkingText(details.parking);

  return (
    <SectionCard className="p-5">
      <h2 className="text-lg font-semibold text-foreground">{t("stationDetails.title")}</h2>
      <ul className="mt-4 space-y-4">
        <DetailRow icon={MapPin} lead={details.address}>
          <ExternalLink href={mapsUrl(station)}>{t("stationDetails.openInMaps")}</ExternalLink>
        </DetailRow>
        <DetailRow icon={ParkingSquare} lead={parking.lead}>
          {parking.body}
        </DetailRow>
        <DetailRow icon={Bike} lead={t("stationDetails.bikesLead")}>
          {details.bikeShare ? t("stationDetails.bikeShare") : undefined}
        </DetailRow>
        {details.shuttle && (
          <DetailRow icon={BusFront} lead={t(`stationDetails.shuttle.${details.shuttle}Lead`)}>
            {t(`stationDetails.shuttle.${details.shuttle}Body`)}
          </DetailRow>
        )}
        <DetailRow icon={Bus} lead={t("stationDetails.connectionsLead")}>
          {details.connections.join(", ")}
        </DetailRow>
        <DetailRow icon={Accessibility} lead={t("stationDetails.accessible")} />
      </ul>
    </SectionCard>
  );
}

import { useTranslation } from "react-i18next";
import { Bike, ParkingSquare } from "lucide-react";
import { STATION_ORDER, type Station } from "@/data/generated/stations.generated";
import { stationTrackColor, stationZoneMap } from "@/lib/stationUtils";
import { ExternalLink, MenuList, MenuRow, MenuSection } from "./menuParts";

export function StationsMenu({ onSelect }: { onSelect: (station: Station) => void }) {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{t("menu.stations.intro")}</p>
        <MenuList>
          {STATION_ORDER.map((station) => (
            <MenuRow
              key={station}
              onClick={() => onSelect(station)}
              leading={
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: stationTrackColor(station) }}
                  aria-hidden="true"
                />
              }
              label={station}
              trailing={
                <span className="text-xs text-muted-foreground">
                  {t("stationInfo.zoneLabel", { zone: stationZoneMap[station] })}
                </span>
              }
            />
          ))}
        </MenuList>
      </div>

      <MenuSection icon={ParkingSquare} title={t("menu.stations.parkingTitle")}>
        <p>{t("menu.stations.parkingBody")}</p>
      </MenuSection>

      <MenuSection icon={Bike} title={t("menu.stations.bikesTitle")}>
        <p>{t("menu.tips.bikesParking")}</p>
        <ExternalLink href="https://www.sonomamarintrain.org/stations">
          {t("menu.stations.detailsLink")}
        </ExternalLink>
      </MenuSection>
    </div>
  );
}

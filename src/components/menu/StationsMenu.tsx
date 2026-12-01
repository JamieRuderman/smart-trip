import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Bike, ChevronRight, ParkingSquare } from "lucide-react";
import { STATION_ORDER } from "@/data/generated/stations.generated";
import { placePath } from "@/lib/places";
import { stationTrackColor, stationZoneMap } from "@/lib/stationUtils";
import { ExternalLink, MenuSection } from "./menuParts";

export function StationsMenu({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{t("menu.stations.intro")}</p>
        <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
          {STATION_ORDER.map((station) => (
            <li key={station}>
              <button
                type="button"
                onClick={() => {
                  onNavigate();
                  navigate({ pathname: placePath(station), search: location.search });
                }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-muted transition-colors"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: stationTrackColor(station) }}
                  aria-hidden="true"
                />
                <span className="flex-1 min-w-0 font-medium text-foreground">{station}</span>
                <span className="text-xs text-muted-foreground">
                  {t("stationInfo.zoneLabel", { zone: stationZoneMap[station] })}
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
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

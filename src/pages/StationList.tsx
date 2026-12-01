import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { ParkingSquare } from "lucide-react";
import { STATION_ORDER } from "@/data/generated/stations.generated";
import { placePath } from "@/lib/places";
import { stationTrackColor, stationZoneMap } from "@/lib/stationUtils";
import { InfoPageFrame } from "@/components/info/InfoPageFrame";
import { ExternalLink, LinkList, LinkRow, TipCard } from "@/components/info/infoParts";

export default function StationListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <InfoPageFrame title={t("stationList.title")} subtitle={t("stationList.subtitle")}>
      <LinkList>
        {STATION_ORDER.map((station) => (
          <LinkRow
            key={station}
            onClick={() => navigate({ pathname: placePath(station), search: location.search })}
            leading={
              <span
                className="h-3 w-3 rounded-full shrink-0"
                style={{ backgroundColor: stationTrackColor(station) }}
                aria-hidden="true"
              />
            }
            label={station}
            trailing={
              <span className="text-sm text-muted-foreground">
                {t("stationInfo.zoneLabel", { zone: stationZoneMap[station] })}
              </span>
            }
          />
        ))}
      </LinkList>

      <TipCard
        icon={ParkingSquare}
        title={t("stationList.parking.title")}
        tips={[
          { lead: t("stationList.parking.dayLead"), body: t("stationList.parking.dayBody") },
          { lead: t("stationList.parking.nightLead"), body: t("stationList.parking.nightBody") },
          { lead: t("tips.bikes.parking.lead"), body: t("tips.bikes.parking.body") },
        ]}
        footer={
          <ExternalLink href="https://www.sonomamarintrain.org/stations">
            {t("stationList.parking.link")}
          </ExternalLink>
        }
      />
    </InfoPageFrame>
  );
}

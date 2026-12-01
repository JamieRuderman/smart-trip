import { useState } from "react";
import { CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { SectionCard } from "@/components/ui/section-card";
import { calculateFare } from "@/lib/scheduleUtils";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import {
  FARE_CONSTANTS,
  FERRY_CONSTANTS,
  FERRY_FARE_PARAMS,
  fareLabelKey,
  formatFarePrice,
} from "@/lib/fareConstants";
import { isFerryLeg, placeStation, type Place } from "@/lib/places";
import type { FareType } from "@/types/smartSchedule";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, Ticket } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { TICKETS_PATH } from "@/lib/infoPages";
import { FareOptionList } from "./FareOptionList";

interface FareSectionProps {
  from: Place;
  to: Place;
}

const linkClass =
  "text-foreground underline-offset-2 hover:underline hover:text-primary transition-colors";

export function FareSection({ from, to }: FareSectionProps) {
  const { preferences } = useUserPreferences();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const selectedFareType = preferences.selectedFareType;
  const [picking, setPicking] = useState(false);

  const viaFerry = isFerryLeg(from, to);
  const fromStation = placeStation(from);
  const toStation = placeStation(to);
  if (fromStation === toStation) return null;

  const getFareDescription = (fareType: FareType): string =>
    t(fareLabelKey(fareType, viaFerry));

  const formatPrice = (price: number): string =>
    formatFarePrice(price, t("common.free"));

  const currentFare = calculateFare(
    fromStation,
    toStation,
    selectedFareType,
    viaFerry
  );

  return (
    <SectionCard>
      <CardHeader className="p-3 md:p-6 pb-0 md:pb-0">
        <CardTitle className="flex items-center justify-between gap-2">
          {t("fare.fareInformation")}
          {picking && (
            <span className="text-sm font-medium text-muted-foreground">
              {t("fare.selectYourFare")}
            </span>
          )}
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-2 p-3 md:p-6">
        {!picking ? (
          <>
            <button
              type="button"
              onClick={() => setPicking(true)}
              aria-expanded={false}
              className="status-box-primary border-0 block w-full text-left transition-colors hover:bg-primary/15"
            >
              <span className="flex justify-between items-start gap-3">
                <span className="block flex-1">
                  <span className="block text-sm text-muted-foreground">
                    {t("fare.yourFare")}
                  </span>
                  <span className="flex items-center gap-1 font-semibold">
                    {getFareDescription(selectedFareType)}
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="block mt-1 text-sm text-muted-foreground">
                    {currentFare.zones}{" "}
                    {currentFare.zones === 1
                      ? t("common.zone")
                      : t("common.zones")}{" "}
                    • {from} → {to}
                  </span>
                  {currentFare.ferryPrice != null && (
                    <span className="block text-sm text-muted-foreground">
                      {t("fare.trainPlusFerry", {
                        train: formatPrice(currentFare.trainPrice),
                        ferry: formatPrice(currentFare.ferryPrice),
                      })}
                    </span>
                  )}
                </span>
                <span className="block text-right">
                  <span className="block text-2xl font-bold text-primary">
                    {formatPrice(currentFare.price)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t("common.oneWay")}
                  </span>
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                navigate({ pathname: TICKETS_PATH, search: location.search })
              }
              className="flex w-full items-center gap-2 rounded-lg px-1 py-1.5 text-sm font-medium text-primary hover:underline underline-offset-2"
            >
              <Ticket className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 text-left">{t("fare.ticketsLink")}</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </>
        ) : (
          <>
            <FareOptionList
              from={from}
              to={to}
              onPick={() => setPicking(false)}
            />
            <div className="text-xs text-muted-foreground py-2">
              <p>
                •{" "}
                {t("fare.faresZoneBased", {
                  price: FARE_CONSTANTS.ADULT_FARE_PER_ZONE.toFixed(2),
                })}
              </p>
              <p>• {t("fare.youthSeniorsFree")}</p>
              <p>• {t("fare.discountsAvailable")}</p>
              {viaFerry && (
                <>
                  <p>• {t("fare.ferryFares", FERRY_FARE_PARAMS)}</p>
                  <p>• {t("fare.transferDiscount")}</p>
                </>
              )}
              <p>
                • {t("fare.paymentOptions")}{" "}
                <a
                  href="https://sonomamarintrain.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClass}
                >
                  sonomamarintrain.org
                </a>
                {viaFerry && (
                  <>
                    {" "}
                    {t("fare.and")}{" "}
                    <a
                      href={FERRY_CONSTANTS.FARES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={linkClass}
                    >
                      goldengate.org
                    </a>
                  </>
                )}
              </p>
            </div>
          </>
        )}
      </CardContent>
    </SectionCard>
  );
}

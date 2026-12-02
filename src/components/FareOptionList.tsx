import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import { FARE_TYPES, fareLabelKey, formatFarePrice } from "@/lib/fareConstants";
import { isFerryLeg, placeStation, type Place } from "@/lib/places";
import { getAllFareOptions } from "@/lib/scheduleUtils";
import { cn } from "@/lib/utils";
import type { FareType } from "@/types/smartSchedule";

export function FareOptionList({
  from,
  to,
  onPick,
  surface = "muted",
}: {
  from: Place | "" | null;
  to: Place | "" | null;
  onPick: (fareType: FareType) => void;
  surface?: "muted" | "card";
}) {
  const { t } = useTranslation();
  const { preferences, updateSelectedFareType } = useUserPreferences();

  const priced = from && to && placeStation(from) !== placeStation(to);
  const viaFerry = priced ? isFerryLeg(from, to) : false;
  const options: { fareType: FareType; price?: number }[] = priced
    ? getAllFareOptions(placeStation(from), placeStation(to), viaFerry)
    : (Object.keys(FARE_TYPES) as FareType[]).map((fareType) => ({ fareType }));

  return (
    <div role="radiogroup" aria-label={t("fare.selectYourFare")} className="grid gap-2">
      {options.map(({ fareType, price }) => {
        const selected = fareType === preferences.selectedFareType;
        return (
          <button
            key={fareType}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => {
              updateSelectedFareType(fareType);
              onPick(fareType);
            }}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors",
              selected
                ? "bg-primary/10 hover:bg-primary/15"
                : surface === "card"
                  ? "bg-card hover:bg-muted"
                  : "bg-muted hover:bg-muted/70",
            )}
          >
            <span className="flex-1 text-sm font-medium text-foreground">
              {t(fareLabelKey(fareType, viaFerry))}
            </span>
            {price != null && (
              <span className="font-semibold text-foreground">
                {formatFarePrice(price, t("common.free"))}
              </span>
            )}
            <Check
              className={cn("h-4 w-4 shrink-0 text-primary", !selected && "invisible")}
              aria-hidden="true"
            />
          </button>
        );
      })}
    </div>
  );
}

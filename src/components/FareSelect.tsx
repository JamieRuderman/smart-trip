import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { useStationSelection } from "@/contexts/stationSelection";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import { fareLabelKey } from "@/lib/fareConstants";
import { cn } from "@/lib/utils";
import { FareOptionList } from "./FareOptionList";

export function FareSelect({ surface = "tint" }: { surface?: "tint" | "card" }) {
  const { t } = useTranslation();
  const { preferences } = useUserPreferences();
  const { fromPlace, toPlace } = useStationSelection();
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-3 text-left transition-colors",
          surface === "tint"
            ? "rounded-xl bg-primary/10 px-4 py-3 hover:bg-primary/15"
            : "rounded-2xl bg-card px-5 py-4 hover:bg-muted",
        )}
      >
        <span className="flex-1 min-w-0">
          <span className="block text-sm text-muted-foreground">{t("fare.yourFare")}</span>
          <span className="block font-semibold text-foreground">
            {t(fareLabelKey(preferences.selectedFareType))}
          </span>
        </span>
        <span className="flex items-center gap-1 text-sm font-medium text-primary">
          {t("fare.change")}
          <ChevronDown
            className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </span>
      </button>
      {open && (
        <FareOptionList
          from={fromPlace}
          to={toPlace}
          onPick={() => setOpen(false)}
          surface={surface === "card" ? "card" : "muted"}
        />
      )}
    </div>
  );
}

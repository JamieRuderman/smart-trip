import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Ticket } from "lucide-react";
import { ButtonCard } from "@/components/ui/section-card";
import { useRouteFare } from "@/hooks/useRouteFare";
import { formatFarePrice } from "@/lib/fareConstants";
import { TICKETS_PATH } from "@/lib/infoPages";
import type { Place } from "@/lib/places";

export function FareSection({ from, to }: { from: Place; to: Place }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const price = useRouteFare(from, to);
  if (price == null) return null;

  return (
    <ButtonCard onClick={() => navigate({ pathname: TICKETS_PATH, search: location.search })}>
      <Ticket className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-base font-medium text-foreground">
          {price === 0
            ? t("common.free")
            : t("fare.ticketsRow", { price: formatFarePrice(price, t("common.free")) })}
        </span>
        <span className="block text-sm text-muted-foreground">{t("fare.ticketsRowDetail")}</span>
      </span>
    </ButtonCard>
  );
}

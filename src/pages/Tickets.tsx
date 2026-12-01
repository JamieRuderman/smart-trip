import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CreditCard, Smartphone } from "lucide-react";
import { useStationSelection } from "@/contexts/stationSelection";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import { formatFarePrice } from "@/lib/fareConstants";
import { isFerryLeg, placeStation } from "@/lib/places";
import { calculateFare } from "@/lib/scheduleUtils";
import { SectionCard } from "@/components/ui/section-card";
import { FareSelect } from "@/components/FareSelect";
import { InfoPageFrame } from "@/components/info/InfoPageFrame";
import { ExternalLink } from "@/components/info/infoParts";
import type { FareType } from "@/types/smartSchedule";

const ETICKETS_APP_STORE_URL = "https://apps.apple.com/us/app/smart-etickets/id1259298886";
const ETICKETS_PLAY_URL = "https://play.google.com/store/apps/details?id=com.justride.smart";

type Answer = "tap" | "free" | "discount" | "start";

const ANSWERS: Record<FareType, Answer> = {
  adult: "tap",
  youth: "free",
  senior: "free",
  disabled: "discount",
  "clipper-start": "start",
};

function RouteFare() {
  const { t } = useTranslation();
  const { fromPlace, toPlace } = useStationSelection();
  const { preferences } = useUserPreferences();
  if (!fromPlace || !toPlace || placeStation(fromPlace) === placeStation(toPlace)) return null;

  const fare = calculateFare(
    placeStation(fromPlace),
    placeStation(toPlace),
    preferences.selectedFareType,
    isFerryLeg(fromPlace, toPlace),
  );
  return (
    <p className="mt-4 flex items-baseline justify-between gap-3 border-t border-white/25 pt-4">
      <span className="text-sm text-white/85">
        {fromPlace} → {toPlace}
      </span>
      <span className="text-2xl font-bold">
        {formatFarePrice(fare.price, t("common.free"))}
      </span>
    </p>
  );
}

function TapSteps() {
  const { t } = useTranslation();
  const steps = [
    { lead: t("tickets.steps.onLead"), body: t("tickets.steps.onBody") },
    { lead: t("tickets.steps.offLead"), body: t("tickets.steps.offBody") },
  ];
  return (
    <SectionCard className="p-5">
      <h2 className="text-lg font-semibold text-foreground">{t("tickets.steps.title")}</h2>
      <ol className="mt-4 space-y-4">
        {steps.map(({ lead, body }, index) => (
          <li key={lead} className="flex gap-3">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
              aria-hidden="true"
            >
              {index + 1}
            </span>
            <span>
              <span className="block font-medium text-foreground">{lead}</span>
              <span className="block text-sm leading-relaxed text-muted-foreground">{body}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-5 flex gap-2.5 rounded-lg bg-smart-gold/15 p-3 text-sm leading-relaxed text-foreground">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-smart-gold-foreground"
          aria-hidden="true"
        />
        {t("tickets.steps.warning")}
      </p>
    </SectionCard>
  );
}

function OtherWays() {
  const { t } = useTranslation();
  const platform = Capacitor.getPlatform();
  return (
    <SectionCard className="p-5">
      <h2 className="text-lg font-semibold text-foreground">{t("tickets.other.title")}</h2>
      <div className="mt-4 space-y-5">
        <div>
          <p className="flex items-center gap-2 font-medium text-foreground">
            <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("tickets.other.clipperLead")}
          </p>
          <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
            {t("tickets.other.clipperBody")}
          </p>
          <div className="mt-2">
            <ExternalLink href="https://www.clippercard.com/">{t("tickets.clipperLink")}</ExternalLink>
          </div>
        </div>
        <div>
          <p className="flex items-center gap-2 font-medium text-foreground">
            <Smartphone className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("tickets.other.eticketsLead")}
          </p>
          <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
            {t("tickets.other.eticketsBody")}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {platform !== "android" && (
              <ExternalLink href={ETICKETS_APP_STORE_URL}>App Store</ExternalLink>
            )}
            {platform !== "ios" && (
              <ExternalLink href={ETICKETS_PLAY_URL}>Google Play</ExternalLink>
            )}
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

export default function TicketsPage() {
  const { t } = useTranslation();
  const { preferences } = useUserPreferences();
  const { fromPlace, toPlace } = useStationSelection();
  const answer = ANSWERS[preferences.selectedFareType];
  const viaFerry = !!fromPlace && !!toPlace && isFerryLeg(fromPlace, toPlace);
  const freeTrainPaidFerry = answer === "free" && viaFerry;

  return (
    <InfoPageFrame title={t("tickets.title")} subtitle={t("tickets.subtitle")}>
      <FareSelect surface="card" />

      <section className="rounded-2xl bg-smart-green p-5 text-white">
        <h2 className="text-2xl font-bold leading-tight">{t(`tickets.answer.${answer}.title`)}</h2>
        <p className="mt-2 leading-relaxed text-white/90">{t(`tickets.answer.${answer}.body`)}</p>
        {answer === "start" && (
          <a
            href="https://www.clipperstartcard.com/s/"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block font-semibold underline underline-offset-2"
          >
            {t("tickets.answer.start.link")}
          </a>
        )}
        {freeTrainPaidFerry && (
          <p className="mt-2 leading-relaxed text-white/90">{t("tickets.answer.free.ferry")}</p>
        )}
        {(answer !== "free" || freeTrainPaidFerry) && <RouteFare />}
      </section>

      {answer !== "free" && <TapSteps />}
      {answer === "tap" && <OtherWays />}

      <div className="space-y-2 px-1 text-sm text-muted-foreground">
        {answer !== "free" && <p>{t("tickets.noCash")}</p>}
        <ExternalLink href="https://www.sonomamarintrain.org/fares">
          {t("tickets.moreInfo")}
        </ExternalLink>
      </div>
    </InfoPageFrame>
  );
}

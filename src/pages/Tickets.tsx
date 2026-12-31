import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CalendarDays, CreditCard, Ship, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useStationSelection } from "@/contexts/stationSelection";
import { useRouteFare } from "@/hooks/useRouteFare";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import {
  CLIPPER_ADULT_DAILY_MAX,
  formatFarePrice,
  TRANSFER_DISCOUNT_MAX,
  WEEKEND_DAY_PASS_PRICES,
} from "@/lib/fareConstants";
import { isFerryLeg, placeStation } from "@/lib/places";
import { calculateFare } from "@/lib/scheduleUtils";
import { SectionCard, TintedCard } from "@/components/ui/section-card";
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
  const price = useRouteFare(fromPlace, toPlace);
  if (price == null) return null;

  return (
    <p className="mt-4 flex items-baseline justify-between gap-3 border-t border-border pt-4">
      <span className="text-sm text-muted-foreground">
        {fromPlace} → {toPlace}
      </span>
      <span className="text-2xl font-bold text-foreground">
        {formatFarePrice(price, t("common.free"))}
      </span>
    </p>
  );
}

function TapSteps({ viaFerry }: { viaFerry: boolean }) {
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
      {viaFerry && (
        <div className="mt-4 flex gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center" aria-hidden="true">
            <Ship className="h-5 w-5 text-primary" />
          </span>
          <p>
            <span className="block font-medium text-foreground">{t("tickets.steps.ferryLead")}</span>
            <span className="block text-sm leading-relaxed text-muted-foreground">
              {t("tickets.steps.ferryBody", { discount: TRANSFER_DISCOUNT_MAX.toFixed(2) })}
            </span>
          </p>
        </div>
      )}
      <p className="mt-5 flex gap-2.5 rounded-lg bg-smart-gold/10 p-3 text-sm leading-relaxed text-smart-gold-foreground">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {t("tickets.steps.warning")}
      </p>
    </SectionCard>
  );
}

function PaymentOption({ icon: Icon, lead, children }: { icon: LucideIcon; lead: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="flex items-center gap-2 font-medium text-foreground">
        <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {lead}
      </h3>
      <div className="mt-0.5 space-y-1 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </div>
  );
}

function DayPassAdvice({ passPrice }: { passPrice: number }) {
  const { t } = useTranslation();
  const { preferences } = useUserPreferences();
  const { fromPlace, toPlace } = useStationSelection();
  if (!fromPlace || !toPlace) return <p>{t("tickets.app.passAnyTrip")}</p>;
  if (isFerryLeg(fromPlace, toPlace)) return <p>{t("tickets.app.passFerry")}</p>;

  const { zones, trainPrice } = calculateFare(
    placeStation(fromPlace),
    placeStation(toPlace),
    preferences.selectedFareType,
  );
  if (zones === 0) return <p>{t("tickets.app.passAnyTrip")}</p>;

  const roundTrip = trainPrice * 2;
  const saving = roundTrip - passPrice;
  return (
    <p>
      {t(saving > 0 ? "tickets.app.passSaves" : "tickets.app.passCostsMore", {
        from: fromPlace,
        to: toPlace,
        roundTrip: roundTrip.toFixed(2),
        saving: saving.toFixed(2),
      })}
    </p>
  );
}

function WhenYouNeedTheApp({ passPrice }: { passPrice: number }) {
  const { t } = useTranslation();
  const platform = Capacitor.getPlatform();
  return (
    <SectionCard className="p-5">
      <h2 className="text-lg font-semibold text-foreground">{t("tickets.app.title")}</h2>
      <div className="mt-4 space-y-5">
        <PaymentOption icon={CalendarDays} lead={t("tickets.app.passLead", { price: passPrice })}>
          <p>{t("tickets.app.passBody")}</p>
          <DayPassAdvice passPrice={passPrice} />
        </PaymentOption>
        <PaymentOption icon={Users} lead={t("tickets.app.groupLead")}>
          <p>{t("tickets.app.groupBody")}</p>
        </PaymentOption>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
        {platform !== "android" && <ExternalLink href={ETICKETS_APP_STORE_URL}>App Store</ExternalLink>}
        {platform !== "ios" && <ExternalLink href={ETICKETS_PLAY_URL}>Google Play</ExternalLink>}
      </div>
    </SectionCard>
  );
}

function ClipperCard() {
  const { t } = useTranslation();
  return (
    <SectionCard className="p-5">
      <h2 className="flex items-center gap-2.5 text-lg font-semibold text-foreground">
        <CreditCard className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        {t("tickets.clipper.title")}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {t("tickets.clipper.body", { max: CLIPPER_ADULT_DAILY_MAX })}
      </p>
      <div className="mt-2">
        <ExternalLink href="https://www.clippercard.com/">{t("tickets.clipper.link")}</ExternalLink>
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
  const passPrice = WEEKEND_DAY_PASS_PRICES[preferences.selectedFareType];
  const freeTrainPaidFerry = answer === "free" && viaFerry;

  return (
    <InfoPageFrame title={t("tickets.title")} subtitle={t("tickets.subtitle")}>
      <FareSelect surface="card" />

      <TintedCard className="p-5">
        <h2 className="text-2xl font-bold leading-tight text-foreground">{t(`tickets.answer.${answer}.title`)}</h2>
        <p className="mt-2 leading-relaxed text-muted-foreground">{t(`tickets.answer.${answer}.body`)}</p>
        {answer === "start" && (
          <a
            href="https://www.clipperstartcard.com/s/"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block font-semibold text-primary underline underline-offset-2"
          >
            {t("tickets.answer.start.link")}
          </a>
        )}
        {freeTrainPaidFerry && (
          <p className="mt-2 leading-relaxed text-muted-foreground">{t("tickets.answer.free.ferry")}</p>
        )}
        {(answer !== "free" || freeTrainPaidFerry) && <RouteFare />}
      </TintedCard>

      {answer !== "free" && <TapSteps viaFerry={viaFerry} />}
      {answer === "tap" && <ClipperCard />}
      {passPrice != null && <WhenYouNeedTheApp passPrice={passPrice} />}

      {answer !== "free" && (
        <p className="px-1 text-sm text-muted-foreground">{t("tickets.noCash")}</p>
      )}
    </InfoPageFrame>
  );
}

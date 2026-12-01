import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import { Banknote, CreditCard, Percent, Smartphone, Ticket } from "lucide-react";
import { ExternalLink, MenuSection, TipList } from "./menuParts";

const ETICKETS_APP_STORE_URL = "https://apps.apple.com/us/app/smart-etickets/id1259298886";
const ETICKETS_PLAY_URL = "https://play.google.com/store/apps/details?id=com.justride.smart";

export function HowToPay() {
  const { t } = useTranslation();
  const platform = Capacitor.getPlatform();

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-primary/10 p-4 space-y-2">
        <h3 className="flex items-center gap-2 font-semibold text-foreground">
          <Smartphone className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
          {t("menu.pay.tapTitle")}
        </h3>
        <p className="text-sm text-foreground/80">{t("menu.pay.tapBody")}</p>
        <p className="text-sm font-semibold text-foreground">{t("menu.pay.tapOffTitle")}</p>
        <p className="text-sm text-foreground/80">{t("menu.pay.tapOffBody")}</p>
      </div>

      <MenuSection icon={Percent} title={t("menu.pay.discountsTitle")}>
        <TipList items={[t("menu.pay.discountsFree"), t("menu.pay.discountsHalf")]} />
        <ExternalLink href="https://www.clipperstartcard.com/s/">
          {t("menu.pay.clipperStartLink")}
        </ExternalLink>
      </MenuSection>

      <MenuSection icon={CreditCard} title={t("menu.pay.clipperTitle")}>
        <p>{t("menu.pay.clipperBody")}</p>
        <ExternalLink href="https://www.clippercard.com/">{t("menu.pay.clipperLink")}</ExternalLink>
      </MenuSection>

      <MenuSection icon={Ticket} title={t("menu.pay.eticketsTitle")}>
        <p>{t("menu.pay.eticketsBody")}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {platform !== "android" && (
            <ExternalLink href={ETICKETS_APP_STORE_URL}>{t("menu.pay.appStore")}</ExternalLink>
          )}
          {platform !== "ios" && (
            <ExternalLink href={ETICKETS_PLAY_URL}>{t("menu.pay.googlePlay")}</ExternalLink>
          )}
        </div>
      </MenuSection>

      <MenuSection icon={Banknote} title={t("menu.pay.noCashTitle")}>
        <p>{t("menu.pay.noCashBody")}</p>
        <ExternalLink href="https://www.sonomamarintrain.org/fares">
          {t("menu.pay.moreInfo")}
        </ExternalLink>
      </MenuSection>
    </div>
  );
}

import { useTranslation } from "react-i18next";
import { Bike, PawPrint, TrainFront } from "lucide-react";
import { ExternalLink, MenuSection, TipList } from "./menuParts";

export function RidingTips() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <MenuSection icon={Bike} title={t("menu.tips.bikesTitle")}>
        <TipList
          items={[
            t("menu.tips.bikesSpace"),
            t("menu.tips.bikesBoarding"),
            t("menu.tips.bikesSeat"),
            t("menu.tips.bikesEbikes"),
            t("menu.tips.bikesPlatform"),
            t("menu.tips.bikesParking"),
          ]}
        />
        <ExternalLink href="https://www.sonomamarintrain.org/bikepolicy">
          {t("menu.tips.bikePolicyLink")}
        </ExternalLink>
      </MenuSection>

      <MenuSection icon={PawPrint} title={t("menu.tips.petsTitle")}>
        <TipList items={[t("menu.tips.petsCarrier"), t("menu.tips.petsService")]} />
      </MenuSection>

      <MenuSection icon={TrainFront} title={t("menu.tips.onBoardTitle")}>
        <TipList
          items={[
            t("menu.tips.onBoardRestroom"),
            t("menu.tips.onBoardWifi"),
            t("menu.tips.onBoardFood"),
            t("menu.tips.onBoardManners"),
          ]}
        />
        <ExternalLink href="https://www.sonomamarintrain.org/riders-guide">
          {t("menu.tips.ridersGuideLink")}
        </ExternalLink>
      </MenuSection>
    </div>
  );
}

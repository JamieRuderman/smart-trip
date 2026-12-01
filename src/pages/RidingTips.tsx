import { useTranslation } from "react-i18next";
import { Bike, PawPrint, TrainFront } from "lucide-react";
import { InfoPageFrame } from "@/components/info/InfoPageFrame";
import { ExternalLink, TipCard, type Tip } from "@/components/info/infoParts";

export default function RidingTipsPage() {
  const { t } = useTranslation();
  const tips = (section: string, keys: string[]): Tip[] =>
    keys.map((key) => ({
      lead: t(`tips.${section}.${key}.lead`),
      body: t(`tips.${section}.${key}.body`, { defaultValue: "" }) || undefined,
    }));

  return (
    <InfoPageFrame title={t("tips.title")} subtitle={t("tips.subtitle")}>
      <TipCard
        icon={Bike}
        title={t("tips.bikes.title")}
        tips={tips("bikes", ["space", "boarding", "seat", "ebikes", "platform", "parking"])}
        footer={
          <ExternalLink href="https://www.sonomamarintrain.org/bikepolicy">
            {t("tips.bikes.link")}
          </ExternalLink>
        }
      />
      <TipCard icon={PawPrint} title={t("tips.pets.title")} tips={tips("pets", ["carrier", "service"])} />
      <TipCard
        icon={TrainFront}
        title={t("tips.onBoard.title")}
        tips={tips("onBoard", ["restroom", "wifi", "food", "manners"])}
        footer={
          <ExternalLink href="https://www.sonomamarintrain.org/riders-guide">
            {t("tips.onBoard.link")}
          </ExternalLink>
        }
      />
    </InfoPageFrame>
  );
}

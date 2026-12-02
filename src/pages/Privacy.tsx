import { useTranslation } from "react-i18next";
import { SectionCard } from "@/components/ui/section-card";
import { InfoPageFrame } from "@/components/info/InfoPageFrame";
import { SUPPORT_EMAIL } from "@/lib/infoPages";

const SUMMARY = ["account", "sell", "location", "onDevice", "analytics", "storage"] as const;
const SECTIONS = [
  "collect",
  "location",
  "storage",
  "analytics",
  "use",
  "sharing",
  "thirdParty",
  "children",
  "changes",
] as const;

export default function PrivacyPage() {
  const { t } = useTranslation();

  return (
    <InfoPageFrame title={t("privacy.title")} subtitle={t("privacy.effective")}>
      <SectionCard className="p-5">
        <h2 className="text-lg font-semibold text-foreground">{t("privacy.summaryTitle")}</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground marker:text-primary/60">
          {SUMMARY.map((key) => (
            <li key={key}>{t(`privacy.summary.${key}`)}</li>
          ))}
        </ul>
      </SectionCard>

      <SectionCard className="space-y-5 p-5">
        {SECTIONS.map((key) => (
          <section key={key}>
            <h2 className="font-semibold text-foreground">{t(`privacy.sections.${key}.title`)}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {t(`privacy.sections.${key}.body`)}
            </p>
          </section>
        ))}
        <section>
          <h2 className="font-semibold text-foreground">{t("privacy.contactTitle")}</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {t("privacy.contactBody")}{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>
          </p>
        </section>
      </SectionCard>
    </InfoPageFrame>
  );
}

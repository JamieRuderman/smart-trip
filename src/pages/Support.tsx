import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import { Bug, Github, Mail, MessageSquare, type LucideIcon } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { InfoPageFrame } from "@/components/info/InfoPageFrame";
import { LinkList, LinkRow, TipCard } from "@/components/info/infoParts";
import { FEEDBACK_ISSUES_URL, SUPPORT_EMAIL } from "@/lib/infoPages";
import { openFeedbackEmail } from "@/lib/feedback";

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />;
}

const QUESTIONS = ["official", "delay", "alerts", "feature"] as const;

export default function SupportPage() {
  const { t, i18n } = useTranslation();

  return (
    <InfoPageFrame title={t("support.title")} subtitle={t("support.subtitle")}>
      <LinkList>
        {Capacitor.isNativePlatform() ? (
          <LinkRow
            leading={<RowIcon icon={MessageSquare} />}
            label={t("bottomInfo.feedbackLink")}
            onClick={() => void openFeedbackEmail(i18n.language)}
          />
        ) : (
          <LinkRow
            leading={<RowIcon icon={Mail} />}
            label={t("support.email", { email: SUPPORT_EMAIL })}
            href={`mailto:${SUPPORT_EMAIL}`}
          />
        )}
        <LinkRow
          leading={<RowIcon icon={Github} />}
          label={t("support.suggestGithub")}
          href={FEEDBACK_ISSUES_URL}
        />
      </LinkList>

      <TipCard
        icon={Bug}
        title={t("support.report.title")}
        tips={[
          { lead: t("support.report.device") },
          { lead: t("support.report.version") },
          { lead: t("support.report.route") },
          { lead: t("support.report.time") },
          { lead: t("support.report.screenshot") },
        ]}
      />

      <SectionCard className="p-5">
        <h2 className="text-lg font-semibold text-foreground">{t("support.questions.title")}</h2>
        <dl className="mt-4 space-y-4">
          {QUESTIONS.map((key) => (
            <div key={key}>
              <dt className="font-medium text-foreground">{t(`support.questions.${key}.q`)}</dt>
              <dd className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                {t(`support.questions.${key}.a`)}
              </dd>
            </div>
          ))}
        </dl>
      </SectionCard>
    </InfoPageFrame>
  );
}

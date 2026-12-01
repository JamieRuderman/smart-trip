import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import { Github, LifeBuoy, MessageSquare, Shield, type LucideIcon } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { ScheduleFreshnessLabel } from "@/components/ScheduleFreshnessLabel";
import { InfoPageFrame } from "@/components/info/InfoPageFrame";
import { LinkList, LinkRow } from "@/components/info/infoParts";
import { COMMUNITY_REPO_URL } from "@/seo/constants";
import { useAppVersionLabel } from "@/hooks/useAppVersionLabel";
import { openFeedbackEmail } from "@/lib/feedback";

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />;
}

export default function AboutPage() {
  const { t, i18n } = useTranslation();
  const appVersion = useAppVersionLabel();

  const links: { href: string; icon: LucideIcon; label: string }[] = [
    { href: "/support.html", icon: LifeBuoy, label: t("bottomInfo.supportLink") },
    { href: "/privacy.html", icon: Shield, label: t("bottomInfo.privacyHostedLink") },
    { href: COMMUNITY_REPO_URL, icon: Github, label: t("about.sourceLink") },
  ];

  return (
    <InfoPageFrame title={t("about.title")} subtitle={t("about.subtitle")}>
      <SectionCard className="space-y-2 p-5 text-sm leading-relaxed text-muted-foreground">
        <p className="text-base text-foreground">{t("bottomInfo.communityProject")}</p>
        <p>
          {t("bottomInfo.dataProvidedBy")}{" "}
          <a
            href="https://511.org"
            target="_blank"
            rel="noopener noreferrer"
            className="text-foreground underline-offset-2 hover:underline"
          >
            511.org
          </a>
          .
        </p>
        <ScheduleFreshnessLabel />
        {appVersion && <p>{t("bottomInfo.appVersion", { version: appVersion })}</p>}
      </SectionCard>

      <LinkList>
        {Capacitor.isNativePlatform() && (
          <LinkRow
            leading={<RowIcon icon={MessageSquare} />}
            label={t("bottomInfo.feedbackLink")}
            onClick={() => void openFeedbackEmail(i18n.language)}
          />
        )}
        {links.map(({ href, icon, label }) => (
          <LinkRow key={href} href={href} leading={<RowIcon icon={icon} />} label={label} />
        ))}
      </LinkList>
    </InfoPageFrame>
  );
}

import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import { Github, LifeBuoy, MessageSquare, Shield, type LucideIcon } from "lucide-react";
import { ScheduleFreshnessLabel } from "@/components/ScheduleFreshnessLabel";
import { COMMUNITY_REPO_URL } from "@/seo/constants";
import { useAppVersionLabel } from "@/hooks/useAppVersionLabel";
import { openFeedbackEmail } from "@/lib/feedback";
import { MenuList, MenuRow } from "./menuParts";

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />;
}

export function AboutMenu() {
  const { t, i18n } = useTranslation();
  const appVersion = useAppVersionLabel();

  const links: { href: string; icon: LucideIcon; label: string }[] = [
    { href: "/support.html", icon: LifeBuoy, label: t("bottomInfo.supportLink") },
    { href: "/privacy.html", icon: Shield, label: t("bottomInfo.privacyHostedLink") },
    { href: COMMUNITY_REPO_URL, icon: Github, label: t("menu.about.sourceLink") },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>{t("bottomInfo.communityProject")}</p>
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
      </div>

      <MenuList>
        {Capacitor.isNativePlatform() && (
          <MenuRow
            leading={<RowIcon icon={MessageSquare} />}
            label={t("bottomInfo.feedbackLink")}
            onClick={() => void openFeedbackEmail(i18n.language)}
          />
        )}
        {links.map(({ href, icon, label }) => (
          <MenuRow key={href} href={href} leading={<RowIcon icon={icon} />} label={label} />
        ))}
      </MenuList>

      {appVersion && (
        <p className="text-xs text-muted-foreground">
          {t("bottomInfo.appVersion", { version: appVersion })}
        </p>
      )}
    </div>
  );
}

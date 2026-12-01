import type { ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { useTranslation } from "react-i18next";
import { ChevronRight, Github, LifeBuoy, MessageSquare, Shield, type LucideIcon } from "lucide-react";
import { ScheduleFreshnessLabel } from "@/components/ScheduleFreshnessLabel";
import { COMMUNITY_REPO_URL } from "@/seo/constants";
import { useAppVersionLabel } from "@/hooks/useAppVersionLabel";
import { openFeedbackEmail } from "@/lib/feedback";

const rowClass =
  "flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-muted transition-colors";

function RowContent({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <>
      <Icon className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0">{children}</span>
      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
    </>
  );
}

export function AboutMenu() {
  const { t, i18n } = useTranslation();
  const appVersion = useAppVersionLabel();
  const isNative = Capacitor.isNativePlatform();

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

      <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
        {isNative && (
          <li>
            <button
              type="button"
              onClick={() => void openFeedbackEmail(i18n.language)}
              className={rowClass}
            >
              <RowContent icon={MessageSquare}>{t("bottomInfo.feedbackLink")}</RowContent>
            </button>
          </li>
        )}
        {links.map(({ href, icon, label }) => (
          <li key={href}>
            <a href={href} target="_blank" rel="noopener noreferrer" className={rowClass}>
              <RowContent icon={icon}>{label}</RowContent>
            </a>
          </li>
        ))}
      </ul>

      {appVersion && (
        <p className="text-xs text-muted-foreground">
          {t("bottomInfo.appVersion", { version: appVersion })}
        </p>
      )}
    </div>
  );
}

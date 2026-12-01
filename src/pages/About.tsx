import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Code, Github, LifeBuoy, Shield, type LucideIcon } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { ScheduleFreshnessLabel } from "@/components/ScheduleFreshnessLabel";
import { InfoPageFrame } from "@/components/info/InfoPageFrame";
import { LinkList, LinkRow } from "@/components/info/infoParts";
import { COMMUNITY_REPO_URL } from "@/seo/constants";
import { useAppVersionLabel } from "@/hooks/useAppVersionLabel";
import { FEEDBACK_ISSUES_URL, PRIVACY_PATH, SUPPORT_PATH } from "@/lib/infoPages";

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />;
}

export default function AboutPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const appVersion = useAppVersionLabel();
  const openPage = (pathname: string) => navigate({ pathname, search: location.search });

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
        <LinkRow
          leading={<RowIcon icon={Github} />}
          label={t("support.suggest")}
          href={FEEDBACK_ISSUES_URL}
        />
        <LinkRow
          leading={<RowIcon icon={LifeBuoy} />}
          label={t("support.title")}
          onClick={() => openPage(SUPPORT_PATH)}
        />
        <LinkRow
          leading={<RowIcon icon={Shield} />}
          label={t("privacy.title")}
          onClick={() => openPage(PRIVACY_PATH)}
        />
        <LinkRow
          leading={<RowIcon icon={Code} />}
          label={t("about.sourceLink")}
          href={COMMUNITY_REPO_URL}
        />
      </LinkList>
    </InfoPageFrame>
  );
}

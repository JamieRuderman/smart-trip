import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFerryAlerts } from "@/hooks/useFerryAlerts";
import { serviceDateWeekdayLabel } from "@/lib/timeUtils";
import { WarningCallout } from "./WarningCallout";

/** Warns that Golden Gate Ferry has posted alerts for the day whose ferry times
 *  are on screen, since those times are the regular timetable. */
export function FerryAlertNotice({ serviceDate }: { serviceDate: string }) {
  const { t, i18n } = useTranslation();
  const alerts = useFerryAlerts(serviceDate);
  if (alerts.length === 0) return null;

  return (
    <WarningCallout
      role="status"
      title={t("ferryAlert.title", {
        day: serviceDateWeekdayLabel(serviceDate, i18n.language),
      })}
    >
      <p>{t("ferryAlert.body")}</p>
      <ul className="mt-1.5 space-y-1.5 font-medium text-foreground">
        {alerts.map((alert) => (
          <li key={`${alert.title} ${alert.url}`} className="break-words">
            {alert.url ? (
              <a
                href={alert.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-primary"
              >
                {alert.title}
                <ExternalLink className="ml-1 inline h-3 w-3" aria-hidden="true" />
              </a>
            ) : (
              alert.title
            )}
          </li>
        ))}
      </ul>
    </WarningCallout>
  );
}

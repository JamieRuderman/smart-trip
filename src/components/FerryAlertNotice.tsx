import { AlertTriangle, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFerryAlerts } from "@/hooks/useFerryAlerts";
import { serviceDateWeekdayLabel } from "@/lib/timeUtils";

/** Warns that Golden Gate Ferry has posted alerts for the day whose ferry times
 *  are on screen, since those times are the regular timetable. */
export function FerryAlertNotice({ serviceDate }: { serviceDate: string }) {
  const { t, i18n } = useTranslation();
  const alerts = useFerryAlerts(serviceDate);
  if (alerts.length === 0) return null;

  return (
    <div
      role="status"
      className="mb-3 p-3 rounded-lg bg-smart-gold/10 border border-smart-gold/40 flex items-start gap-2"
    >
      <AlertTriangle className="h-4 w-4 text-smart-gold mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-smart-gold">
          {t("ferryAlert.title", {
            day: serviceDateWeekdayLabel(serviceDate, i18n.language),
          })}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">{t("ferryAlert.body")}</p>
        <ul className="mt-1.5 space-y-1.5 text-xs font-medium text-foreground">
          {alerts.map((alert) => (
            <li key={alert.id} className="break-words">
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
      </div>
    </div>
  );
}

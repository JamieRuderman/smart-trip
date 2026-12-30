import { Trans, useTranslation } from "react-i18next";
import { WarningCallout } from "./WarningCallout";

/** Shown above a tight train ↔ ferry transfer, suggesting the earlier or later
 *  train (`trainOption`). */
export function QuickConnectionWarning({ trainOption }: { trainOption: string }) {
  const { t } = useTranslation();
  return (
    <WarningCallout title={t("quickConnection.quickTransferWarning")}>
      <Trans
        i18nKey="quickConnection.message"
        values={{ trainOption }}
        components={{
          strong: <strong className="text-foreground" />,
        }}
      />
    </WarningCallout>
  );
}

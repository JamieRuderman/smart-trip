import { WifiOff } from "lucide-react";
import { useTranslation } from "react-i18next";

import { SectionCard } from "@/components/ui/section-card";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { cn } from "@/lib/utils";

/**
 * Persistent banner shown when the device reports `navigator.onLine === false`.
 * Sits at the top of the main content (above service alerts) so it can't be
 * scrolled past — once the network returns the banner disappears on its own.
 */
export function OfflineBanner({
  onMap = false,
  className,
}: {
  /** Narrower, shadowed card for the map pages, below the header. */
  onMap?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <SectionCard
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-start gap-2.5 bg-muted px-5 py-4 md:px-6 text-sm",
        onMap && "w-[calc(100%-1.5rem)] max-w-md shadow-md",
        className,
      )}
    >
      <WifiOff
        className="h-5 w-5 shrink-0 mt-0.5 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-foreground">
          {t("freshness.offlineBannerTitle")}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t("freshness.offlineBannerMessage")}
        </p>
      </div>
    </SectionCard>
  );
}

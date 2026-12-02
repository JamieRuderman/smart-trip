import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { GitCommitVertical } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ButtonCard } from "@/components/ui/section-card";
import { useVehiclePositions } from "@/hooks/useVehiclePositions";
import { useTripUpdates } from "@/hooks/useTripUpdates";
import { warmMapDiagram } from "@/pages/lazyPages";
import { MAP_DIAGRAM_PATH } from "@/lib/mapPages";

export function MapDiagramPreviewCard() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { data } = useVehiclePositions();
  useTripUpdates();

  // Preload the map-diagram chunk once the home screen is idle, so tapping the
  // card navigates instantly instead of flashing the blank Suspense fallback
  // during the first chunk fetch. In a useEffect so it never runs during the
  // SEO prerender (Node) — only in the browser.
  useEffect(() => {
    const ric = (
      window as unknown as {
        requestIdleCallback?: (cb: () => void) => number;
        cancelIdleCallback?: (id: number) => void;
      }
    ).requestIdleCallback;
    if (ric) {
      const id = ric(warmMapDiagram);
      return () => {
        (window as unknown as { cancelIdleCallback?: (id: number) => void })
          .cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(warmMapDiagram, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const activeCount = data?.vehicles?.filter((v) => v.trip != null).length ?? 0;

  return (
    <ButtonCard
      onClick={() =>
        navigate({ pathname: MAP_DIAGRAM_PATH, search: location.search })
      }
      // Backstop the idle preload: warm the chunk the moment the user shows
      // intent, covering a tap that lands before requestIdleCallback fired.
      onPointerEnter={warmMapDiagram}
      onFocus={warmMapDiagram}
      className="justify-between"
    >
      <div className="flex items-center gap-2.5">
        <GitCommitVertical className="h-5 w-5 text-smart-train-green flex-shrink-0" />
        <div>
          <div className="font-semibold text-sm text-smart-train-green">
            {t("mapDiagram.previewTitle")}
          </div>
          <div className="text-xs text-smart-train-green/70">
            {t("mapDiagram.previewSubtitle")}
          </div>
        </div>
      </div>
      <span className="text-xs font-semibold bg-smart-train-green text-white rounded-full px-2.5 py-0.5 whitespace-nowrap">
        {t("mapDiagram.trainsCount", { count: activeCount })}
      </span>
    </ButtonCard>
  );
}

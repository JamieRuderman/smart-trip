import type { ReactNode } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { MapPageFrame } from "./MapPageFrame";
import { OfflineBanner } from "./OfflineBanner";

interface MapDiagramFrameProps {
  /** Live train count for the header badge. Omit/null for the loading shell so
   *  no stale "0 trains" flashes before the real data arrives. */
  trainsCount?: number | null;
  /** Background-tap handler for the scroll container (clears train selection).
   *  Absent on the shell, which has nothing to deselect. */
  onBackground?: () => void;
  /** Pinned over the map, outside its scroll area. */
  overlay?: ReactNode;
  children?: ReactNode;
}

/**
 * The static frame of the line-diagram page — the green header + the scroll
 * container. Deliberately lives in the MAIN bundle (no heavy diagram/hook
 * imports) so it can render INSTANTLY as the lazy /map-diagram route's Suspense
 * fallback: the green top bar and blank page appear the moment you navigate,
 * while the code chunk loads. {@link MapDiagram} reuses the exact same frame,
 * so it stays pixel-stable across the fallback → mounted swap — only the
 * diagram fades into the container, making the load read as intentional.
 */
export function MapDiagramFrame({
  trainsCount = null,
  onBackground,
  overlay,
  children,
}: MapDiagramFrameProps) {
  const isOnline = useOnlineStatus();

  return (
    <MapPageFrame view="line" trainsCount={trainsCount}>
      <div className="flex h-full flex-col">
        {/* In flow above the diagram, not floating over it: the diagram fits
            to the viewport, so an overlay would cover Windsor and the top stations. */}
        {!isOnline && (
          <div className="mx-auto w-[calc(100%-1.5rem)] max-w-md shrink-0 px-3 pt-3">
            <OfflineBanner className="shadow-md" />
          </div>
        )}
        {/* Background tap clears the train selection; inner station/train clicks
            stopPropagation so they don't also clear it. pb-safe reserves the iOS
            home-indicator space so the diagram's bottom (ferry label) clears it. */}
        <div className="min-h-0 flex-1 overflow-auto pb-safe" onClick={onBackground}>
          {children}
        </div>
      </div>
      {overlay}
    </MapPageFrame>
  );
}

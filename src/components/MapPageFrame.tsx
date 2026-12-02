import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { MapHeader, type MapHeaderProps } from "./MapHeader";

interface MapPageFrameProps extends MapHeaderProps {
  className?: string;
  children?: ReactNode;
}

/** Full-viewport shell for both maps: the green header over a map area that
 *  fills the rest of the visible screen. */
export function MapPageFrame({ className, children, ...header }: MapPageFrameProps) {
  return (
    // Fixed, not h-screen in flow: iOS Safari's 100vh is the toolbar-hidden
    // height (clipping the bottom), and the page keeps home's scroll offset.
    <div
      className={cn(
        "fixed inset-0 mx-auto w-full max-w-screen-xl overflow-hidden flex flex-col",
        className,
      )}
    >
      <MapHeader {...header} />
      <div className="relative flex-1 min-h-0">{children}</div>
    </div>
  );
}

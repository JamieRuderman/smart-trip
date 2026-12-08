import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import type { StopLineColors } from "@/lib/stopLineColors";
import { TOKEN } from "./SmartLineDiagram/tokens";

export const TRACK_PX = 6;
const STOP_DOT_PX = 12;
export const ENDPOINT_DOT_PX = 16;

/** The train marker's halo-to-ring ratio, so a highlighted stop glows like it. */
const HALO_RATIO =
  TOKEN.trainPulseR / (TOKEN.trainInnerR + TOKEN.trainStroke / 2);

/** The line map's station geometry (stroke-centered radius + stroke) scaled so
 *  the ring's outer edge is the dot size across. */
function dotGeometry(endpoint: boolean) {
  const size = endpoint ? ENDPOINT_DOT_PX : STOP_DOT_PX;
  const r = endpoint ? TOKEN.terminalR : TOKEN.stationR;
  const unit = size / (2 * r + TOKEN.stationStroke);
  return {
    size,
    ring: TOKEN.stationStroke * unit,
    core: 2 * r * TOKEN.terminalCoreRatio * unit,
  };
}

interface StopDotProps {
  color: string;
  /** A trip end: larger, with a filled core. */
  endpoint?: boolean;
  /** The train marker's still halo around the ring. */
  halo?: boolean;
  className?: string;
  style?: CSSProperties;
  title?: string;
}

/** A station ring as the line map draws it. */
export function StopDot({
  color,
  endpoint = false,
  halo = false,
  className,
  style,
  title,
}: StopDotProps) {
  const { size, ring, core } = dotGeometry(endpoint);
  const haloPx = size * HALO_RATIO;
  return (
    <span
      className={cn(
        "relative flex items-center justify-center rounded-full",
        className
      )}
      style={{
        width: size,
        height: size,
        border: `${ring}px solid ${color}`,
        ...style,
      }}
      title={title}
      aria-hidden="true"
    >
      {halo && (
        <span
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            width: haloPx,
            height: haloPx,
            border: `${(haloPx - size) / 2}px solid ${color}`,
            opacity: TOKEN.trainPulseOpacity,
          }}
        />
      )}
      {endpoint && (
        <span
          className="rounded-full"
          style={{ width: core, height: core, backgroundColor: color }}
        />
      )}
    </span>
  );
}

interface StopLineSliceProps
  extends Omit<StopDotProps, "color" | "style" | "title"> {
  colors: StopLineColors;
  isFirst: boolean;
  isLast: boolean;
}

/**
 * One station's piece of a vertical stop line, filling its list row's height:
 * the track runs halfway to each neighbor (as on the line map) and stops at the
 * ring, so the ring's center shows whatever background the row has.
 */
export function StopLineSlice({
  colors,
  isFirst,
  isLast,
  endpoint = false,
  halo = false,
  className,
}: StopLineSliceProps) {
  const { size, ring } = dotGeometry(endpoint);
  const reach = `calc(50% + ${size / 2 - ring / 2}px)`;
  const track = "absolute left-1/2 -translate-x-1/2";
  return (
    <span className={cn("absolute inset-y-0", className)} aria-hidden="true">
      {!isFirst && (
        <span
          className={track}
          style={{ top: 0, bottom: reach, width: TRACK_PX, background: colors.above }}
        />
      )}
      {!isLast && (
        <span
          className={track}
          style={{ top: reach, bottom: 0, width: TRACK_PX, background: colors.below }}
        />
      )}
      <StopDot
        color={colors.dot}
        endpoint={endpoint}
        halo={halo}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
      />
    </span>
  );
}

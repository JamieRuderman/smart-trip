import { useLayoutEffect, useRef, useState } from "react";
import type { Station } from "@/types/smartSchedule";
import { FONT_FAMILY, TOKEN, labelFont } from "./tokens";

/** CSS px kept clear between a label's end and the diagram's right edge. */
const EDGE_PX = 4;

interface StationLabelProps {
  station: Station;
  /** Dot center, in viewBox units (pre-zoom). */
  x: number;
  y: number;
  isTerminal: boolean;
  /** screenScale = svgWidth / viewBoxWidth. */
  screenScale: number;
  /** Pan-zoom transform applied to the matching dot. The label sits in the
   *  outer (non-zoomed) group, so we apply the affine ourselves. */
  tx: number;
  ty: number;
  scale: number;
  /** Optional click handler — when provided, the label becomes tappable
   *  (same affordance as the dot itself). Pan/zoom drags are still
   *  suppressed via the document-capture handler in `usePanZoom`. */
  onClick?: (station: Station) => void;
  /** Which side of the dot the label sits on. Defaults to "right"; Larkspur
   *  stays on "left" so its label doesn't collide with the ferry path. */
  labelSide?: "left" | "right";
}

/**
 * Station name label. Renders OUTSIDE the zoomable group so the font size
 * stays at a constant CSS pixel target. Position is hand-affined from the
 * dot's pre-zoom (x, y) so the label tracks the dot through pan/zoom.
 */
export function StationLabel({
  station,
  x,
  y,
  isTerminal,
  screenScale,
  tx,
  ty,
  scale,
  onClick,
  labelSide = "right",
}: StationLabelProps) {
  const font = labelFont(isTerminal);
  const r = isTerminal ? TOKEN.terminalR : TOKEN.stationR;

  // Shrinks a right-side label that would run past the diagram's edge at its
  // unzoomed position (a bold trip-end name on a 320px phone).
  const textRef = useRef<SVGTextElement>(null);
  const [fit, setFit] = useState(1);
  const fullSize = font.size / screenScale;
  const restX = x + r + TOKEN.labelGap;
  useLayoutEffect(() => {
    const text = textRef.current;
    const svg = text?.ownerSVGElement;
    const ctm = svg?.getScreenCTM();
    if (!text || !svg || !ctm || labelSide === "left") return;
    const rightEdge = (svg.getBoundingClientRect().right - EDGE_PX - ctm.e) / ctm.a;
    const width = text.getComputedTextLength();
    if (width <= 0 || rightEdge <= restX) return;
    setFit((prev) => Math.min(1, (rightEdge - restX) / (width / prev)));
  }, [fullSize, restX, labelSide, station]);
  const fontSize = fullSize * fit;

  // Apply the affine the matching dot would receive, then back off to whichever
  // side of the (now potentially-zoomed) dot the label sits on. Multiplying the
  // gap by `scale` keeps the label's distance proportional to the rendered dot.
  const offset = (r + TOKEN.labelGap) * scale;
  const labelX = x * scale + tx + (labelSide === "left" ? -offset : offset);
  const labelY = y * scale + ty;

  return (
    <text
      ref={textRef}
      x={labelX}
      y={labelY}
      textAnchor={labelSide === "left" ? "end" : "start"}
      dominantBaseline="central"
      pointerEvents={onClick ? "auto" : "none"}
      fontSize={fontSize}
      fontWeight={font.weight}
      className="fill-foreground"
      style={{ fontFamily: FONT_FAMILY, cursor: onClick ? "pointer" : "default" }}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick(station);
            }
          : undefined
      }
    >
      {station}
    </text>
  );
}

import { memo } from "react";
import stations from "@/data/stations";
import { stationTrackColor } from "@/lib/stationUtils";
import { TOKEN } from "./tokens";

interface ZoneSegmentsProps {
  pathD: string;
  totalLength: number;
  stationArcs: number[];
  /** When set, only segments between (inclusive) these station indexes are
   *  colored; segments outside that range are left to the muted base path. */
  range?: { min: number; max: number } | null;
}

/**
 * Renders the route path once per zone, using `stroke-dasharray` to mask
 * everything except that zone's segment. Memoized — input only changes when
 * the diagram remounts or stations are remeasured.
 */
export const ZoneSegments = memo(function ZoneSegments({
  pathD,
  totalLength,
  stationArcs,
  range = null,
}: ZoneSegmentsProps) {
  const L = totalLength;
  // arc-from-north → path-param (path drawn S→N; path s = L − arc-from-N).
  const ps = stationArcs.map((a) => L - a);

  const hasRange = !!range;
  const minIdx = range?.min ?? -1;
  const maxIdx = range?.max ?? -1;

  const segs: React.ReactElement[] = [];
  for (let i = 0; i < stations.length; i++) {
    if (hasRange && (i < minIdx || i > maxIdx)) continue;
    const here = ps[i];
    let nMid = i === 0 ? L : (ps[i - 1] + here) / 2;
    let sMid = i === stations.length - 1 ? 0 : (here + ps[i + 1]) / 2;
    // At the selection's endpoints, clip the colored band to the station dot
    // itself — otherwise the color would extend halfway toward the next
    // (unselected) station. Mid-segment zone breaks elsewhere are unaffected.
    if (hasRange && i === minIdx) nMid = here;
    if (hasRange && i === maxIdx) sMid = here;
    const len = nMid - sMid;
    if (len <= 0) continue;
    const color = stationTrackColor(stations[i]);
    segs.push(
      <path
        key={stations[i]}
        d={pathD}
        stroke={color}
        strokeWidth={TOKEN.lineW}
        strokeLinecap="butt"
        strokeLinejoin="round"
        fill="none"
        strokeDasharray={`0 ${sMid} ${len} ${L}`}
      />,
    );
  }
  return <g>{segs}</g>;
});

import { describe, expect, it } from "vitest";
import { TOKEN } from "@/components/SmartLineDiagram/tokens";
import { SAN_FRANCISCO } from "./places";
import { stationTrackColor } from "./stationUtils";
import { stopLineColors } from "./stopLineColors";

const MUTED = TOKEN.mutedTrack;
const all = (color: string) => ({ above: color, dot: color, below: color });

describe("stopLineColors", () => {
  it("keeps every stop in its zone color until both ends are picked", () => {
    expect(stopLineColors("Windsor", "", "")).toEqual(all(stationTrackColor("Windsor")));
    expect(stopLineColors("Larkspur", "Cotati", "")).toEqual(all(stationTrackColor("Larkspur")));
    expect(stopLineColors("Cotati", "", "Novato Downtown")).toEqual(all(stationTrackColor("Cotati")));
  });

  it("greys stops outside the trip, in either direction", () => {
    for (const [from, to] of [
      ["Cotati", "Novato Downtown"],
      ["Novato Downtown", "Cotati"],
    ] as const) {
      expect(stopLineColors("Rohnert Park", from, to)).toEqual(all(MUTED));
      expect(stopLineColors("Novato Hamilton", from, to)).toEqual(all(MUTED));
    }
  });

  it("colors the trip and stops the color at each end's ring", () => {
    const from = "Cotati";
    const to = "Novato Downtown";
    expect(stopLineColors("Cotati", from, to)).toEqual({
      above: MUTED,
      dot: stationTrackColor("Cotati"),
      below: stationTrackColor("Cotati"),
    });
    expect(stopLineColors("Petaluma Downtown", from, to)).toEqual(
      all(stationTrackColor("Petaluma Downtown")),
    );
    expect(stopLineColors("Novato Downtown", from, to)).toEqual({
      above: stationTrackColor("Novato Downtown"),
      dot: stationTrackColor("Novato Downtown"),
      below: MUTED,
    });
  });

  it("treats San Francisco as the trip's Larkspur end, like the line map", () => {
    expect(stopLineColors("San Rafael", "Cotati", SAN_FRANCISCO)).toEqual(
      all(stationTrackColor("San Rafael")),
    );
    expect(stopLineColors("Larkspur", "Cotati", SAN_FRANCISCO)).toEqual({
      above: stationTrackColor("Larkspur"),
      dot: stationTrackColor("Larkspur"),
      below: MUTED,
    });
    expect(stopLineColors(SAN_FRANCISCO, "Cotati", SAN_FRANCISCO)).toEqual(
      all(stationTrackColor("Larkspur")),
    );
  });

  it("greys the ferry once a trip that skips it is picked", () => {
    expect(stopLineColors(SAN_FRANCISCO, "", "")).toEqual(all(TOKEN.detailStroke));
    expect(stopLineColors(SAN_FRANCISCO, "Cotati", "")).toEqual(all(TOKEN.detailStroke));
    expect(stopLineColors(SAN_FRANCISCO, "Cotati", "Larkspur")).toEqual(all(MUTED));
  });
});

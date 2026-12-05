import { describe, expect, it } from "vitest";
import { TOKEN } from "@/components/SmartLineDiagram/tokens";
import { SAN_FRANCISCO } from "./places";
import { stationTrackColor } from "./stationUtils";
import { stopLineColors } from "./stopLineColors";

const MUTED = TOKEN.mutedTrack;
const zone = stationTrackColor;
const all = (color: string) => ({ above: color, dot: color, below: color });

describe("stopLineColors", () => {
  it("keeps every stop in its zone color until both ends are picked", () => {
    expect(stopLineColors("Windsor", "", "")).toEqual(all(zone("Windsor")));
    expect(stopLineColors("Larkspur", "Cotati", "")).toEqual(all(zone("Larkspur")));
    expect(stopLineColors("Cotati", "", "Novato Downtown")).toEqual(all(zone("Cotati")));
  });

  it("greys stops outside the trip, in either direction", () => {
    for (const [from, to] of [
      ["Cotati", "Novato Downtown"],
      ["Novato Downtown", "Cotati"],
    ] as const) {
      expect(stopLineColors("Windsor", from, to)).toEqual(all(MUTED));
      expect(stopLineColors("Rohnert Park", from, to)).toEqual(all(MUTED));
      expect(stopLineColors("Novato Hamilton", from, to)).toEqual(all(MUTED));
      expect(stopLineColors("Larkspur", from, to)).toEqual(all(MUTED));
    }
  });

  it("colors the trip and stops the color at each end's ring", () => {
    const from = "Cotati";
    const to = "Novato Downtown";
    expect(stopLineColors("Cotati", from, to)).toEqual({
      above: MUTED,
      dot: zone("Cotati"),
      below: zone("Cotati"),
    });
    expect(stopLineColors("Petaluma Downtown", from, to)).toEqual(
      all(zone("Petaluma Downtown")),
    );
    expect(stopLineColors("Novato Downtown", from, to)).toEqual({
      above: zone("Novato Downtown"),
      dot: zone("Novato Downtown"),
      below: MUTED,
    });
  });

  it("treats San Francisco as the trip's Larkspur end, like the line map", () => {
    expect(stopLineColors("San Rafael", "Cotati", SAN_FRANCISCO)).toEqual(
      all(zone("San Rafael")),
    );
    expect(stopLineColors("Larkspur", "Cotati", SAN_FRANCISCO)).toEqual({
      above: zone("Larkspur"),
      dot: zone("Larkspur"),
      below: MUTED,
    });
    expect(stopLineColors(SAN_FRANCISCO, "Cotati", SAN_FRANCISCO)).toEqual(
      all(zone("Larkspur")),
    );
  });

  it("greys the ferry once a trip that skips it is picked", () => {
    expect(stopLineColors(SAN_FRANCISCO, "", "")).toEqual(all(TOKEN.detailStroke));
    expect(stopLineColors(SAN_FRANCISCO, "Cotati", "")).toEqual(all(TOKEN.detailStroke));
    expect(stopLineColors(SAN_FRANCISCO, "Cotati", "Larkspur")).toEqual(all(MUTED));
  });
});

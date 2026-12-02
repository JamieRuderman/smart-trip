import { describe, expect, it } from "vitest";
import { parentPath } from "./sitemap";

describe("parentPath", () => {
  it("puts station pages under the station list", () => {
    expect(parentPath("/station/Petaluma%20Downtown")).toBe("/station");
  });

  it("puts privacy under support", () => {
    expect(parentPath("/privacy-policy/")).toBe("/help");
  });

  it("puts top-level pages under home", () => {
    for (const path of ["/station", "/tickets", "/tips", "/help", "/map", "/map-diagram"]) {
      expect(parentPath(path)).toBe("/");
    }
  });
});

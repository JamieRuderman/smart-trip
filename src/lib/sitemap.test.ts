// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parentPath, recordHistoryPath, stepsBackTo } from "./sitemap";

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

describe("stepsBackTo", () => {
  const visit = (idx: number, pathname: string) => {
    window.history.replaceState({ idx }, "");
    recordHistoryPath(pathname);
  };

  it("counts back to the nearest entry holding the path", () => {
    visit(0, "/");
    visit(1, "/tickets");
    visit(2, "/station/");
    visit(3, "/station/Cotati");
    expect(stepsBackTo("/station")).toBe(1);
    expect(stepsBackTo("/")).toBe(3);
    expect(stepsBackTo("/help")).toBeNull();
  });

  it("forgets entries above the one revisited", () => {
    visit(0, "/");
    visit(1, "/help");
    visit(0, "/");
    visit(1, "/tickets");
    visit(2, "/privacy-policy");
    expect(stepsBackTo("/help")).toBeNull();
  });
});

// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parentPath, recordHistoryPath, upTarget } from "./sitemap";

const visit = (idx: number, pathname: string) => {
  window.history.replaceState({ idx }, "");
  recordHistoryPath(pathname);
};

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

describe("upTarget", () => {
  it("goes back to the trip that opened a station or map", () => {
    visit(0, "/");
    visit(1, "/trip");
    visit(2, "/station/Cotati");
    expect(upTarget("/station/Cotati")).toEqual({ path: "/trip", steps: 1 });
    visit(2, "/map-diagram");
    expect(upTarget("/map-diagram")).toEqual({ path: "/trip", steps: 1 });
  });

  it("goes back to the shared trip that opened the line map", () => {
    visit(0, "/share/trip");
    visit(1, "/map-diagram");
    expect(upTarget("/map-diagram")).toEqual({ path: "/share/trip", steps: 1 });
  });

  it("goes back to the map that opened a station", () => {
    visit(0, "/");
    visit(1, "/map");
    visit(2, "/station/Windsor");
    expect(upTarget("/station/Windsor")).toEqual({ path: "/map", steps: 1 });
  });

  it("pops to the nearest sitemap parent below, ignoring a trailing slash", () => {
    visit(0, "/");
    visit(1, "/tickets");
    visit(2, "/station/");
    visit(3, "/station/Cotati");
    expect(upTarget("/station/Cotati")).toEqual({ path: "/station", steps: 1 });
    visit(3, "/help");
    expect(upTarget("/help")).toEqual({ path: "/", steps: 3 });
  });

  it("replaces with the sitemap parent when it isn't in history", () => {
    visit(0, "/station/Cotati");
    expect(upTarget("/station/Cotati")).toEqual({ path: "/station", steps: null });
    visit(0, "/");
    visit(1, "/tickets");
    visit(2, "/station/Cotati");
    expect(upTarget("/station/Cotati")).toEqual({ path: "/station", steps: null });
  });

  it("forgets entries above the one revisited", () => {
    visit(0, "/");
    visit(1, "/help");
    visit(0, "/");
    visit(1, "/tickets");
    visit(2, "/privacy-policy");
    expect(upTarget("/privacy-policy")).toEqual({ path: "/help", steps: null });
  });
});

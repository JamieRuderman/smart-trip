import { describe, expect, it } from "vitest";
import { storePlatform } from "./storePlatform";

describe("storePlatform", () => {
  it("detects iPhone and iPad", () => {
    expect(
      storePlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("ios");
    expect(
      storePlatform("Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"),
    ).toBe("ios");
  });

  it("detects Android phones", () => {
    expect(
      storePlatform(
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe("android");
  });

  it("treats iPadOS desktop-mode Safari as iOS but a Mac as desktop", () => {
    const macUa =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
    expect(storePlatform(macUa, 5)).toBe("ios");
    expect(storePlatform(macUa, 0)).toBe("desktop");
  });

  it("treats Mac and Windows browsers as desktop", () => {
    expect(
      storePlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15",
      ),
    ).toBe("desktop");
    expect(
      storePlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"),
    ).toBe("desktop");
  });
});

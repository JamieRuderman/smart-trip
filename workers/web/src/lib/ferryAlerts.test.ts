// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertDates, getFerryAlerts, parseFerryAlerts } from "./ferryAlerts.js";

const item = (title: string, body = "") => `
  <a id="CT_Main_0_lnk" name="455"></a>
  <div class="alert-item">
    <p><b>${title}</b></p>
    <p>${body}</p>
  </div>`;

const category = (name: string, items: string[]) => `
  <div class="accordion-toggle">
    <div class="accordion-header">
      <div class="service-name">
        ${name}</div>
      <div class="service-alert">${items.length} Alerts</div>
    </div>
  </div>
  <div class="accordion-content">${items.join("")}</div>`;

const page = (larkspur: string[]) =>
  category("General Ferry Alerts", [item("12/30 GENERAL")]) +
  category("Larkspur Ferry", larkspur) +
  category("Sausalito Ferry", [item("12/30 SAUSALITO")]);

const TODAY = "2026-12-30";

describe("parseFerryAlerts", () => {
  it("reads the dated Larkspur alerts with their bulletin links", () => {
    const html = page([
      item("PARK SMART AT GOLDEN GATE FERRY", "Lock your car."),
      item(
        " 12/30 RIDER ALERT LARKSPUR SERVICE DISRUPTIONS DUE TO WEATHER",
        '<a href="https://content.govdelivery.com/accounts/CAGOLDEN/bulletins/437fcc4?reqfrom=share\u200b" target="_blank">DETAILS HERE &gt;</a>',
      ),
      item(
        "12/24 - 1/1 RIDER ALERT GGFERRY & GGTRANSIT HOLIDAY SERVICE",
        'DETAILS <a href="/assets/1/6/holiday_2026.pdf">HERE</a>',
      ),
      item("12/17 ALL GGFERRY TRIPS FROM SF OUT OF GATE B UNTIL FURTHER NOTICE", "THANK YOU!"),
    ]);

    expect(parseFerryAlerts(html, TODAY)).toMatchObject([
      {
        title: "12/30 RIDER ALERT LARKSPUR SERVICE DISRUPTIONS DUE TO WEATHER",
        startDate: "2026-12-30",
        endDate: "2026-12-30",
        url: "https://content.govdelivery.com/accounts/CAGOLDEN/bulletins/437fcc4?reqfrom=share",
      },
      {
        title: "12/24 - 1/1 RIDER ALERT GGFERRY & GGTRANSIT HOLIDAY SERVICE",
        startDate: "2026-12-24",
        endDate: "2027-01-01",
        url: "https://www.goldengate.org/assets/1/6/holiday_2026.pdf",
      },
      { startDate: "2026-12-17", endDate: null, url: undefined },
    ]);
  });

  it("leaves out alerts that only concern the other ferry routes", () => {
    const titles = parseFerryAlerts(
      page([
        item("12/29 &amp; 12/30 GGFERRY ANGEL ISLAND, TIB, SAUS SERVICE CANCELED"),
        item("12/30 LARKSPUR &amp; SAUSALITO SERVICE CANCELED"),
      ]),
      TODAY,
    ).map((alert) => alert.title);
    expect(titles).toEqual(["12/30 LARKSPUR & SAUSALITO SERVICE CANCELED"]);
  });

  it("drops links that leave the agency's own sites", () => {
    const urls = ["javascript:alert(1)", "https://goldengate.org.example.com/", "http://["].map(
      (href) => parseFerryAlerts(page([item("12/30 X", `<a href="${href}">HERE</a>`)]), TODAY)[0].url,
    );
    expect(urls).toEqual([undefined, undefined, undefined]);
  });

  it("is empty when Larkspur has no alerts, and throws when its section is gone", () => {
    expect(parseFerryAlerts(page([]), TODAY)).toEqual([]);
    expect(() => parseFerryAlerts("<html>Maintenance</html>", TODAY)).toThrow(/Larkspur/);
  });
});

describe("alertDates", () => {
  it("covers the canceled Monday sailing from the day before", () => {
    expect(alertDates("12/14 RIDER ALERT LARKSPUR SERVICE DISRUPTIONS", "2026-12-13")).toEqual({
      startDate: "2026-12-14",
      endDate: "2026-12-14",
    });
  });

  it("picks the year nearest today", () => {
    expect(alertDates("1/2 ALERT", "2026-12-30")?.startDate).toBe("2027-01-02");
    expect(alertDates("12/31 ALERT", "2027-01-02")?.startDate).toBe("2026-12-31");
  });

  it("leaves a change that begins on a date open-ended", () => {
    expect(alertDates("2/8 NEW LARKSPUR SCHEDULE BEGINS", "2027-02-01")?.endDate).toBeNull();
  });

  it("ignores headlines without a date", () => {
    expect(alertDates("PARKING OPEN 24/7", TODAY)).toBeNull();
    expect(alertDates("PARK SMART AT GOLDEN GATE FERRY", TODAY)).toBeNull();
  });
});

describe("getFerryAlerts", () => {
  const store = new Map<string, Response>();
  const fetchSpy = vi.fn();

  beforeEach(() => {
    store.clear();
    fetchSpy.mockReset();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("caches", {
      default: {
        match: async (key: Request) => store.get(key.url)?.clone(),
        put: async (key: Request, res: Response) => void store.set(key.url, res),
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reads the page once while the result is cached", async () => {
    fetchSpy.mockImplementation(async () => new Response(page([item("12/30 LARKSPUR")])));
    const first = await getFerryAlerts("https://t.test");
    expect(first.alerts).toHaveLength(1);
    expect(await getFerryAlerts("https://t.test")).toEqual(first);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("keeps the last alerts when a later read fails or the page changes", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-30T12:00:00-08:00") });
    fetchSpy.mockResolvedValueOnce(new Response(page([item("12/30 LARKSPUR")])));
    const first = await getFerryAlerts("https://t.test");

    vi.advanceTimersByTime(6 * 60_000);
    fetchSpy.mockResolvedValueOnce(new Response("<html>Redesigned</html>"));
    expect(await getFerryAlerts("https://t.test")).toEqual(first);
    expect(await getFerryAlerts("https://t.test")).toEqual(first);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("throws on an error page with nothing cached", async () => {
    fetchSpy.mockResolvedValue(new Response("busy", { status: 503 }));
    await expect(getFerryAlerts("https://t.test")).rejects.toThrow("503");
    expect(store.size).toBe(0);
  });
});

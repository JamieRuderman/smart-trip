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

  it("throws when the alerts Larkspur counts can't be read", () => {
    const html = page([item("12/30 LARKSPUR")]);
    expect(() => parseFerryAlerts(html.replaceAll("alert-item", "alert-row"), TODAY)).toThrow(/readable/);
    expect(() => parseFerryAlerts(html.replace(/<(\/?)b>/g, "<$1strong>"), TODAY)).toThrow(/readable/);
  });

  it("keeps an alert for every ferry that also names another route", () => {
    const title = "12/30 ALL GGFERRY SERVICE CANCELED INCLUDING ANGEL ISLAND";
    expect(parseFerryAlerts(page([item(title)]), TODAY)).toMatchObject([{ title }]);
  });
});

describe("alertDates", () => {
  const days = (title: string, today = TODAY) =>
    alertDates(title, today).map(({ startDate, endDate }) => `${startDate}..${endDate ?? ""}`);

  it("covers the canceled Monday sailing from the day before", () => {
    expect(days("12/14 RIDER ALERT LARKSPUR SERVICE DISRUPTIONS", "2026-12-13")).toEqual([
      "2026-12-14..2026-12-14",
    ]);
  });

  it("picks the year the alert is posted for", () => {
    expect(days("1/2 ALERT")).toEqual(["2027-01-02..2027-01-02"]);
    expect(days("12/31 ALERT", "2027-01-02")).toEqual(["2026-12-31..2026-12-31"]);
    expect(days("12/30/26 ALERT")).toEqual(["2026-12-30..2026-12-30"]);
  });

  it("honors a year the headline names", () => {
    expect(days("12/30/2025 LARKSPUR CANCELED")).toEqual(["2025-12-30..2025-12-30"]);
    expect(days("12/30/27 LARKSPUR CANCELED")).toEqual(["2027-12-30..2027-12-30"]);
    expect(days("12/24/25 - 1/1/26 HOLIDAY SERVICE")).toEqual(["2025-12-24..2026-01-01"]);
    expect(days("12/24 - 1/1/26 HOLIDAY SERVICE")).toEqual(["2025-12-24..2026-01-01"]);
    expect(days("12/24/26 - 1/1 HOLIDAY SERVICE")).toEqual(["2026-12-24..2027-01-01"]);
    expect(days("GATE CLOSED THROUGH 1/15/27")).toEqual(["2026-12-30..2027-01-15"]);
  });

  it("keeps a long-running alert in effect past its sixth month", () => {
    expect(days("3/15 - 10/31 GATE C", "2026-10-15")).toEqual(["2026-03-15..2026-10-31"]);
    expect(days("12/17 GATE B UNTIL FURTHER NOTICE", "2027-07-01")).toEqual(["2026-12-17.."]);
  });

  it("covers a range but not the days between separate dates", () => {
    expect(days("12/24 - 1/1 HOLIDAY SERVICE")).toEqual(["2026-12-24..2027-01-01"]);
    expect(days("12/24-26 HOLIDAY SERVICE")).toEqual(["2026-12-24..2026-12-26"]);
    expect(days("12/25 & 1/1 NO FERRY SERVICE")).toEqual([
      "2026-12-25..2026-12-25",
      "2027-01-01..2027-01-01",
    ]);
    expect(days("12/30 UPDATE TO 12/28 ALERT")).toEqual([
      "2026-12-30..2026-12-30",
      "2026-12-28..2026-12-28",
    ]);
  });

  it("does not read fractions as dates", () => {
    expect(days("EXPECT 1/2 HOUR DELAYS ON LARKSPUR FERRY")).toEqual([]);
    expect(days("12/30 LARKSPUR 1/2 HR DELAYS")).toEqual(["2026-12-30..2026-12-30"]);
  });

  it("does not read sailing times as dates", () => {
    expect(days("12/30 LARKSPUR 5:10/6:10 PM TRIPS CANCELED")).toEqual(["2026-12-30..2026-12-30"]);
    expect(days("12/5-7AM LARKSPUR TRIP CANCELED", "2026-12-04")).toEqual(["2026-12-05..2026-12-05"]);
  });

  it("leaves a change that begins on a date open-ended, unless it names its end", () => {
    expect(days("2/8 NEW LARKSPUR SCHEDULE BEGINS", "2027-02-01")).toEqual(["2027-02-08.."]);
    expect(days("12/30 - 1/2 LARKSPUR SERVICE STARTING AT 5PM")).toEqual(["2026-12-30..2027-01-02"]);
  });

  it("keeps an alert about a start time to its own day", () => {
    for (const time of ["AT 5PM", "AT NOON", "AT APPROX. 5PM", "AT 5:10/6:10 PM", "5:10 PM", "NOON"]) {
      expect(days(`12/30 LARKSPUR SERVICE STARTING ${time}`)).toEqual(["2026-12-30..2026-12-30"]);
    }
    expect(days("NEW LARKSPUR SCHEDULE STARTING 2/8", "2027-02-01")).toEqual(["2027-02-08.."]);
  });

  it("leaves a change that begins at a place open-ended", () => {
    for (const place of ["LARKSPUR TERMINAL", "GATE C"]) {
      expect(days(`2/8 CONSTRUCTION BEGINS AT ${place}`, "2027-02-01")).toEqual(["2027-02-08.."]);
    }
  });

  it("starts today when the headline only says how long it lasts", () => {
    expect(days("LARKSPUR SERVICE SUSPENDED UNTIL FURTHER NOTICE")).toEqual(["2026-12-30.."]);
    expect(days("LARKSPUR GATE CLOSED THROUGH 1/15")).toEqual(["2026-12-30..2027-01-15"]);
    expect(days("LARKSPUR GATE CLOSED THROUGH 6/30")).toEqual(["2026-12-30..2027-06-30"]);
    expect(days("LARKSPUR GATE CLOSED THROUGH 12/28")).toEqual(["2026-12-28..2026-12-28"]);
  });

  it("ignores headlines without a date", () => {
    expect(days("PARKING OPEN 24/7")).toEqual([]);
    expect(days("PARK SMART AT GOLDEN GATE FERRY")).toEqual([]);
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

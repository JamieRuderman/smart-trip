import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { isFerryLeg, SAN_FRANCISCO, type Place } from "@/lib/places";
import { RoutePairLandingPage } from "./RoutePairLandingPage";
import { LANGUAGES, type Lang } from "./constants";
import { translator } from "./i18n";
import { ROUTE_PAIRS } from "./routes";

const smartCalendar = "https://www.sonomamarintrain.org/holidays";
const ferryCalendar = "https://www.goldengate.org/ferry/riding-the-ferry/holiday-calendar/";
const ferryRoutes = ROUTE_PAIRS.filter(([from, to]) => isFerryLeg(from, to));

function renderRoute(from: Place, to: Place, lang: Lang, buildDate: string) {
  return renderToStaticMarkup(
    createElement(RoutePairLandingPage, {
      from,
      to,
      lang,
      buildDate,
      scheduleGeneratedAt: "2026-12-22T13:00:00Z",
      smartLogoHref: "/assets/smart-logo.svg",
    }),
  );
}

describe("static route holiday copy", () => {
  for (const lang of LANGUAGES) {
    const t = translator(lang);

    it(`labels regular weekend connections and explains holiday exceptions across all ${lang} ferry routes`, () => {
      for (const [from, to] of ferryRoutes) {
        const html = renderRoute(from, to, lang, "2026-12-22");
        const heading =
          lang === "en" ? "Weekend Departures" : "Salidas de fin de semana";
        expect(html).toContain(`${heading}</h2>`);
        expect(html).not.toContain(
          lang === "en" ? "Weekend &amp; Holiday Departures" : "Salidas de fin de semana y festivos",
        );
        expect(html).toContain(t("seo.route.ferryHolidayNotice"));
        expect(html).toContain(t("seo.route.ferryYearEndNotice"));
        expect(html).toContain(t("seo.route.planTravelDate"));
        expect(html).toContain(smartCalendar);
        expect(html).toContain(ferryCalendar);
        expect(html.indexOf(t("seo.route.ferryYearEndNotice"))).toBeLessThan(
          html.indexOf(heading),
        );
      }
    });

    it(`expires the dated ${lang} notice after New Year's Day, but keeps the general warning`, () => {
      const render = (date: string) =>
        renderRoute("Petaluma Downtown", SAN_FRANCISCO, lang, date);
      expect(render("2027-01-01")).toContain(t("seo.route.ferryYearEndNotice"));
      for (const date of ["2026-11-30", "2027-01-02", "2027-12-24"]) {
        const html = render(date);
        expect(html).not.toContain(t("seo.route.ferryYearEndNotice"));
        expect(html).toContain(t("seo.route.ferryHolidayNotice"));
        expect(html).toContain(ferryCalendar);
      }
    });

    it(`uses the rail-only ${lang} holiday warning without ferry information`, () => {
      const html = renderRoute("Larkspur", "Santa Rosa Downtown", lang, "2026-12-22");
      expect(html).toContain(t("seo.route.railHolidayNotice"));
      expect(html).toContain(smartCalendar);
      expect(html).not.toContain(t("seo.route.ferryYearEndNotice"));
      expect(html).not.toContain(ferryCalendar);
    });
  }
});

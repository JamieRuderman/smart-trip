// Static landing page for a from→to journey on the SMART train, or by train
// and the Larkspur ferry when one end is San Francisco. Pure component; uses
// src/seo/ui.tsx mirrors of the SPA's Card / SectionCard / PillBadge.

import React from "react";
void React; // tsx (classic JSX) needs React in scope; tsc would flag unused.
import type { Station } from "@/data/generated/stations.generated";
import type { ScheduleType } from "@/data/generated/trainSchedules.generated";
import { FERRY_CONSTANTS, FERRY_FARE_PARAMS } from "@/lib/fareConstants";
import { SAN_FRANCISCO, isFerryLeg, placeStation, type Place } from "@/lib/places";
import { calculateFare, getFilteredTrips, tripEnds } from "@/lib/scheduleUtils";
import { getTripDirection, type TrainDirection } from "@/lib/stationUtils";
import {
  CardContent,
  CardHeader,
  CardTitle,
  SectionCard,
  PillBadge,
} from "./ui";
import { placePath, routePath } from "./routes";
import { LANG_PATH_PREFIX, type Lang } from "./constants";
import { translator } from "./i18n";
import { renderCta } from "./cta";
import { Layout } from "./Layout";
import { TripRow } from "./TripRow";

export interface RoutePairLandingPageProps {
  from: Place;
  to: Place;
  lang: Lang;
  scheduleGeneratedAt: string;
  smartLogoHref: string;
  /** Build date in the transit agencies’ Pacific time zone (YYYY-MM-DD). */
  buildDate: string;
}

const linkTo = (lang: Lang, path: string): string =>
  `${LANG_PATH_PREFIX[lang]}${path}`;

// Minutes between two HH:MM strings. SMART doesn't run overnight today, but
// using `(arrive - depart + 1440) % 1440` instead of Math.abs keeps us
// correct if service ever crosses midnight.
function durationMinutes(depart: string, arrive: string): number {
  const [dh, dm] = depart.split(":").map(Number);
  const [ah, am] = arrive.split(":").map(Number);
  const departTotal = dh * 60 + dm;
  const arriveTotal = ah * 60 + am;
  return (arriveTotal - departTotal + 1440) % 1440;
}

function formatDuration(mins: number, lang: Lang): string {
  const t = translator(lang);
  if (mins < 60) return t("seo.route.minutes", { mins });
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0
    ? t("seo.route.hours", { hours: h })
    : t("seo.route.hoursMinutes", { hours: h, mins: m });
}

interface RouteScheduleCardProps {
  fromStation: Station;
  toStation: Station;
  viaFerry: boolean;
  direction: TrainDirection;
  type: ScheduleType;
  lang: Lang;
}

function RouteScheduleCard({
  fromStation,
  toStation,
  viaFerry,
  direction,
  type,
  lang,
}: RouteScheduleCardProps) {
  const t = translator(lang);
  const trips = getFilteredTrips(fromStation, toStation, type, viaFerry, type).map((trip) => {
    const { start, end } = tripEnds(trip);
    const ferry = trip.inboundFerry ?? trip.outboundFerry;
    return {
      trip: trip.trip,
      start,
      end,
      duration: durationMinutes(start, end),
      ferryLeg: ferry
        ? t("seo.route.ferryLeg", { depart: ferry.depart, arrive: ferry.arrive })
        : undefined,
    };
  });

  return (
    <SectionCard>
      <CardHeader>
        <CardTitle>
          {t(
            type === "weekday"
              ? "seo.route.weekdayHeading"
              : "seo.route.weekendHeading",
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {trips.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">
            {t("seo.route.noService")}
          </p>
        ) : (
          <ul className="space-y-2 list-none p-0">
            {trips.map(({ trip, start, end, duration, ferryLeg }) => (
              <li key={trip}>
                <TripRow
                  tripNumber={trip}
                  time={start}
                  arriveTime={end}
                  trailing={formatDuration(duration, lang)}
                  direction={direction === "northbound" ? "north" : "south"}
                  detail={ferryLeg}
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </SectionCard>
  );
}

export function RoutePairLandingPage({
  from,
  to,
  lang,
  scheduleGeneratedAt,
  smartLogoHref,
  buildDate,
}: RoutePairLandingPageProps) {
  const t = translator(lang);
  const fromStation = placeStation(from);
  const toStation = placeStation(to);
  const viaFerry = isFerryLeg(from, to);
  const direction = getTripDirection(fromStation, toStation);
  const fare = calculateFare(fromStation, toStation, "adult", viaFerry);
  const webappQuery = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const touchesLarkspur = [fromStation, toStation].includes(
    FERRY_CONSTANTS.FERRY_STATION,
  );
  const scheduleCard = { fromStation, toStation, viaFerry, direction, lang };
  // Daily static-page builds retire this dated message after New Year’s Day.
  const showYearEndNotice =
    viaFerry && buildDate >= "2026-12-01" && buildDate <= "2027-01-01";

  return (
    <Layout
      lang={lang}
      alternateLangPath={routePath(from, to)}
      scheduleGeneratedAt={scheduleGeneratedAt}
      smartLogoHref={smartLogoHref}
    >
      {/* Breadcrumb — px-6 matches the horizontal padding inside SectionCards. */}
      <nav aria-label="Breadcrumb" className="text-sm px-6">
        <ol className="flex gap-2 text-muted-foreground flex-wrap">
          <li>
            <a href={linkTo(lang, "/")} className="hover:underline">
              {t("seo.layout.home")}
            </a>
            <span aria-hidden="true"> /</span>
          </li>
          <li>
            <a href={linkTo(lang, placePath(from))} className="hover:underline">
              {from}
            </a>
            <span aria-hidden="true"> /</span>
          </li>
          <li className="text-foreground" aria-current="page">
            {t("seo.route.breadcrumb", { to })}
          </li>
        </ol>
      </nav>

      {/* Title + summary */}
      <section className="space-y-3 px-6">
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
          {t(viaFerry ? "seo.route.ferryH1" : "seo.route.h1", { from, to })}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <PillBadge label={t(`seo.route.dir.${direction}`)} color="ontime" />
          {viaFerry && (
            <PillBadge label={t("seo.route.ferryPill")} color="neutral" />
          )}
          <PillBadge
            label={t("seo.route.zonesPill", { zones: fare.zones })}
            color="neutral"
          />
          <PillBadge label={`$${fare.price.toFixed(2)}`} color="neutral" />
        </div>
        <p className="text-lg text-muted-foreground">
          {viaFerry
            ? t(
                from === SAN_FRANCISCO
                  ? "seo.route.ferryIntro.fromSf"
                  : "seo.route.ferryIntro.toSf",
                { from, to },
              )
            : t("seo.route.intro", {
                from,
                to,
                direction: t(`seo.route.dir.${direction}`),
              })}
        </p>
        {fare.ferryPrice != null && (
          <p className="text-muted-foreground">
            {t("seo.route.ferryFare", {
              total: fare.price.toFixed(2),
              train: fare.trainPrice.toFixed(2),
              ferry: fare.ferryPrice.toFixed(2),
              reduced: FERRY_FARE_PARAMS.reduced,
            })}
          </p>
        )}
      </section>

      {/* Primary CTA */}
      <div
        dangerouslySetInnerHTML={{
          __html: renderCta({ lang, position: "primary", webappQuery }),
        }}
      />

      {/* Schedules: these tables show the regular weekday and weekend service,
          not a specific travel date. */}
      <div className="space-y-2 px-6 text-sm text-muted-foreground">
        {showYearEndNotice && (
          <p>{t("seo.route.ferryYearEndNotice")}</p>
        )}
        <p>
          {t(viaFerry ? "seo.route.ferryHolidayNotice" : "seo.route.railHolidayNotice")}{" "}
          <a href={`/?${webappQuery}`} className="underline">
            {t("seo.route.planTravelDate")}
          </a>{" "}
          {t("seo.route.checkHolidayCalendars")}{" "}
          <a href="https://www.sonomamarintrain.org/holidays" className="underline">
            {t("seo.route.smartHolidayCalendar")}
          </a>
          {viaFerry && (
            <>
              {" · "}
              <a href="https://www.goldengate.org/ferry/riding-the-ferry/holiday-calendar/" className="underline">
                {t("seo.route.ferryHolidayCalendar")}
              </a>
            </>
          )}
        </p>
      </div>
      <RouteScheduleCard {...scheduleCard} type="weekday" />
      <RouteScheduleCard {...scheduleCard} type="weekend" />

      {/* Related */}
      <SectionCard>
        <CardHeader>
          <CardTitle>{t("seo.route.relatedHeading")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-sm list-none p-0">
            {[from, to]
              .filter((place) => place !== SAN_FRANCISCO)
              .map((station) => (
                <li key={station}>
                  <a
                    href={linkTo(lang, placePath(station))}
                    className="hover:underline"
                  >
                    {t("seo.route.viewStation", { station })}
                  </a>
                </li>
              ))}
            {touchesLarkspur && (
              <li>
                <a
                  href={linkTo(lang, placePath(SAN_FRANCISCO))}
                  className="hover:underline"
                >
                  {t("seo.route.ferryLink")}
                </a>
              </li>
            )}
            <li>
              <a
                href={linkTo(lang, routePath(to, from))}
                className="hover:underline"
              >
                {t("seo.route.viewReverse", { from: to, to: from })}
              </a>
            </li>
          </ul>
        </CardContent>
      </SectionCard>

      {/* Secondary CTA */}
      <div
        dangerouslySetInnerHTML={{
          __html: renderCta({ lang, position: "secondary", webappQuery }),
        }}
      />
    </Layout>
  );
}

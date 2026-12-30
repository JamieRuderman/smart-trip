import { agencyDateKey } from "../../../../src/lib/timeUtils.js";
import type { FerryAlert, FerryAlertsResponse } from "../../../../src/types/ferryAlerts.js";
import { cachedFeed } from "./feedCache.js";

// 511 carries no Golden Gate Ferry disruptions and the agency has no alert feed,
// so this reads the page its riders are sent to.
const ALERTS_PAGE = "https://www.goldengate.org/service-alerts/";
const UPSTREAM_TIMEOUT_MS = 10_000;
const FRESHNESS_MS = 300_000;
const CACHE_BACKSTOP_SECONDS = 3600;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
};

/** Decodes entities and drops the zero-width characters editors paste in, which
 *  break links. */
function decodeText(html: string): string {
  const decoded = html.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (match, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? match;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
  return decoded.replace(/[\u200b-\u200d\ufeff]/g, "");
}

function textOf(html: string): string {
  return decodeText(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

/** The alert's link, when it goes to the agency or its bulletin service. */
function bulletinUrl(href: string | undefined): string | undefined {
  if (!href) return undefined;
  try {
    const url = new URL(decodeText(href).trim(), ALERTS_PAGE);
    const trusted = /(^|\.)(goldengate\.org|govdelivery\.com)$/.test(url.hostname);
    return url.protocol === "https:" && trusted ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function dateKey(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10)
    : null;
}

/** How far ahead of its first day an alert is posted, at most. */
const MAX_LEAD_DAYS = 90;
/** The same for the end day of an alert that is already in effect. */
const MAX_END_LEAD_DAYS = 270;

const DATE = String.raw`(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?`;
/** "12/14", "12/24 - 1/1", "12/24-26" or "through 1/15", but not the times in
 *  "5:10/6:10 PM" or the fraction in "1/2 hour delays". */
const NAMED_DAYS = new RegExp(
  String.raw`(?<![\d/:])(?:\b(through|thru|until|till)\s+)?${DATE}` +
    String.raw`(?:\s*(?:[-–—]|to|through|thru|until|till)\s*${DATE}|[-–](\d{1,2})(?!\s*[ap]\.?m))?(?![\d/:]|\s*(?:hours?|hrs?|price)\b)`,
  "gi",
);

/** A change that lasts from its date on, unlike service "starting at 5PM" that day. */
const BEGINS =
  /\b(?:begin\w*|start\w*|effective)\b(?!\s+(?:at\s+(?:noon|midday|midnight|approx|about|around|\d)|noon\b|\d{1,2}(?::\d{2})?\s*[ap]\.?m))/i;

/** The days a headline names, one entry per day or range. A start without a year,
 *  which is the usual form, is the latest that is at most `MAX_LEAD_DAYS` ahead. */
export function alertDates(
  title: string,
  today: string,
): Pick<FerryAlert, "startDate" | "endDate">[] {
  const year = Number(today.slice(0, 4));
  const occurrences = (month: string, day: string, named?: string) =>
    (named ? [2000 + (Number(named) % 100)] : [year - 1, year, year + 1, year + 2]).flatMap(
      (y) => dateKey(y, Number(month), Number(day)) ?? [],
    );
  const daysAhead = (days: number) =>
    new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);

  const spans = [...title.matchAll(NAMED_DAYS)].flatMap(
    ([, through, month, day, namedYear, endMonth = month, toDay, namedEndYear, lastDay]) => {
      const horizon = daysAhead(through ? MAX_END_LEAD_DAYS : MAX_LEAD_DAYS);
      const endYear = namedEndYear ?? (toDay ? undefined : namedYear);
      const endDay = toDay ?? (Number(lastDay) > Number(day) ? lastDay : day);
      const ends = occurrences(endMonth, endDay, endYear);
      const latest = (namedEndYear && ends[0]) || horizon;
      const first = occurrences(month, day, namedYear)
        .filter((key) => namedYear || key <= latest)
        .pop();
      if (!first) return [];
      const endDate = ends.find((key) => key >= first) ?? first;
      return [{ startDate: through && today < first ? today : first, endDate }];
    },
  );

  if (/until further notice/i.test(title)) {
    return [{ startDate: spans[0]?.startDate ?? today, endDate: null }];
  }
  const [only] = spans;
  if (
    spans.length === 1 &&
    only.startDate === only.endDate &&
    BEGINS.test(title)
  ) {
    return [{ ...only, endDate: null }];
  }
  return spans;
}

/** The page repeats alerts for the agency's other ferries under Larkspur. */
function isForAnotherRoute(title: string): boolean {
  return (
    /\b(angel island|tib|tiburon|saus|sausalito|oracle park|chase center)\b/i.test(title) &&
    !/\blark|\ball (?:gg ?|golden gate )?ferr/i.test(title)
  );
}

/** The dated alerts under "Larkspur Ferry". Throws when that section is gone or
 *  none of the alerts it counts can be read, so a redesign of the page fails
 *  loudly instead of reading as "no alerts". */
export function parseFerryAlerts(html: string, today: string): FerryAlert[] {
  const section = html
    .split(/<div class="service-name">/)
    .slice(1)
    .find((part) => textOf(part.slice(0, part.indexOf("</div>"))) === "Larkspur Ferry");
  if (!section) throw new Error("No Larkspur Ferry section on the alerts page");

  const items = section
    .split(/<div class="alert-item">/)
    .slice(1)
    .map((part) => {
      const item = part.slice(0, part.indexOf("</div>"));
      return {
        title: textOf(item.match(/<b>([\s\S]*?)<\/b>/)?.[1] ?? ""),
        url: bulletinUrl(item.match(/<a\s[^>]*href="([^"]*)"/)?.[1]),
      };
    });
  if (/<div class="service-alert">\s*[1-9]/.test(section) && !items.some(({ title }) => title)) {
    throw new Error("No readable alerts in the Larkspur Ferry section");
  }

  return items
    .filter(({ title }) => !isForAnotherRoute(title))
    .flatMap(({ title, url }) =>
      alertDates(title, today).map((dates) => ({ title, ...dates, url })),
    );
}

export async function getFerryAlerts(origin: string): Promise<FerryAlertsResponse> {
  const bytes = await cachedFeed({
    name: "ferry-alerts",
    freshnessMs: FRESHNESS_MS,
    backstopSeconds: CACHE_BACKSTOP_SECONDS,
    origin,
    load: async () => {
      const res = await fetch(ALERTS_PAGE, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`Golden Gate alerts page responded ${res.status}`);
      const alerts = parseFerryAlerts(await res.text(), agencyDateKey(new Date()));
      return new TextEncoder().encode(JSON.stringify({ alerts }));
    },
  });
  return JSON.parse(new TextDecoder().decode(bytes)) as FerryAlertsResponse;
}

import { agencyDateKey } from "../../../../src/lib/timeUtils.js";
import type { FerryAlert, FerryAlertsResponse } from "../../../../src/types/ferryAlerts.js";
import { edgeCache } from "./gtfsrt.js";

// 511 carries no Golden Gate Ferry disruptions and the agency has no alert feed,
// so this reads the page its riders are sent to.
const ALERTS_PAGE = "https://www.goldengate.org/service-alerts/";
const UPSTREAM_TIMEOUT_MS = 10_000;
const CACHE_SECONDS = 300;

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

function decodeEntities(html: string): string {
  return html.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (match, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? match;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

function textOf(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The alert's link, when it goes to the agency or its bulletin service. */
function bulletinUrl(href: string | undefined): string | undefined {
  if (!href) return undefined;
  // Editors paste links with a trailing zero-width space, which breaks them.
  const cleaned = decodeEntities(href).replace(/[\u200b-\u200d\ufeff]/g, "").trim();
  try {
    const url = new URL(cleaned, ALERTS_PAGE);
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

/** The days a headline names ("12/14 …", "12/24 - 1/1 …"), which never carry a
 *  year: the first date is the one nearest `today`. Null when it names none. */
export function alertDates(
  title: string,
  today: string,
): Pick<FerryAlert, "startDate" | "endDate"> | null {
  const year = Number(today.slice(0, 4));
  const named = [...title.matchAll(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g)]
    .map(([, month, day]) => [Number(month), Number(day)] as const)
    .filter(([month, day]) => dateKey(2024, month, day) !== null);
  if (named.length === 0) return null;

  const daysAway = (key: string) => Math.abs(Date.parse(key) - Date.parse(today));
  const [startDate] = [year - 1, year, year + 1]
    .map((y) => dateKey(y, ...named[0]))
    .filter((key): key is string => key !== null)
    .sort((a, b) => daysAway(a) - daysAway(b));
  if (!startDate) return null;
  if (/until further notice|\bbegin|\bstart|\beffective\b/i.test(title)) {
    return { startDate, endDate: null };
  }

  const startYear = Number(startDate.slice(0, 4));
  const last = named[named.length - 1];
  const sameYear = dateKey(startYear, ...last);
  const endDate =
    sameYear && sameYear >= startDate ? sameYear : dateKey(startYear + 1, ...last);
  return { startDate, endDate: endDate ?? startDate };
}

/** The page repeats alerts for the agency's other ferries under Larkspur. */
function isForAnotherRoute(title: string): boolean {
  return (
    /\b(angel island|tib|tiburon|saus|sausalito|oracle park|chase center)\b/i.test(title) &&
    !/\blark/i.test(title)
  );
}

/** The dated alerts under "Larkspur Ferry". Throws when that section is gone, so
 *  a redesign of the page fails loudly instead of reading as "no alerts". */
export function parseFerryAlerts(html: string, today: string): FerryAlert[] {
  const section = html
    .split(/<div class="service-name">/)
    .slice(1)
    .find((part) => textOf(part.slice(0, part.indexOf("</div>"))) === "Larkspur Ferry");
  if (!section) throw new Error("No Larkspur Ferry section on the alerts page");

  return section
    .split(/<div class="alert-item">/)
    .slice(1)
    .flatMap((part) => {
      const item = part.slice(0, part.indexOf("</div>"));
      const title = textOf(item.match(/<b>([\s\S]*?)<\/b>/)?.[1] ?? "");
      const dates = alertDates(title, today);
      if (!dates || isForAnotherRoute(title)) return [];
      const url = bulletinUrl(item.match(/<a\s[^>]*href="([^"]*)"/)?.[1]);
      return [{ id: `${dates.startDate} ${title}`, title, ...dates, url }];
    });
}

export async function getFerryAlerts(origin: string): Promise<FerryAlertsResponse> {
  const cache = edgeCache();
  const key = new Request(`${origin}/__feed-cache/ferry-alerts`);
  const cached = await cache.match(key).catch(() => undefined);
  if (cached) return (await cached.json()) as FerryAlertsResponse;

  const res = await fetch(ALERTS_PAGE, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Golden Gate alerts page responded ${res.status}`);
  const body = { alerts: parseFerryAlerts(await res.text(), agencyDateKey(new Date())) };
  await cache
    .put(key, Response.json(body, { headers: { "cache-control": `max-age=${CACHE_SECONDS}` } }))
    .catch(() => {});
  return body;
}

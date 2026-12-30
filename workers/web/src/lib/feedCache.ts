/**
 * Upstream feeds cached in **Cloudflare's edge Cache API** (`caches.default`).
 *
 * Cache choice: the Cache API is free with **no per-day write limit**. It
 * replaced Workers KV, whose free-tier 1,000-writes/day cap was far too low for
 * a write-on-every-refresh cache and took the live feeds down. Unlike KV it
 * caches per-colo rather than globally, but traffic here sits on ~one Bay Area
 * colo, so an upstream sees ~one fetch per feed per freshness window — within
 * 511's budget. The cache is best-effort: a write failure degrades to a direct
 * fetch, and an upstream hiccup serves the last-known-good feed (never a hard error).
 */

/** Typed locally + resolved via globalThis to avoid a
 *  `@cloudflare/workers-types` dependency. */
interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}
function edgeCache(): EdgeCache {
  return (globalThis as unknown as { caches: { default: EdgeCache } }).caches
    .default;
}

/** Header recording when an entry was fetched, so each feed's own freshness
 *  window applies on top of the backstop TTL. */
const FETCHED_AT_HEADER = "x-feed-fetched-at";
/** Header recording the earliest time to re-attempt the upstream after a failed
 *  refresh. Kept separate from the fetch timestamp so serving stale doesn't
 *  rewrite the feed's real age. */
const RETRY_AFTER_HEADER = "x-feed-retry-after";
/** After a failed refresh, keep serving the last-known-good feed for this long,
 *  so an outage doesn't make every poll re-fetch and wait the upstream timeout. */
const STALE_RETRY_BACKOFF_MS = 30_000;
/** Cache-key host for callers without an inbound request (the DO). Must be
 *  within the Worker's zone for `Cache.put` to persist. */
const DEFAULT_CACHE_ORIGIN = "https://smarttraintrip.com";

/** Best-effort cache write — must NEVER break the response. A fatal cache write
 *  is what turned the KV write-limit into a full outage. */
async function cachePut(cache: EdgeCache, key: Request, response: Response): Promise<void> {
  try {
    await cache.put(key, response);
  } catch {
    /* ignore — degrade to direct fetches */
  }
}

export interface CachedFeedOptions {
  /** Cache key, unique per feed. */
  name: string;
  /** How long an entry is served without asking the upstream again. */
  freshnessMs: number;
  /** How long an entry stays available as the fallback when a refresh fails — a
   *  hard backstop so the cache can't serve indefinitely-stale data. */
  backstopSeconds: number;
  /** The inbound request's origin, when there is one. */
  origin?: string;
  /** Fetch AND validate: whatever this returns is kept as last-known-good. */
  load: () => Promise<Uint8Array>;
}

/** `load`'s bytes, refreshed once per freshness window. A failed refresh serves
 *  the last-known-good bytes and backs off; it throws only with none cached. */
export async function cachedFeed({
  name,
  freshnessMs,
  backstopSeconds,
  origin = DEFAULT_CACHE_ORIGIN,
  load,
}: CachedFeedOptions): Promise<Uint8Array> {
  const cache = edgeCache();
  const key = new Request(`${origin}/__feed-cache/${name}`);
  const entry = (bytes: Uint8Array, fetchedAt: number, retryAfter = 0) =>
    new Response(bytes, {
      headers: {
        [FETCHED_AT_HEADER]: String(fetchedAt),
        [RETRY_AFTER_HEADER]: String(retryAfter),
        "cache-control": `max-age=${backstopSeconds}`,
      },
    });

  const cached = await cache.match(key).catch(() => undefined);
  const cachedBytes = cached ? new Uint8Array(await cached.arrayBuffer()) : null;
  const fetchedAt = Number(cached?.headers.get(FETCHED_AT_HEADER)) || 0;
  const retryAfter = Number(cached?.headers.get(RETRY_AFTER_HEADER)) || 0;

  if (cachedBytes && (Date.now() - fetchedAt < freshnessMs || Date.now() < retryAfter)) {
    return cachedBytes;
  }

  let bytes: Uint8Array;
  try {
    bytes = await load();
  } catch (err) {
    if (!cachedBytes) throw err;
    console.warn(`[feed] ${name} refresh failed, serving stale: ${String(err)}`);
    await cachePut(cache, key, entry(cachedBytes, fetchedAt, Date.now() + STALE_RETRY_BACKOFF_MS));
    return cachedBytes;
  }

  await cachePut(cache, key, entry(bytes, Date.now()));
  return bytes;
}

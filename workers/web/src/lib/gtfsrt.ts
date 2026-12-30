/**
 * Native GTFS-RT feed access for the Worker — fetch 511, decode the protobuf,
 * normalize, cached at the edge (see ./feedCache.ts). The decode (`decodeFeed`)
 * and normalize (`normalizeTripUpdates`) are the pure shared code in `shared/`;
 * only the fetch + cache are Workers-specific.
 */
import {
  decodeFeed,
  getTranslation,
  transit_realtime,
  VEHICLE_STOP_STATUS,
} from "../../../../shared/gtfsrt.js";
import {
  normalizeTripUpdates,
  TRIPUPDATES_FRESHNESS_MS,
  type NormalizedTripUpdate,
} from "../../../../shared/tripUpdatesFeed.js";
import { cachedFeed } from "./feedCache.js";
import type { transit_realtime as GtfsRealtime } from "gtfs-realtime-bindings";

type IFeedMessage = GtfsRealtime.IFeedMessage;
type IFeedEntity = GtfsRealtime.IFeedEntity;

export type GtfsFeed = "tripupdates" | "vehiclepositions" | "servicealerts";

export interface GtfsRtEnv {
  TRANSIT_511_API_KEY?: string;
}

const BASE = "http://api.511.org/transit";
/** Abort a stalled 511 fetch (it can hang ~60s before a 504). */
const UPSTREAM_TIMEOUT_MS = 10_000;
const CACHE_BACKSTOP_SECONDS = 300;

async function fetch511(apiKey: string, feed: GtfsFeed): Promise<Uint8Array> {
  const res = await fetch(`${BASE}/${feed}?api_key=${apiKey}&agency=SA`, {
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`511 ${feed} responded ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Raw GTFS-RT protobuf bytes for a feed, cached to ~one 511 fetch per
 *  freshness window. */
export async function getFeedBytes(
  env: GtfsRtEnv,
  feed: GtfsFeed,
  freshnessMs: number,
  cacheOrigin?: string,
): Promise<Uint8Array> {
  return cachedFeed({
    name: feed,
    freshnessMs,
    backstopSeconds: CACHE_BACKSTOP_SECONDS,
    origin: cacheOrigin,
    load: async () => {
      if (!env.TRANSIT_511_API_KEY) throw new Error("Missing TRANSIT_511_API_KEY");
      const bytes = await fetch511(env.TRANSIT_511_API_KEY, feed);
      // 511 can answer HTTP 200 with a truncated/corrupt body or an HTML error
      // page; caching those as last-known-good would make every downstream
      // decode throw for the whole freshness window (realtime + Live Activities
      // go dark even though 511 is recoverable).
      decodeFeed(bytes);
      return bytes;
    },
  });
}

/** Normalized trip-updates — the exact shape the client and the DO consume. */
export async function getTripUpdates(
  env: GtfsRtEnv,
  cacheOrigin?: string,
): Promise<{ timestamp: number; updates: NormalizedTripUpdate[] }> {
  const bytes = await getFeedBytes(env, "tripupdates", TRIPUPDATES_FRESHNESS_MS, cacheOrigin);
  return normalizeTripUpdates(decodeFeed(bytes));
}

const VEHICLEPOSITIONS_FRESHNESS_MS = 15_000;
const SERVICEALERTS_FRESHNESS_MS = 300_000;

/** Normalized vehicle positions — the exact shape the client consumes. */
function normalizeVehiclePositions(feed: IFeedMessage): {
  timestamp: number;
  vehicles: unknown[];
} {
  const feedTimestamp = Number(feed.header?.timestamp ?? 0);
  const vehicles = (feed.entity ?? [])
    .filter(
      (e): e is IFeedEntity & { vehicle: GtfsRealtime.IVehiclePosition } =>
        e.vehicle != null,
    )
    .map((entity) => {
      const v = entity.vehicle;
      const vehicleId = v.vehicle?.id ?? entity.id ?? "";
      const currentStatusNum = v.currentStatus ?? undefined;
      return {
        vehicleId,
        vehicleLabel: v.vehicle?.label ?? vehicleId,
        trip: v.trip
          ? {
              tripId: v.trip.tripId ?? "",
              startTime: v.trip.startTime ?? "",
              startDate: v.trip.startDate ?? "",
              routeId: v.trip.routeId ?? "",
              directionId: v.trip.directionId ?? 0,
            }
          : undefined,
        position: {
          latitude: v.position?.latitude ?? 0,
          longitude: v.position?.longitude ?? 0,
          bearing: v.position?.bearing != null ? v.position.bearing : undefined,
          speed: v.position?.speed != null ? v.position.speed : undefined,
        },
        currentStopSequence: v.currentStopSequence ?? undefined,
        currentStatus:
          currentStatusNum != null
            ? VEHICLE_STOP_STATUS[currentStatusNum] ?? "IN_TRANSIT_TO"
            : undefined,
        stopId: v.stopId ?? undefined,
        timestamp: v.timestamp != null ? Number(v.timestamp) : undefined,
      };
    });
  return { timestamp: feedTimestamp, vehicles };
}

export async function getVehiclePositions(env: GtfsRtEnv, cacheOrigin?: string) {
  const bytes = await getFeedBytes(env, "vehiclepositions", VEHICLEPOSITIONS_FRESHNESS_MS, cacheOrigin);
  return normalizeVehiclePositions(decodeFeed(bytes));
}

const { Alert } = transit_realtime;
const mapEffect = (e?: number | null): string =>
  e == null ? "UNKNOWN_EFFECT" : Alert.Effect[e] ?? "UNKNOWN_EFFECT";
const mapCause = (c?: number | null): string =>
  c == null ? "UNKNOWN_CAUSE" : Alert.Cause[c] ?? "UNKNOWN_CAUSE";

/** Normalized service alerts — the exact shape the client consumes. */
function normalizeServiceAlerts(feed: IFeedMessage): {
  timestamp: number;
  alerts: unknown[];
} {
  const timestamp = Number(feed.header?.timestamp ?? 0);
  const alerts = (feed.entity ?? [])
    .filter(
      (e): e is IFeedEntity & { alert: GtfsRealtime.IAlert } => e.alert != null,
    )
    .map((entity) => {
      const alert = entity.alert;
      return {
        id: entity.id,
        activePeriods: (alert.activePeriod ?? []).map((p) => ({
          start: p.start ? Number(p.start) : undefined,
          end: p.end ? Number(p.end) : undefined,
        })),
        informedEntities: (alert.informedEntity ?? []).map((i) => ({
          agencyId: i.agencyId ?? undefined,
          routeId: i.routeId ?? undefined,
          tripId: i.trip?.tripId ?? undefined,
          stopId: i.stopId ?? undefined,
        })),
        cause: mapCause(alert.cause),
        effect: mapEffect(alert.effect),
        headerText: getTranslation(alert.headerText),
        descriptionText: getTranslation(alert.descriptionText),
        url: getTranslation(alert.url) || undefined,
      };
    });
  return { timestamp, alerts };
}

export async function getServiceAlerts(env: GtfsRtEnv, cacheOrigin?: string) {
  const bytes = await getFeedBytes(env, "servicealerts", SERVICEALERTS_FRESHNESS_MS, cacheOrigin);
  return normalizeServiceAlerts(decodeFeed(bytes));
}

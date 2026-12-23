// `calendars` tells the Worker this build reads `serviceCalendars`; app requests
// without it get holidays rewritten for 1.17.0 and older.
const DEFAULT_SCHEDULE_URL = "/data/schedules.json?calendars=1";

export function readOptionalEnvString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export const isDev = import.meta.env.DEV;

/**
 * Base URL for API calls. Defaults to "" (relative) for web deployments.
 * Set VITE_API_BASE_URL to the production API base (https://smarttraintrip.com)
 * for native Capacitor builds so /api/gtfsrt/* calls resolve correctly from
 * file:// origins.
 */
export const apiBaseUrl =
  readOptionalEnvString(import.meta.env.VITE_API_BASE_URL) ?? "";

export const scheduleUrl =
  readOptionalEnvString(import.meta.env.VITE_SCHEDULE_URL) ??
  `${apiBaseUrl}${DEFAULT_SCHEDULE_URL}`;

export const mapboxToken =
  readOptionalEnvString(import.meta.env.VITE_MAPBOX_TOKEN) ?? "";

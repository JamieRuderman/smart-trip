import { matchPath } from "react-router-dom";
import { PRIVACY_PATH, STATION_LIST_PATH, SUPPORT_PATH } from "@/lib/infoPages";
import { PLACE_PATH } from "@/lib/places";
import { MAP_DIAGRAM_PATH, MAP_PATH } from "@/lib/mapPages";
import { SHARED_TRIP_PATH } from "@/lib/sharedTrip";
import { historyIndex, TRIP_VIEW_PATH } from "@/lib/tripView";

/** The page a sub page's back button goes up to. Anything not listed sits under home. */
export function parentPath(pathname: string): string {
  if (matchPath(PRIVACY_PATH, pathname)) return SUPPORT_PATH;
  if (matchPath(PLACE_PATH, pathname)) return STATION_LIST_PATH;
  return "/";
}

/** Pages that get riders back from the pages they open, ahead of the sitemap parent. */
const OPENER_PATHS = [TRIP_VIEW_PATH, SHARED_TRIP_PATH, MAP_PATH, MAP_DIAGRAM_PATH];

// Session storage, like history.state's idx, survives a reload; module memory alone didn't.
const STORAGE_KEY = "history-paths";

function loadPaths(): Map<number, string> {
  try {
    return new Map(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]"));
  } catch {
    return new Map();
  }
}

const pathsByIndex = loadPaths();

/** Remembers which path each history entry holds, so going up can pop back to the parent. */
export function recordHistoryPath(pathname: string): void {
  const index = historyIndex();
  for (const key of pathsByIndex.keys()) if (key > index) pathsByIndex.delete(key);
  pathsByIndex.set(index, pathname.replace(/(.)\/+$/, "$1"));
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...pathsByIndex]));
  } catch {
    // Storage blocked: going up still works until the next reload.
  }
}

/** How many entries back `pathname` sits in this session's history, or null if it isn't below. */
function stepsBackTo(pathname: string): number | null {
  const current = historyIndex();
  for (let index = current - 1; index >= 0; index--) {
    if (pathsByIndex.get(index) === pathname) return current - index;
  }
  return null;
}

/**
 * Where going up from `pathname` leads: the trip or map page directly below that opened it,
 * else the sitemap parent. `steps` is how far back that entry sits, or null when it isn't in history.
 */
export function upTarget(pathname: string): { path: string; steps: number | null } {
  const opener = pathsByIndex.get(historyIndex() - 1);
  if (opener && opener !== pathname && OPENER_PATHS.some((path) => matchPath(path, opener))) {
    return { path: opener, steps: 1 };
  }
  const parent = parentPath(pathname);
  return { path: parent, steps: stepsBackTo(parent) };
}

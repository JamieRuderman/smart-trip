import { matchPath } from "react-router-dom";
import { PRIVACY_PATH, STATION_LIST_PATH, SUPPORT_PATH } from "@/lib/infoPages";
import { PLACE_PATH } from "@/lib/places";
import { historyIndex } from "@/lib/tripView";

/** The page a sub page's back button goes up to. Anything not listed sits under home. */
export function parentPath(pathname: string): string {
  if (matchPath(PRIVACY_PATH, pathname)) return SUPPORT_PATH;
  if (matchPath(PLACE_PATH, pathname)) return STATION_LIST_PATH;
  return "/";
}

const pathsByIndex = new Map<number, string>();

/** Remembers which path each history entry holds, so going up can pop back to the parent. */
export function recordHistoryPath(pathname: string): void {
  const index = historyIndex();
  for (const key of pathsByIndex.keys()) if (key > index) pathsByIndex.delete(key);
  pathsByIndex.set(index, pathname);
}

/** How many entries back `pathname` sits in this session's history, or null if it isn't below. */
export function stepsBackTo(pathname: string): number | null {
  const current = historyIndex();
  for (let index = current - 1; index >= 0; index--) {
    if (pathsByIndex.get(index) === pathname) return current - index;
  }
  return null;
}

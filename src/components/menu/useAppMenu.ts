import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

export const MENU_VIEWS = ["root", "pay", "tips", "stations", "settings", "about"] as const;
export type MenuView = (typeof MENU_VIEWS)[number];

const MENU_PARAM = "menu";

export interface MenuHistoryState {
  menuPushed?: boolean;
}

export function menuViewFromSearch(search: string): MenuView | null {
  const value = new URLSearchParams(search).get(MENU_PARAM);
  return MENU_VIEWS.find((view) => view === value) ?? null;
}

export function searchWithMenu(search: string, view: MenuView | null): string {
  const params = new URLSearchParams(search);
  if (view) params.set(MENU_PARAM, view);
  else params.delete(MENU_PARAM);
  const next = params.toString();
  return next ? `?${next}` : "";
}

/** Opens the menu as a history entry, so the system Back button closes it. */
export function useOpenMenu(): (view: MenuView) => void {
  const navigate = useNavigate();
  return useCallback(
    (view: MenuView) => {
      const state: MenuHistoryState = { menuPushed: true };
      navigate({ search: searchWithMenu(window.location.search, view) }, { state });
    },
    [navigate],
  );
}

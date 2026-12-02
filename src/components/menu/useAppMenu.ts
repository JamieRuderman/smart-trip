import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

const MENU_PARAM = "menu";

export interface MenuHistoryState {
  menuPushed?: boolean;
}

export function isMenuOpen(search: string): boolean {
  return new URLSearchParams(search).has(MENU_PARAM);
}

export function searchWithMenu(search: string, open: boolean): string {
  const params = new URLSearchParams(search);
  if (open) params.set(MENU_PARAM, "1");
  else params.delete(MENU_PARAM);
  const next = params.toString();
  return next ? `?${next}` : "";
}

/** Opens the menu as a history entry, so the system Back button closes it. */
export function useOpenMenu(): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    const state: MenuHistoryState = { menuPushed: true };
    navigate({ search: searchWithMenu(window.location.search, true) }, { state });
  }, [navigate]);
}

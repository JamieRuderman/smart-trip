import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Info,
  Lightbulb,
  MapPin,
  Settings,
  Ticket,
  X,
  type LucideIcon,
} from "lucide-react";
import { AppSheet } from "@/components/ui/app-sheet";
import { Button } from "@/components/ui/button";
import { FareSelect } from "@/components/FareSelect";
import { LinkRow } from "@/components/info/infoParts";
import {
  ABOUT_PATH,
  SETTINGS_PATH,
  STATION_LIST_PATH,
  TICKETS_PATH,
  TIPS_PATH,
} from "@/lib/infoPages";
import {
  isMenuOpen,
  searchWithMenu,
  type MenuHistoryState,
} from "./useAppMenu";

const ITEMS: { path: string; labelKey: string; icon: LucideIcon }[] = [
  { path: TICKETS_PATH, labelKey: "menu.tickets", icon: Ticket },
  { path: STATION_LIST_PATH, labelKey: "menu.stations", icon: MapPin },
  { path: TIPS_PATH, labelKey: "menu.tips", icon: Lightbulb },
  { path: SETTINGS_PATH, labelKey: "menu.settings", icon: Settings },
  { path: ABOUT_PATH, labelKey: "menu.about", icon: Info },
];

/** The home screen menu, open while the URL has `?menu`. */
export function AppMenuSheet() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const open = isMenuOpen(location.search);

  const closedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    closedKeyRef.current = null;
  }, [location.key]);

  const menuPushed = (location.state as MenuHistoryState | null)?.menuPushed;

  const openPage = (path: string) => {
    const search = searchWithMenu(location.search, false);
    // Replace the menu's entry so Back from the page lands on home with the menu closed.
    if (menuPushed) navigate({ pathname: path, search }, { replace: true });
    else {
      navigate({ search }, { replace: true });
      navigate({ pathname: path, search });
    }
  };

  const close = () => {
    // A second tap before the popstate lands would pop past the home page.
    if (closedKeyRef.current === location.key) return;
    closedKeyRef.current = location.key;
    if (menuPushed) navigate(-1);
    else
      navigate(
        { search: searchWithMenu(location.search, false) },
        { replace: true }
      );
  };

  return (
    <AppSheet isOpen={open} onClose={close} ariaLabel={t("menu.title")}>
      <div
        data-sheet-scroll-area="true"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-2 pb-5 md:pt-5"
      >
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <FareSelect />
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={close}
            className="-mr-2 mt-2 shrink-0 rounded-full text-muted-foreground [&_svg]:size-5"
            aria-label={t("menu.close")}
          >
            <X />
          </Button>
        </div>
        <ul className="mt-3 -mx-5 divide-y divide-border border-y border-border">
          {ITEMS.map(({ path, labelKey, icon: Icon }) => (
            <LinkRow
              key={path}
              onClick={() => openPage(path)}
              leading={
                <Icon
                  className="h-5 w-5 text-primary shrink-0"
                  aria-hidden="true"
                />
              }
              label={t(labelKey)}
            />
          ))}
        </ul>
      </div>
    </AppSheet>
  );
}

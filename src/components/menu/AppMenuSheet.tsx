import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ChevronLeft,
  CreditCard,
  Info,
  Lightbulb,
  MapPin,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import { AppSheet } from "@/components/ui/app-sheet";
import { Button } from "@/components/ui/button";
import type { Station } from "@/data/generated/stations.generated";
import { placePath } from "@/lib/places";
import { cn } from "@/lib/utils";
import { HowToPay } from "./HowToPay";
import { RidingTips } from "./RidingTips";
import { StationsMenu } from "./StationsMenu";
import { SettingsMenu } from "./SettingsMenu";
import { AboutMenu } from "./AboutMenu";
import { MenuList, MenuRow } from "./menuParts";
import {
  menuViewFromSearch,
  searchWithMenu,
  type MenuHistoryState,
  type MenuView,
} from "./useAppMenu";

const SECTIONS: { view: Exclude<MenuView, "root">; icon: LucideIcon; featured?: boolean }[] = [
  { view: "pay", icon: CreditCard, featured: true },
  { view: "tips", icon: Lightbulb },
  { view: "stations", icon: MapPin },
  { view: "settings", icon: Settings },
  { view: "about", icon: Info },
];

/** The home screen menu, open while the URL has `?menu=<view>`. */
export function AppMenuSheet() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const scrollRef = useRef<HTMLDivElement>(null);

  const openView = menuViewFromSearch(location.search);
  const closedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    closedKeyRef.current = null;
  }, [location.key]);
  // Keeps the last view on screen while the sheet slides closed.
  const lastViewRef = useRef<MenuView>("root");
  if (openView) lastViewRef.current = openView;
  const view = lastViewRef.current;

  useLayoutEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, [view]);

  const showView = (next: MenuView) =>
    navigate(
      { search: searchWithMenu(location.search, next) },
      { replace: true, state: location.state },
    );

  const close = () => {
    // A second tap before the popstate lands would pop past the home page.
    if (closedKeyRef.current === location.key) return;
    closedKeyRef.current = location.key;
    if ((location.state as MenuHistoryState | null)?.menuPushed) navigate(-1);
    else navigate({ search: searchWithMenu(location.search, null) }, { replace: true });
  };

  const openStation = (station: Station) =>
    navigate({ pathname: placePath(station), search: searchWithMenu(location.search, null) });

  const title = view === "root" ? t("menu.title") : t(`menu.${view}.title`);

  return (
    <AppSheet isOpen={openView !== null} onClose={close} ariaLabel={title}>
      <div className="flex items-center gap-1 px-2 pb-2 pt-1 md:pt-3 shrink-0 border-b border-border">
        {view === "root" ? (
          <span className="w-10" aria-hidden="true" />
        ) : (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => showView("root")}
            className="rounded-full text-primary [&_svg]:size-5"
            aria-label={t("menu.back")}
          >
            <ChevronLeft />
          </Button>
        )}
        <h2 className="flex-1 text-center text-lg font-semibold text-foreground">{title}</h2>
        <Button
          variant="ghost"
          size="icon"
          onClick={close}
          className="rounded-full text-muted-foreground [&_svg]:size-5"
          aria-label={t("menu.close")}
        >
          <X />
        </Button>
      </div>

      <div
        ref={scrollRef}
        data-sheet-scroll-area="true"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 md:px-6"
      >
        {view === "root" && (
          <MenuList>
            {SECTIONS.map(({ view: section, icon: Icon, featured }) => (
              <MenuRow
                key={section}
                onClick={() => showView(section)}
                leading={
                  <span
                    className={cn(
                      "h-10 w-10 shrink-0 rounded-full flex items-center justify-center",
                      featured ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                }
                label={t(`menu.${section}.title`)}
                detail={t(`menu.${section}.summary`)}
              />
            ))}
          </MenuList>
        )}
        {view === "pay" && <HowToPay />}
        {view === "tips" && <RidingTips />}
        {view === "stations" && <StationsMenu onSelect={openStation} />}
        {view === "settings" && <SettingsMenu />}
        {view === "about" && <AboutMenu />}
      </div>
    </AppSheet>
  );
}

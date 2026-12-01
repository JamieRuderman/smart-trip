import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Info,
  Lightbulb,
  MapPin,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import { AppSheet } from "@/components/ui/app-sheet";
import { cn } from "@/lib/utils";
import { HowToPay } from "./HowToPay";
import { RidingTips } from "./RidingTips";
import { StationsMenu } from "./StationsMenu";
import { SettingsMenu } from "./SettingsMenu";
import { AboutMenu } from "./AboutMenu";
import type { MenuView } from "./menuView";

const SECTIONS: { view: Exclude<MenuView, "root">; icon: LucideIcon }[] = [
  { view: "pay", icon: CreditCard },
  { view: "tips", icon: Lightbulb },
  { view: "stations", icon: MapPin },
  { view: "settings", icon: Settings },
  { view: "about", icon: Info },
];

interface AppMenuSheetProps {
  isOpen: boolean;
  view: MenuView;
  onViewChange: (view: MenuView) => void;
  onClose: () => void;
}

export function AppMenuSheet({ isOpen, view, onViewChange, onClose }: AppMenuSheetProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, [view]);

  const title = view === "root" ? t("menu.title") : t(`menu.${view}.title`);

  return (
    <AppSheet isOpen={isOpen} onClose={onClose} ariaLabel={title}>
      <div className="flex items-center gap-1 px-2 pb-2 pt-1 md:pt-3 shrink-0 border-b border-border">
        {view === "root" ? (
          <span className="w-10" aria-hidden="true" />
        ) : (
          <button
            type="button"
            onClick={() => onViewChange("root")}
            className="h-10 w-10 flex items-center justify-center rounded-full text-primary hover:bg-muted"
            aria-label={t("menu.back")}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
        <h2 className="flex-1 text-center text-lg font-semibold text-foreground">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="h-10 w-10 flex items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          aria-label={t("menu.close")}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div
        ref={scrollRef}
        data-sheet-scroll-area="true"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 md:px-6"
      >
        {view === "root" && (
          <ul className="space-y-1">
            {SECTIONS.map(({ view: section, icon: Icon }) => (
              <li key={section}>
                <button
                  type="button"
                  onClick={() => onViewChange(section)}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-muted transition-colors"
                >
                  <span
                    className={cn(
                      "h-10 w-10 shrink-0 rounded-full flex items-center justify-center",
                      section === "pay"
                        ? "bg-primary text-primary-foreground"
                        : "bg-primary/10 text-primary",
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-medium text-foreground">
                      {t(`menu.${section}.title`)}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {t(`menu.${section}.summary`)}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {view === "pay" && <HowToPay />}
        {view === "tips" && <RidingTips />}
        {view === "stations" && <StationsMenu onNavigate={onClose} />}
        {view === "settings" && <SettingsMenu />}
        {view === "about" && <AboutMenu />}
      </div>
    </AppSheet>
  );
}

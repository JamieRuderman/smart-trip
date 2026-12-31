import { Fragment, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Github,
  Languages,
  LifeBuoy,
  Lightbulb,
  MapPin,
  Monitor,
  Moon,
  Star,
  Sun,
  Ticket,
  X,
  type LucideIcon,
} from "lucide-react";
import { AppSheet } from "@/components/ui/app-sheet";
import { Button } from "@/components/ui/button";
import { FareSelect } from "@/components/FareSelect";
import { LinkRow } from "@/components/info/infoParts";
import { useTheme, type Theme } from "@/components/theme-context";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  FEEDBACK_ISSUES_URL,
  STATION_LIST_PATH,
  SUPPORT_PATH,
  TICKETS_PATH,
  TIPS_PATH,
} from "@/lib/infoPages";
import {
  currentLanguageChoice,
  setLanguageChoice,
  type LanguageChoice,
} from "@/lib/languagePreference";
import { markReviewAsked, storeReviewUrl } from "@/lib/reviewPrompt";
import {
  isMenuOpen,
  searchWithMenu,
  type MenuHistoryState,
} from "./useAppMenu";

interface Item {
  labelKey: string;
  icon: LucideIcon;
  path?: string;
  href?: string;
  onClick?: () => void;
}

const REVIEW_URL = storeReviewUrl();

const GROUPS: Item[][] = [
  [
    { path: TICKETS_PATH, labelKey: "menu.tickets", icon: Ticket },
    { path: STATION_LIST_PATH, labelKey: "menu.stations", icon: MapPin },
    { path: TIPS_PATH, labelKey: "tips.title", icon: Lightbulb },
  ],
  [
    { path: SUPPORT_PATH, labelKey: "support.title", icon: LifeBuoy },
    { href: FEEDBACK_ISSUES_URL, labelKey: "support.suggest", icon: Github },
    ...(REVIEW_URL
      ? [{ href: REVIEW_URL, labelKey: "menu.rate", icon: Star, onClick: () => markReviewAsked() }]
      : []),
  ],
];

const THEME_ICONS: Record<Theme, LucideIcon> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

function ChoiceRow<T extends string>({
  icon: Icon,
  label,
  value,
  choices,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  value: T;
  choices: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-3 px-5 py-1.5">
      <Icon className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0 truncate text-base font-medium text-foreground">
        {label}
      </span>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid w-52 shrink-0 grid-cols-3 rounded-lg bg-muted p-1"
      >
        {choices.map((choice) => {
          const selected = choice.value === value;
          return (
            <button
              key={choice.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(choice.value)}
              className={cn(
                "rounded-md px-1 py-1.5 text-sm font-medium transition-colors",
                selected
                  ? "bg-card text-foreground shadow-sm dark:bg-white/15"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Preferences() {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [language, setLanguage] = useState(() => currentLanguageChoice(i18n));

  return (
    <div className="-mx-5">
      <ChoiceRow<LanguageChoice>
        icon={Languages}
        label={t("settings.language")}
        value={language}
        onChange={(choice) => {
          setLanguage(choice);
          void setLanguageChoice(i18n, choice);
        }}
        choices={[
          { value: "system", label: t("language.system") },
          { value: "en", label: t("language.english") },
          { value: "es", label: t("language.spanish") },
        ]}
      />
      <ChoiceRow<Theme>
        icon={THEME_ICONS[theme] ?? Monitor}
        label={t("settings.theme")}
        value={theme}
        onChange={setTheme}
        choices={[
          { value: "system", label: t("theme.system") },
          { value: "light", label: t("theme.light") },
          { value: "dark", label: t("theme.dark") },
        ]}
      />
    </div>
  );
}

/** The app menu, open on any route while the URL has `?menu`. */
export function AppMenuSheet() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const open = isMenuOpen(location.search);
  const isMobile = useIsMobile();

  const closedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    closedKeyRef.current = null;
  }, [location.key]);

  const menuPushed = (location.state as MenuHistoryState | null)?.menuPushed;

  const openPage = (path: string) => {
    if (path === location.pathname) return close();
    const search = searchWithMenu(location.search, false);
    // Replace the menu's entry so Back from the page lands on the previous page with the menu closed.
    if (menuPushed) navigate({ pathname: path, search }, { replace: true });
    else {
      navigate({ search }, { replace: true });
      navigate({ pathname: path, search });
    }
  };

  const close = () => {
    // A second tap before the popstate lands would pop past the page under the menu.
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
          {!isMobile && (
            <Button
              variant="ghost"
              size="icon"
              onClick={close}
              className="-mr-2 mt-2 shrink-0 rounded-full text-muted-foreground [&_svg]:size-5"
              aria-label={t("menu.close")}
            >
              <X />
            </Button>
          )}
        </div>
        {GROUPS.map((items, index) => (
          <Fragment key={index}>
            {index > 0 && <hr className="my-2 border-border/60" />}
            <ul className={cn("-mx-5", index === 0 && "mt-2")}>
              {items.map(({ path, href, onClick, labelKey, icon: Icon }) => (
                <LinkRow
                  key={labelKey}
                  href={href}
                  onClick={path ? () => openPage(path) : onClick}
                  className="min-h-11 py-2"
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
          </Fragment>
        ))}
        <hr className="my-2 border-border/60" />
        <Preferences />
      </div>
    </AppSheet>
  );
}

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type Theme } from "@/components/theme-context";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import {
  currentLanguageChoice,
  setLanguageChoice,
  type LanguageChoice,
} from "@/lib/languagePreference";
import type { FareType } from "@/types/smartSchedule";
import { ChoiceGroup } from "./menuParts";

const FARE_LABEL_KEYS: Record<FareType, string> = {
  adult: "fare.adult",
  youth: "fare.youth",
  senior: "fare.senior",
  disabled: "fare.disabled",
  "clipper-start": "fare.clipperStart",
};

export function SettingsMenu() {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { preferences, updateSelectedFareType } = useUserPreferences();
  const [language, setLanguage] = useState(() => currentLanguageChoice(i18n));

  return (
    <div className="space-y-6">
      <ChoiceGroup<LanguageChoice>
        label={t("menu.settings.language")}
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
      <ChoiceGroup<Theme>
        label={t("menu.settings.theme")}
        value={theme}
        onChange={setTheme}
        choices={[
          { value: "system", label: t("theme.system"), icon: Monitor },
          { value: "light", label: t("theme.light"), icon: Sun },
          { value: "dark", label: t("theme.dark"), icon: Moon },
        ]}
      />
      <div className="space-y-1">
        <ChoiceGroup<FareType>
          label={t("menu.settings.fare")}
          value={preferences.selectedFareType}
          onChange={updateSelectedFareType}
          columns={1}
          choices={(Object.keys(FARE_LABEL_KEYS) as FareType[]).map((fareType) => ({
            value: fareType,
            label: t(FARE_LABEL_KEYS[fareType]),
          }))}
        />
        <p className="text-xs text-muted-foreground">{t("menu.settings.fareHint")}</p>
      </div>
    </div>
  );
}

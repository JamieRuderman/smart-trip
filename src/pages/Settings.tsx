import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type Theme } from "@/components/theme-context";
import { SectionCard } from "@/components/ui/section-card";
import { FareSelect } from "@/components/FareSelect";
import { InfoPageFrame } from "@/components/info/InfoPageFrame";
import { ChoiceGroup } from "@/components/info/infoParts";
import {
  currentLanguageChoice,
  setLanguageChoice,
  type LanguageChoice,
} from "@/lib/languagePreference";

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [language, setLanguage] = useState(() => currentLanguageChoice(i18n));

  return (
    <InfoPageFrame title={t("settings.title")}>
      <SectionCard className="space-y-6 p-5">
        <ChoiceGroup<LanguageChoice>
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
        <ChoiceGroup<Theme>
          label={t("settings.theme")}
          value={theme}
          onChange={setTheme}
          choices={[
            { value: "system", label: t("theme.system"), icon: Monitor },
            { value: "light", label: t("theme.light"), icon: Sun },
            { value: "dark", label: t("theme.dark"), icon: Moon },
          ]}
        />
      </SectionCard>
      <FareSelect surface="card" />
    </InfoPageFrame>
  );
}

import type { i18n as I18n } from "i18next";
import { APP_CONSTANTS } from "@/lib/fareConstants";
import { getSystemLanguage } from "@/lib/capacitorLanguageDetector";

export type LanguageChoice = "system" | "en" | "es";

const STORAGE_KEY = APP_CONSTANTS.LANGUAGE_STORAGE_KEY;

function storedLanguage(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function currentLanguageChoice(i18n: I18n): LanguageChoice {
  if (!storedLanguage()) return "system";
  return i18n.language?.split("-")[0] === "es" ? "es" : "en";
}

export async function setLanguageChoice(i18n: I18n, choice: LanguageChoice) {
  try {
    if (choice === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Storage unavailable (private mode): the choice lasts for this visit only.
  }
  await i18n.changeLanguage(choice === "system" ? await getSystemLanguage() : choice);
}

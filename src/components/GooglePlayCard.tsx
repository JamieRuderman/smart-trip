import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Smartphone, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { TintedCard } from "@/components/ui/section-card";
import { PLAY_STORE_URL } from "@/seo/constants";
import { storePlatform } from "@/lib/storePlatform";

const DISMISS_KEY = "smart-train-google-play-dismissed";

function isAndroidBrowser(): boolean {
  return !Capacitor.isNativePlatform() && storePlatform(navigator.userAgent) === "android";
}

function isDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberDismissed() {
  try {
    localStorage.setItem(DISMISS_KEY, "1");
  } catch {
    // Storage can be unavailable (private mode); the card just reappears next visit.
  }
}

export function GooglePlayCard() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(() => isAndroidBrowser() && !isDismissed());

  if (!visible) return null;

  const dismiss = () => {
    rememberDismissed();
    setVisible(false);
  };

  return (
    <TintedCard>
      <div className="w-full px-5 py-4 md:px-6 flex items-start justify-between gap-2 text-smart-train-green">
        <div className="flex items-start gap-2.5 flex-1 min-w-0">
          <Smartphone className="h-5 w-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-sm">{t("googlePlay.title")}</div>
            <p className="text-xs mt-1 text-smart-train-green/80">{t("googlePlay.body")}</p>
            <a
              href={PLAY_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block text-sm font-semibold underline underline-offset-2"
            >
              {t("googlePlay.getIt")}
            </a>
          </div>
        </div>
        <button
          type="button"
          aria-label={t("googlePlay.dismiss")}
          onClick={dismiss}
          className="shrink-0 -mr-2 -mt-2 p-3 rounded-lg hover:bg-smart-train-green/10 active:bg-smart-train-green/20 transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    </TintedCard>
  );
}

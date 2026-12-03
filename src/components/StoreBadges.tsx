import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { storePlatform } from "@/lib/storePlatform";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/seo/constants";

export function StoreBadges({ className }: { className?: string }) {
  const { t } = useTranslation();
  const platform = storePlatform(navigator.userAgent);

  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      {platform !== "android" && (
        <a
          href={APP_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block hover:opacity-90 transition"
        >
          <img
            src="/badges/app-store-en.svg"
            alt={t("seo.cta.ios.appStore")}
            width={120}
            height={40}
            className="h-10 w-auto block"
          />
        </a>
      )}
      {platform !== "ios" && (
        <a
          href={PLAY_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block hover:opacity-90 transition"
        >
          <img
            src="/badges/google-play-en.png"
            alt={t("googlePlay.getIt")}
            width={134}
            height={40}
            className="h-10 w-auto block"
          />
        </a>
      )}
    </div>
  );
}

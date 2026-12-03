import { useTranslation } from "react-i18next";
import { storePlatform } from "@/lib/storePlatform";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/seo/constants";

const BADGES = [
  { store: "ios", href: APP_STORE_URL, src: "/badges/app-store-en.svg", altKey: "seo.cta.ios.appStore", width: 120 },
  { store: "android", href: PLAY_STORE_URL, src: "/badges/google-play-en.png", altKey: "googlePlay.getIt", width: 134 },
] as const;

export function StoreBadges() {
  const { t } = useTranslation();
  const platform = storePlatform(navigator.userAgent);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {BADGES.filter(({ store }) => platform === "desktop" || platform === store).map((badge) => (
        <a
          key={badge.store}
          href={badge.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block hover:opacity-90 transition"
        >
          <img
            src={badge.src}
            alt={t(badge.altKey)}
            width={badge.width}
            height={40}
            className="h-10 w-auto block"
          />
        </a>
      ))}
    </div>
  );
}

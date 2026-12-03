// CTA block for prerendered static SEO pages.
//
// Each page renders the iOS, Android and desktop CTAs in the HTML so search
// engines see every message, then a tiny inline script unhides the one that
// matches the visitor's user-agent. iPhone/iPad visitors get the App Store
// badge, Android visitors get the Google Play badge, and everyone else gets
// the webapp CTA with both store badges. With no JS, the desktop CTA is the
// default, which is also what crawlers will see.

import { APP_STORE_URL, PLAY_STORE_URL } from "./constants";
import { ANDROID_UA, IOS_UA } from "@/lib/storePlatform";
import { translator, type Lang } from "./i18n";

// SMART train icon SVG, mirrored from src/components/icons/TripIcon.tsx.
// Inlined as a raw HTML string because the CTA is built as a template
// literal (not React), so we can't reuse the JSX TripRow/TripIcon helpers.
const TRAIN_ICON_SVG = `<svg viewBox="0 0 512 512" fill="none" stroke="currentColor" class="inline-block h-5 w-5" aria-hidden="true"><path d="M185.985 327.015H162.647M326.015 327.015H349.353M162.647 420.368L115.97 490.383M349.353 420.368L396.03 490.383M69.2939 239.496V303.677C69.2939 369.024 120.638 420.368 185.985 420.368H326.015C391.362 420.368 442.706 369.024 442.706 303.677V239.496M69.2939 239.496V210.324C69.2939 160.806 88.9647 113.317 123.979 78.3024C135.618 66.6635 148.635 56.72 162.647 48.6308M69.2939 239.496H162.647M442.706 239.496V210.324C442.706 160.806 423.035 113.317 388.021 78.3024C376.382 66.6635 363.365 56.72 349.353 48.6308M442.706 239.496H349.353M162.647 239.496V48.6308M162.647 239.496H349.353M162.647 48.6308C190.789 32.3844 222.942 23.6174 256 23.6174C289.058 23.6174 321.212 32.3844 349.353 48.6308M349.353 239.496V48.6308" stroke-width="42.67" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

interface CtaProps {
  lang: Lang;
  /** Optional deep-link query for the desktop CTA, e.g. "from=Larkspur". */
  webappQuery?: string;
  /** Position label so primary/secondary CTAs get unique IDs for analytics. */
  position: "primary" | "secondary";
}

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * Render the CTA block HTML. Returns a raw HTML string (the prerender script
 * concatenates this into the body alongside renderToStaticMarkup output for
 * the page-specific content).
 *
 * Why a string instead of a React component: keeping the inline script and
 * the data-cta attribute pairing in one place makes the swap logic easier to
 * audit, and avoids React serialising the `hidden` attribute in ways that
 * would race the script.
 */
export function renderCta({ lang, webappQuery, position }: CtaProps): string {
  const t = translator(lang);
  const webappHref = webappQuery ? `/?${webappQuery}` : "/";

  // All styling via Tailwind utilities so the static pages match the SPA's
  // design system without needing a separate stylesheet. Tailwind picks these
  // classes up via its content scan of src/**/*.ts.
  //
  // Class string mirrors SectionCard exactly: rounded corners, bg-card, no
  // shadow, borderless on mobile, bordered at md+. Keeps CTAs visually
  // indistinguishable from schedule/fare/FAQ cards above and below.
  const blockClass =
    "my-8 p-6 rounded-[1.5rem] sm:rounded-[2rem] border-0 shadow-none md:border bg-card text-card-foreground";
  const headingClass = "text-xl font-bold mb-2";
  const subtitleClass = "text-muted-foreground mb-4";
  const buttonClass =
    "inline-flex items-center justify-center gap-2 rounded-md bg-primary px-6 py-3 font-semibold text-primary-foreground hover:opacity-90 transition no-underline";

  // Apple's and Google's badge artwork is used unmodified per their brand
  // guidelines (the Play PNG only has its transparent padding trimmed). The
  // gap-3 between badges keeps their required clear space. Both stores ship
  // English badges globally, so Spanish pages use them too.
  const badgeLinkClass =
    "inline-flex items-center gap-3 hover:opacity-90 transition no-underline";
  const badgeRowClass = "flex flex-wrap items-center gap-3";
  const appsLabelClass = "mt-6 mb-3 text-sm text-muted-foreground";
  const appIconClass = "h-11 w-11 rounded-[10px] block";
  const badgeImgClass = "h-[44px] w-auto block";

  const appStoreBadge = `<a class="${badgeLinkClass}" href="${escapeHtml(APP_STORE_URL)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(t("seo.cta.ios.appStore"))}">
      <img src="/badges/app-store-en.svg" alt="${escapeHtml(t("seo.cta.ios.appStore"))}" class="${badgeImgClass}" width="132" height="44" />
    </a>`;
  const googlePlayBadge = `<a class="${badgeLinkClass}" href="${escapeHtml(PLAY_STORE_URL)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(t("seo.cta.android.googlePlay"))}">
      <img src="/badges/google-play-en.png" alt="${escapeHtml(t("seo.cta.android.googlePlay"))}" class="${badgeImgClass}" width="148" height="44" />
    </a>`;
  const appIcon = `<img src="/apple-touch-icon.png" alt="" class="${appIconClass}" width="44" height="44" />`;

  return `<aside class="${blockClass}" data-cta-position="${position}" aria-label="${escapeHtml(t("seo.cta.aria"))}">
  <div data-cta="ios" hidden>
    <h2 class="${headingClass}">${escapeHtml(t("seo.cta.ios.title"))}</h2>
    <p class="${subtitleClass}">${escapeHtml(t("seo.cta.ios.subtitle"))}</p>
    <div class="${badgeRowClass}">
      ${appIcon}
      ${appStoreBadge}
    </div>
  </div>
  <div data-cta="android" hidden>
    <h2 class="${headingClass}">${escapeHtml(t("seo.cta.android.title"))}</h2>
    <p class="${subtitleClass}">${escapeHtml(t("seo.cta.android.subtitle"))}</p>
    <div class="${badgeRowClass}">
      ${appIcon}
      ${googlePlayBadge}
    </div>
  </div>
  <div data-cta="desktop">
    <h2 class="${headingClass}">${escapeHtml(t("seo.cta.desktop.title"))}</h2>
    <p class="${subtitleClass}">${escapeHtml(t("seo.cta.desktop.subtitle"))}</p>
    <a class="${buttonClass}" href="${escapeHtml(webappHref)}">
      ${TRAIN_ICON_SVG}
      ${escapeHtml(t("seo.cta.desktop.button"))}
    </a>
    <p class="${appsLabelClass}">${escapeHtml(t("seo.cta.desktop.apps"))}</p>
    <div class="${badgeRowClass}">
      ${appStoreBadge}
      ${googlePlayBadge}
    </div>
  </div>
</aside>`;
}

/**
 * Inline script body (minus the <script> wrapper) that swaps CTA visibility
 * based on user-agent. Kept tiny so it doesn't move Lighthouse Performance
 * off 100. Runs synchronously in <body> after the CTA markup, so it can't
 * FOUC. iPadOS 13+ in desktop mode (no "iPad" in UA) gets the desktop CTA,
 * which still shows the App Store badge.
 */
export function ctaScript(): string {
  return `(function(){var u=navigator.userAgent,k=${IOS_UA}.test(u)?'ios':${ANDROID_UA}.test(u)?'android':'desktop';document.querySelectorAll('[data-cta]').forEach(function(el){el.hidden=el.getAttribute('data-cta')!==k;});})();`;
}

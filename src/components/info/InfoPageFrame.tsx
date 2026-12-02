import { useLayoutEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft } from "lucide-react";
import { useGoBack } from "@/hooks/useTripViewNavigation";
import { PAGE_CONTENT_WIDTH, PageBand } from "@/components/PageBand";
import { MenuButton } from "@/components/menu/MenuButton";
import { cn } from "@/lib/utils";

export function InfoPageFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const goBack = useGoBack("/");

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="min-h-[100dvh] bg-background">
      <PageBand
        className="sticky top-0 z-20 bg-smart-train-green text-white"
        style={{ paddingTop: "calc(8px + var(--safe-area-top))" }}
        innerClassName="flex items-center px-3 pb-2"
      >
        <button
          type="button"
          onClick={goBack}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 transition-colors hover:bg-white/25"
          aria-label={t("myTrip.back")}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <MenuButton className="ml-auto h-10 w-10 rounded-xl bg-white/15 hover:bg-white/25 [&_svg]:size-5" />
      </PageBand>

      <PageBand
        as="header"
        rounded
        className="bg-smart-train-green text-white"
        innerClassName="px-4 pt-1 pb-6"
      >
        <h1 className="text-3xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-base text-white/85">{subtitle}</p>}
      </PageBand>

      <main className={cn(PAGE_CONTENT_WIDTH, "space-y-4 px-4 pt-4 pb-safe")}>
        {children}
        <div className="h-6" aria-hidden="true" />
      </main>
    </div>
  );
}

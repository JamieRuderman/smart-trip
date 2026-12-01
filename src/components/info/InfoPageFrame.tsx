import { useLayoutEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft } from "lucide-react";
import { useGoBack } from "@/hooks/useTripViewNavigation";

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
      <div
        className="sticky top-0 z-20 bg-smart-train-green text-white"
        style={{ paddingTop: "calc(8px + var(--safe-area-top))" }}
      >
        <div className="mx-auto flex max-w-2xl items-center px-3 pb-2">
          <button
            type="button"
            onClick={goBack}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 transition-colors hover:bg-white/25"
            aria-label={t("myTrip.back")}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <header className="bg-smart-train-green text-white">
        <div className="mx-auto max-w-2xl px-4 pt-1 pb-6">
          <h1 className="text-3xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1 text-base text-white/85">{subtitle}</p>}
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4 pb-safe">
        {children}
        <div className="h-6" aria-hidden="true" />
      </main>
    </div>
  );
}

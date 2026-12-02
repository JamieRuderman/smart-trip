import { useTranslation } from "react-i18next";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useOpenMenu } from "./useAppMenu";

export function MenuButton({ className }: { className?: string }) {
  const { t } = useTranslation();
  const openMenu = useOpenMenu();

  return (
    <Button
      variant="ghost"
      onClick={openMenu}
      aria-label={t("menu.open")}
      aria-haspopup="dialog"
      className={cn(
        "h-11 w-11 shrink-0 gap-2 rounded-full bg-white/15 p-0 text-base font-semibold text-white hover:bg-white/25 hover:text-white active:bg-white/30 [&_svg]:size-7 sm:w-auto sm:px-4 sm:[&_svg]:size-5",
        className,
      )}
    >
      <Menu aria-hidden="true" />
      <span className="hidden sm:inline">{t("menu.title")}</span>
    </Button>
  );
}

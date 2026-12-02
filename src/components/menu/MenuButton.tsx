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
      size="icon"
      onClick={openMenu}
      className={cn(
        "rounded-full text-white hover:bg-white/15 hover:text-white active:bg-white/25 [&_svg]:size-6",
        className,
      )}
      aria-label={t("menu.open")}
    >
      <Menu aria-hidden="true" />
    </Button>
  );
}

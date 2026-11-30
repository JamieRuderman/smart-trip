import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface BandSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

/** An on/off switch for the white-on-color My Trip band. */
export function BandSwitch({
  checked,
  onCheckedChange,
  ariaLabel,
  disabled,
  className,
}: BandSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-70",
        checked ? "bg-white" : "bg-white/70",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-0.5 flex size-6 items-center justify-center rounded-full transition-transform",
          checked ? "translate-x-5 bg-my-trip-background" : "translate-x-0 bg-gray-400",
        )}
      >
        {checked && <Check className="size-4 text-white" strokeWidth={3} />}
      </span>
    </button>
  );
}

import * as React from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * SectionCard wraps Card with the standard page-section layout:
 * borderless and shadowless at every breakpoint.
 *
 * Use this for all top-level page sections (schedule, fares, alerts, etc.)
 * so border/shadow treatment is consistent and maintained in one place.
 */
const SectionCard = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <Card
    ref={ref}
    className={cn(
      "border-0 shadow-none max-w-4xl mx-auto w-full",
      className,
    )}
    {...props}
  />
));
SectionCard.displayName = "SectionCard";

/** A SectionCard with the subtle green fill used for highlighted cards. */
function TintedCard({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <SectionCard className={cn("overflow-hidden bg-smart-train-green/5", className)} {...props} />;
}

/** A whole-card button on the green tint. */
function ButtonCard({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <TintedCard className="hover:bg-smart-train-green/10 transition-colors">
      <button
        type="button"
        className={cn(
          "flex w-full items-center gap-3 px-5 py-4 md:px-6 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          className,
        )}
        {...props}
      />
    </TintedCard>
  );
}

export { ButtonCard, SectionCard, TintedCard };

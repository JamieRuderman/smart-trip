import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

/** Gold callout for something that may spoil the trip on screen. */
export function WarningCallout({
  title,
  role,
  children,
}: {
  title: string;
  role?: "status";
  children: ReactNode;
}) {
  return (
    <div
      role={role}
      className="mb-3 p-3 rounded-lg bg-smart-gold/10 border border-smart-gold/40 flex items-start gap-2"
    >
      <AlertTriangle className="h-4 w-4 text-smart-gold mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-smart-gold">{title}</p>
        <div className="text-xs text-muted-foreground mt-0.5">{children}</div>
      </div>
    </div>
  );
}

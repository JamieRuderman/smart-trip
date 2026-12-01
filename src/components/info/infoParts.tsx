import type { ReactNode } from "react";
import { ChevronRight, ExternalLink as ExternalLinkIcon, type LucideIcon } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { cn } from "@/lib/utils";

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline"
    >
      {children}
      <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    </a>
  );
}

export function LinkList({ children }: { children: ReactNode }) {
  return (
    <SectionCard className="overflow-hidden p-0">
      <ul className="divide-y divide-border">{children}</ul>
    </SectionCard>
  );
}

const rowClass =
  "flex min-h-[52px] w-full items-center gap-3 px-5 py-3 text-left hover:bg-muted transition-colors";

export function LinkRow({
  leading,
  label,
  trailing,
  href,
  onClick,
}: {
  leading: ReactNode;
  label: string;
  trailing?: ReactNode;
  href?: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      {leading}
      <span className="flex-1 min-w-0 text-base font-medium text-foreground">{label}</span>
      {trailing}
      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
    </>
  );
  return (
    <li>
      {href?.startsWith("mailto:") ? (
        <a href={href} className={rowClass}>
          {content}
        </a>
      ) : href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={rowClass}>
          {content}
        </a>
      ) : (
        <button type="button" onClick={onClick} className={rowClass}>
          {content}
        </button>
      )}
    </li>
  );
}

export interface Tip {
  lead: string;
  body?: string;
}

export function TipCard({
  icon: Icon,
  title,
  tips,
  footer,
}: {
  icon: LucideIcon;
  title: string;
  tips: Tip[];
  footer?: ReactNode;
}) {
  return (
    <SectionCard className="p-5">
      <h2 className="flex items-center gap-2.5 text-lg font-semibold text-foreground">
        <Icon className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />
        {title}
      </h2>
      <ul className="mt-4 space-y-4">
        {tips.map(({ lead, body }) => (
          <li key={lead}>
            <p className="font-medium text-foreground">{lead}</p>
            {body && <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{body}</p>}
          </li>
        ))}
      </ul>
      {footer && <div className="mt-5">{footer}</div>}
    </SectionCard>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

export function ChoiceGroup<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-foreground">{label}</p>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2">
        {choices.map(({ value: choiceValue, label: choiceLabel, icon: Icon }) => {
          const selected = choiceValue === value;
          return (
            <button
              key={choiceValue}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(choiceValue)}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                selected
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-foreground hover:bg-muted",
              )}
            >
              {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
              {choiceLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}

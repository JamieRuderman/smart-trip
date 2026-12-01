import type { ReactNode } from "react";
import { ChevronRight, ExternalLink as ExternalLinkIcon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function MenuSection({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-semibold text-foreground">
        <Icon className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
        {title}
      </h3>
      <div className="space-y-2 text-sm text-muted-foreground">{children}</div>
    </section>
  );
}

export function TipList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5 list-disc pl-5 marker:text-primary/60">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
    >
      {children}
      <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    </a>
  );
}

export function MenuList({ children }: { children: ReactNode }) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
      {children}
    </ul>
  );
}

const rowClass =
  "flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted transition-colors";

/** A list row that either opens an external page (`href`) or runs `onClick`. */
export function MenuRow({
  leading,
  label,
  detail,
  trailing,
  href,
  onClick,
}: {
  leading: ReactNode;
  label: string;
  detail?: string;
  trailing?: ReactNode;
  href?: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      {leading}
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
      </span>
      {trailing}
      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
    </>
  );
  return (
    <li>
      {href ? (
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
  columns,
}: {
  label: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
  columns?: 1 | 3;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-foreground">{label}</p>
      <div
        role="radiogroup"
        aria-label={label}
        className={cn("grid gap-2", columns === 1 ? "grid-cols-1" : "grid-cols-3")}
      >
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
                "flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                columns === 1 ? "justify-start text-left" : "justify-center",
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

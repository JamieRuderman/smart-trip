import type { ReactNode } from "react";
import { ExternalLink as ExternalLinkIcon, type LucideIcon } from "lucide-react";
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
      <ul className="py-1">{children}</ul>
    </SectionCard>
  );
}

const rowClass =
  "flex min-h-[52px] w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-muted active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

export function LinkRow({
  leading,
  label,
  detail,
  trailing,
  href,
  onClick,
  className,
}: {
  leading: ReactNode;
  label: string;
  detail?: string;
  trailing?: ReactNode;
  href?: string;
  onClick?: () => void;
  className?: string;
}) {
  const rowClassName = cn(rowClass, className);
  const content = (
    <>
      {leading}
      <span className="flex-1 min-w-0">
        <span className="block text-base font-medium text-foreground">{label}</span>
        {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
      </span>
      {trailing}
    </>
  );
  return (
    <li>
      {href?.startsWith("mailto:") ? (
        <a href={href} className={rowClassName}>
          {content}
        </a>
      ) : href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={rowClassName}>
          {content}
        </a>
      ) : (
        <button type="button" onClick={onClick} className={rowClassName}>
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
      <ul className="mt-4 space-y-4 pl-[1.875rem]">
        {tips.map(({ lead, body }) => (
          <li key={lead}>
            <p className="font-medium text-foreground">{lead}</p>
            {body && <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{body}</p>}
          </li>
        ))}
      </ul>
      {footer && <div className="mt-5 pl-[1.875rem]">{footer}</div>}
    </SectionCard>
  );
}

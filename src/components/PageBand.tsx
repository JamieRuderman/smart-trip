import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Page width shared with the home screen: the colored band spans `max-w-screen-xl`
 *  (rounding its bottom corners once the screen is wider), content sits in `max-w-4xl`. */
export const PAGE_CONTENT_WIDTH = "mx-auto w-full max-w-4xl";

export function PageBand({
  as: Tag = "div",
  rounded = false,
  className,
  innerClassName,
  style,
  children,
  ...rest
}: {
  as?: "div" | "header";
  rounded?: boolean;
  className?: string;
  innerClassName?: string;
  style?: CSSProperties;
  children: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <Tag
      className={cn("mx-auto w-full max-w-screen-xl", rounded && "xl:rounded-b-[2rem]", className)}
      style={style}
      {...rest}
    >
      <div className={cn(PAGE_CONTENT_WIDTH, innerClassName)}>{children}</div>
    </Tag>
  );
}

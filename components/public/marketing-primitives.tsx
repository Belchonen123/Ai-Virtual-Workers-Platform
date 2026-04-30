import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function MarketingEyebrow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "inline-flex w-fit items-center rounded-full border border-primary/18 bg-primary/[0.06] px-3 py-1",
        "text-[11px] font-semibold uppercase tracking-[0.16em] text-primary",
        "dark:border-primary/28 dark:bg-primary/[0.11]",
        className,
      )}
    >
      {children}
    </p>
  );
}

export function MarketingSectionHeader({
  eyebrow,
  title,
  description,
  titleId,
  heading: H = "h2",
  align = "left",
  titleClassName,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  titleId?: string;
  heading?: "h1" | "h2";
  align?: "left" | "center";
  titleClassName?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "max-w-2xl space-y-4",
        align === "center" && "mx-auto text-center",
        className,
      )}
    >
      {eyebrow ? (
        <MarketingEyebrow className={align === "center" ? "mx-auto" : undefined}>
          {eyebrow}
        </MarketingEyebrow>
      ) : null}
      <H
        id={titleId}
        className={cn(
          "text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl",
          titleClassName,
        )}
      >
        {title}
      </H>
      {description ? (
        <div className="text-pretty leading-relaxed text-muted-foreground sm:text-lg [&_strong]:font-medium [&_strong]:text-foreground">
          {description}
        </div>
      ) : null}
    </div>
  );
}

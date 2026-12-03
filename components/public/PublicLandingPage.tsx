"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useQuery } from "convex/react";

import { PublicFormView } from "@/components/public/PublicFormView";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";

type PublicLandingPageProps = {
  slug: string;
};

function markdownShellClass(accentVar: boolean) {
  return cn(
    "landing-md max-w-none space-y-4 text-[15px] leading-relaxed text-foreground",
    "[&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h1]:text-foreground",
    "[&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground",
    "[&_h3]:mt-6 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-foreground",
    "[&_p]:text-muted-foreground",
    "[&_strong]:font-medium [&_strong]:text-foreground",
    "[&_ul]:list-disc [&_ul]:pl-6 [&_ul]:text-muted-foreground",
    "[&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:text-muted-foreground",
    "[&_li]:mt-1",
    "[&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-muted-foreground",
    "[&_code]:rounded [&_code]:bg-muted/80 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-foreground",
    "[&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-border/60 [&_pre]:bg-muted/20 [&_pre]:p-4 [&_pre]:text-[13px]",
    "[&_hr]:my-8 [&_hr]:border-border/60",
    "[&_a]:underline [&_a]:underline-offset-2",
    accentVar ? "[&_a]:text-[var(--landing-accent)]" : "[&_a]:text-primary",
  );
}

export function PublicLandingPage({ slug }: PublicLandingPageProps) {
  const data = useQuery(api.landingPages.getPublicBySlug, { slug: slug.trim() });

  if (data === undefined) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-background px-4 text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (data === null) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 bg-background px-4">
        <p className="text-sm font-medium text-foreground">This page is not available.</p>
        <p className="text-center text-sm text-muted-foreground">
          It may be unpublished or the link is incorrect.
        </p>
      </div>
    );
  }

  const accent =
    data.branding.primaryHex && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(data.branding.primaryHex)
      ? data.branding.primaryHex
      : null;

  const styling = data.styling as Record<string, unknown> | null;
  const pageBg =
    styling && typeof styling.backgroundColor === "string" ? styling.backgroundColor : undefined;

  return (
    <div
      className="min-h-full bg-background"
      style={{
        ...(pageBg ? { backgroundColor: pageBg } : {}),
        ...(accent ? { ["--landing-accent" as string]: accent } : {}),
      }}
    >
      <header className="border-b border-border/40 bg-card/30">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 sm:px-6">
          {data.branding.logoUrl ? (
            <img
              src={data.branding.logoUrl}
              alt={`${data.branding.workspaceName} logo`}
              className="h-9 w-auto max-w-[160px] shrink-0 object-contain object-left"
            />
          ) : null}
          <span className="min-w-0 truncate text-sm font-medium text-muted-foreground">
            {data.branding.workspaceName}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {data.title}
        </h1>
        {data.subtitle ? (
          <p className="mt-3 text-lg text-muted-foreground">{data.subtitle}</p>
        ) : null}

        <article className={cn("mt-10", markdownShellClass(Boolean(accent)))}>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{data.bodyMarkdown}</ReactMarkdown>
        </article>

        {data.ctaText && data.ctaUrl ? (
          <div className="mt-10">
            <a
              href={data.ctaUrl}
              className={cn(
                "inline-flex rounded-lg px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-95",
                !accent && "bg-primary",
              )}
              style={accent ? { backgroundColor: accent } : undefined}
            >
              {data.ctaText}
            </a>
          </div>
        ) : null}

        {data.embeddedFormSlug ? (
          <section
            className="mt-12 rounded-xl border border-border/60 bg-card/40 p-4 sm:p-6"
            aria-label="Form"
          >
            <PublicFormView formSlug={data.embeddedFormSlug} embed />
          </section>
        ) : null}
      </main>
    </div>
  );
}

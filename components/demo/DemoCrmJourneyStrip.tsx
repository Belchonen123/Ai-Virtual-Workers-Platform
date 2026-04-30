import { ArrowRight, Database, Headset, Share2 } from "lucide-react";

const steps = [
  {
    title: "You talk",
    body: "Answer the call. The virtual worker follows the script you configured—intake, verification, survey, or custom.",
    Icon: Headset,
  },
  {
    title: "We extract",
    body: "Speech becomes a live transcript plus structured fields in Convex: names, numbers, answers—whatever the agent captures.",
    Icon: Database,
  },
  {
    title: "It hits your CRM",
    body: "The same rows can sync to Salesforce, HubSpot, or your own API via webhook. No re-keying from the recording.",
    Icon: Share2,
  },
] as const;

export function DemoCrmJourneyStrip() {
  return (
    <div
      className="rounded-2xl border border-border/60 bg-muted/20 px-4 py-5 sm:px-6"
      aria-label="How the demo maps conversation to CRM"
    >
      <p className="text-center text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        How this demo maps to your CRM
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto_1fr_auto_1fr] sm:items-start sm:gap-2">
        {steps.map(({ title, body, Icon }, i) => (
          <div key={title} className="contents sm:contents">
            <div className="flex gap-3 rounded-xl border border-border/50 bg-card/80 p-4 shadow-sm">
              <div
                className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary"
                aria-hidden
              >
                <Icon className="size-5" strokeWidth={1.6} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">{title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {body}
                </p>
              </div>
            </div>
            {i < steps.length - 1 ? (
              <div
                className="hidden shrink-0 self-center justify-center sm:flex"
                aria-hidden
              >
                <ArrowRight className="size-5 text-muted-foreground/50" />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  Calendar,
  CreditCard,
  Headset,
  type LucideIcon,
  PenLine,
  Shield,
  Stethoscope,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { DemoLiveCallDashboard } from "@/components/demo/DemoLiveCallDashboard";
import { buttonVariants } from "@/components/ui/button";
import {
  WORKER_TEMPLATES,
  type WorkerTemplateId,
} from "@/lib/worker-templates";
import { cn } from "@/lib/utils";

const TEMPLATE_ICONS: Record<WorkerTemplateId, LucideIcon> = {
  intake_coordinator: Stethoscope,
  scheduling_assistant: Calendar,
  insurance_verifier: Shield,
  quality_assurance_caller: Headset,
  billing_confirmer: CreditCard,
};

const E164 = /^\+\d{10,15}$/;
/** Enough detail for Claude + Retell to generate a usable agent prompt. */
const MIN_SCENARIO_LENGTH = 24;

type Step = "pick" | "phone" | "preview" | "confirm" | "live";

function previewObjectives(
  template: (typeof WORKER_TEMPLATES)[number] | undefined,
): string[] {
  if (!template) return [];
  const raw = template.starterConfiguration?.objectives;
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === "string" && x.length > 0);
}

type StartStage = "worker" | "script" | "dialing" | "browser";

const VOICE_STEPS: { id: StartStage; label: string; hint: string }[] = [
  { id: "worker", label: "Creating your worker", hint: "A second or two." },
  { id: "script", label: "Writing what it will say", hint: "Usually 10 to 20 seconds. It is turning your scenario into a phone script." },
  { id: "dialing", label: "Dialing your phone", hint: "Your phone should ring in a few seconds." },
];
const BROWSER_STEPS: { id: StartStage; label: string; hint: string }[] = [
  { id: "worker", label: "Creating your worker", hint: "A second or two." },
  { id: "browser", label: "Opening a browser", hint: "A few seconds, then you will see it live." },
];

/** Step-by-step progress while the demo starts, with a running clock. */
function StartProgress({ stage, voice }: { stage: StartStage; voice: boolean }) {
  const steps = voice ? VOICE_STEPS : BROWSER_STEPS;
  const current = Math.max(0, steps.findIndex((s) => s.id === stage));
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="rounded-lg border border-border/60 bg-muted/15 px-4 py-3" role="status" aria-live="polite">
      <ol className="space-y-2">
        {steps.map((s, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={s.id} className="flex items-start gap-3 text-sm">
              <span
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-medium",
                  done
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : active
                      ? "border-primary/60 text-primary"
                      : "border-border/70 text-muted-foreground",
                )}
                aria-hidden
              >
                {done ? (
                  "✓"
                ) : active ? (
                  <span className="size-2.5 animate-spin rounded-full border-2 border-primary border-t-transparent motion-reduce:animate-none" />
                ) : (
                  i + 1
                )}
              </span>
              <span className={cn(active ? "text-foreground" : "text-muted-foreground")}>
                <span className={cn(active && "font-medium")}>{s.label}</span>
                {done ? <span className="sr-only"> (done)</span> : null}
                {active ? <span className="block text-xs text-muted-foreground">{s.hint}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        {seconds < 45
          ? `${seconds}s so far. Keep this page open.`
          : `${seconds}s so far. This is taking longer than usual, but it is still working.`}
      </p>
    </div>
  );
}

export function DemoMarketingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const lastTemplateFromUrl = useRef<string | null>(null);
  const [step, setStep] = useState<Step>("pick");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [customScenario, setCustomScenario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Which part of starting the demo is running, so the visitor is never left guessing. */
  const [stage, setStage] = useState<StartStage | null>(null);
  const [retellCallId, setRetellCallId] = useState<string | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);

  const createWorker = useMutation(api.workers.create);
  const createDemo = useMutation(api.demoSessions.create);
  const linkDemo = useMutation(api.demoSessions.linkWorkerAndTask);
  const provisionVoice = useAction(
    api.workerVoiceAgent.createAgentFromWorkerDescription,
  );
  const startCall = useAction(api.outboundCalls.startOutboundRetellCall);
  const runBrowser = useAction(api.browserRuns.startSimulatedRun);

  const retellOutbound = useQuery(api.connectionTest.retellOutboundReady);

  const template = useMemo(
    () => WORKER_TEMPLATES.find((t) => t.id === templateId),
    [templateId],
  );

  const wizardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const raw = searchParams.get("template");
    if (!raw) {
      lastTemplateFromUrl.current = null;
      return;
    }
    const t = WORKER_TEMPLATES.find((x) => x.id === raw);
    if (!t) return;
    if (step === "live") return;
    if (lastTemplateFromUrl.current === raw) return;
    lastTemplateFromUrl.current = raw;
    setTemplateId(raw);
    setCustomScenario("");
    setError(null);
    setPhone("");
    setStep(t.type === "browser" ? "preview" : "phone");
  }, [searchParams, step]);

  useEffect(() => {
    if (step === "phone" || step === "preview" || step === "confirm") {
      wizardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [step]);

  function pickTemplate(id: string) {
    setTemplateId(id);
    setCustomScenario("");
    const t = WORKER_TEMPLATES.find((x) => x.id === id);
    setError(null);
    setPhone("");
    if (t?.type === "browser") {
      setStep("preview");
    } else {
      setStep("phone");
    }
  }

  function startCustomFlow() {
    const trimmed = customScenario.trim();
    if (!trimmed) {
      setError("Describe your scenario in plain English.");
      return;
    }
    if (trimmed.length < MIN_SCENARIO_LENGTH) {
      setError(
        `Add a bit more detail (at least ${MIN_SCENARIO_LENGTH} characters) so we can configure the caller.`,
      );
      return;
    }
    setTemplateId(null);
    setPhone("");
    setStep("phone");
    setError(null);
  }

  function goBackFromPreview() {
    if (template?.type === "browser" || !template) {
      if (!template) {
        setStep("phone");
        return;
      }
      setStep("pick");
      setTemplateId(null);
      return;
    }
    setStep("phone");
  }

  function continueFromPhone() {
    setError(null);
    if (!E164.test(phone.trim())) {
      setError("Use E.164 with country code, e.g. +14155552671.");
      return;
    }
    setStep("preview");
  }

  async function runDemo() {
    setError(null);
    const runType = template ? template.type : "voice";
    if (runType === "voice" && !E164.test(phone.trim())) {
      setError("Use E.164 with country code, e.g. +14155552671.");
      return;
    }
    if (runType === "voice" && !template) {
      const sc = customScenario.trim();
      if (sc.length < MIN_SCENARIO_LENGTH) {
        setError(
          `Custom scenario is too short (min ${MIN_SCENARIO_LENGTH} characters). Go back and add detail.`,
        );
        return;
      }
    }
    if (
      runType === "voice" &&
      retellOutbound &&
      !retellOutbound.hasCallerId
    ) {
      setError(
        "Outbound caller ID is not configured. Set RETELL_OUTBOUND_FROM_NUMBER (E.164 number from Retell) in `.env.local`, run `npm run convex:env:push`, and restart `npx convex dev`.",
      );
      return;
    }

    setBusy(true);
    setStage("worker");
    try {
      const sessionId = await createDemo({
        kind: template ? "template" : "custom",
        templateId: template?.id,
        visitorPhone: runType === "voice" ? phone.trim() : undefined,
        scenarioText: template ? undefined : customScenario.trim(),
        status: "starting",
      });

      const name = template
        ? `Demo · ${template.name}`
        : "Demo · Custom scenario";
      const description = template
        ? template.description
        : customScenario.trim();
      const type = template ? template.type : "voice";

      const workerId = await createWorker({
        name,
        type,
        status: "idle",
        description,
        configuration: {
          ...(template?.starterConfiguration ?? {}),
          demo: true,
          source: template ? "template" : "custom",
          templateId: template?.id,
        },
        ...(type === "browser"
          ? {
              browserUseConfig: {
                enabled: true,
                demo: true,
                ...(template?.browserUseConfig ?? {}),
                naturalLanguageTask:
                  typeof template?.browserUseConfig?.naturalLanguageTask ===
                    "string" &&
                  template.browserUseConfig.naturalLanguageTask.trim()
                    ? template.browserUseConfig.naturalLanguageTask.trim()
                    : description,
              },
            }
          : {}),
      });

      if (type === "voice") {
        setStage("script");
        await provisionVoice({ workerId });
        setStage("dialing");
        const out = await startCall({
          workerId,
          toNumber: phone.trim(),
        });
        await linkDemo({
          sessionId,
          workerId,
          taskId: out.taskId,
          retellCallId: out.retellCallId,
          status: "in_progress",
        });
        setActiveTaskId(out.taskId);
        setRetellCallId(out.retellCallId);
        setStep("live");
      } else {
        setStage("browser");
        const out = await runBrowser({
          workerId,
          triggerSource: "public_demo",
        });
        await linkDemo({
          sessionId,
          workerId,
          taskId: out.taskId,
          status: "in_progress",
        });
        router.push(`/demo/browser/${out.taskId}`);
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Demo could not start. Ensure Convex env has Retell + Anthropic keys for voice demos.",
      );
    } finally {
      setBusy(false);
      setStage(null);
    }
  }

  const isLiveVoiceDemo =
    step === "live" && retellCallId !== null && activeTaskId !== null;

  function resetVoiceDemo() {
    setStep("pick");
    setRetellCallId(null);
    setActiveTaskId(null);
    setPhone("");
    setTemplateId(null);
    setCustomScenario("");
    setError(null);
  }

  return (
    <div
      className={cn(
        "mx-auto max-w-7xl px-6",
        isLiveVoiceDemo ? "pb-20 pt-8" : "space-y-12 py-16",
      )}
    >
      {!isLiveVoiceDemo ? (
        <>
          <header className="space-y-4">
            <p className="text-sm font-medium uppercase tracking-widest text-primary">
              Interactive demo
            </p>
            <h1 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-5xl lg:leading-tight">
              See a Virtual Worker in Action.
            </h1>
            <p className="max-w-2xl text-pretty text-muted-foreground leading-relaxed sm:text-lg">
              You talk on the phone; the agent listens and follows your script.
              Structured fields from the conversation appear beside the
              transcript—those same rows are what you sync to your CRM (Salesforce,
              HubSpot, or your own API). Voice needs Retell + Anthropic on Convex
              and{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">
                RETELL_OUTBOUND_FROM_NUMBER
              </code>
              . Browser runs use Playwright (Browser Use) against real pages—with the
              right Convex + runner env, you get live steps and portal captures the
              same way—no phone required.
            </p>
          </header>

          {retellOutbound && !retellOutbound.hasCallerId ? (
            <div
              role="status"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
            >
              <p className="font-medium text-amber-950 dark:text-amber-100">
                Voice calls are blocked until outbound caller ID is set
              </p>
              <p className="mt-1 text-muted-foreground leading-relaxed">
                Add{" "}
                <code className="rounded bg-background/80 px-1 py-px text-xs">
                  RETELL_OUTBOUND_FROM_NUMBER=+1…
                </code>{" "}
                to{" "}
                <code className="rounded bg-background/80 px-1 py-px text-xs">
                  .env.local
                </code>
                , then run{" "}
                <code className="rounded bg-background/80 px-1 py-px text-xs">
                  npm run convex:env:push
                </code>{" "}
                so Convex receives it. Browser demos still work without this.
              </p>
            </div>
          ) : null}
        </>
      ) : (
        <div className="mb-8 max-w-2xl space-y-1">
          <p className="text-xs font-medium uppercase tracking-widest text-primary">
            Live demo
          </p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The strip above the board explains the story: your call → fields we
            extract → the payloads your CRM integration receives. Left: live
            speech as text. Right: structured captures you map to leads,
            contacts, or tickets.
          </p>
        </div>
      )}

      {isLiveVoiceDemo ? (
        <DemoLiveCallDashboard
          retellCallId={retellCallId}
          taskId={activeTaskId as Id<"tasks">}
          workerLabel={template?.name ?? "Custom scenario"}
          visitorPhone={phone}
          onRunAnother={resetVoiceDemo}
        />
      ) : null}

      {step !== "live" ? (
        <>
          {step === "phone" || step === "preview" || step === "confirm" ? (
            <section
              ref={wizardRef}
              tabIndex={-1}
              className="max-w-2xl scroll-mt-24 space-y-5 rounded-xl border border-border/60 bg-card p-6 shadow-sm outline-none ring-ring/40 focus-visible:ring-2 sm:p-8"
            >
              {template && template.type === "voice" ? (
                <div
                  className="flex flex-wrap gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                  aria-hidden
                >
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "phone"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    1 · Phone
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "preview"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    2 · What happens
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "confirm"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    3 · Confirm
                  </span>
                </div>
              ) : !template ? (
                <div
                  className="flex flex-wrap gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                  aria-hidden
                >
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "phone"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    1 · Phone
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "preview"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    2 · Your scenario
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "confirm"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    3 · Confirm
                  </span>
                </div>
              ) : template?.type === "browser" ? (
                <div
                  className="flex flex-wrap gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                  aria-hidden
                >
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "preview"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    1 · What happens
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "confirm"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    2 · Confirm
                  </span>
                </div>
              ) : null}

              {step === "phone" ? (
                <>
                  <div>
                    <h2 className="text-xl font-semibold text-foreground">
                      {template ? template.name : "Custom scenario"}
                    </h2>
                    <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                      Enter the number where you&apos;d like to receive the demo
                      call. We&apos;ll show you what the worker does before
                      placing it.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="demo-phone"
                      className="text-sm font-medium text-foreground"
                    >
                      Your phone number
                    </label>
                    <input
                      id="demo-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="flex h-11 w-full rounded-md border border-input bg-background px-3 font-mono text-sm"
                      placeholder="+14155552671"
                    />
                    <p className="text-xs text-muted-foreground">
                      Use E.164 format with country code (e.g. +1 for US).
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "flex-1 sm:flex-none",
                      )}
                      onClick={() => {
                        setStep("pick");
                        setTemplateId(null);
                        setPhone("");
                        setError(null);
                      }}
                    >
                      {template ? "Cancel" : "Back to demos"}
                    </button>
                    <button
                      type="button"
                      className={cn(buttonVariants(), "min-w-[140px] flex-1")}
                      onClick={() => continueFromPhone()}
                      disabled={!phone.trim()}
                    >
                      Continue
                    </button>
                  </div>
                </>
              ) : null}

              {step === "preview" ? (
                <>
                  <div>
                    <h2 className="text-xl font-semibold text-foreground">
                      What this worker will do
                    </h2>
                    <p className="mt-1 text-sm font-medium text-foreground">
                      {template ? template.name : "Your custom scenario"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/50 bg-muted/20 px-4 py-3 text-sm leading-relaxed text-foreground">
                    {template ? (
                      <p className="whitespace-pre-wrap">{template.description}</p>
                    ) : (
                      <p className="whitespace-pre-wrap">{customScenario.trim()}</p>
                    )}
                  </div>
                  {previewObjectives(template).length > 0 ? (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Focus areas
                      </p>
                      <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-muted-foreground">
                        {previewObjectives(template).map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {template?.type === "browser" &&
                  template.demoWalkthroughBullets &&
                  template.demoWalkthroughBullets.length > 0 ? (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        What this Playwright run does
                      </p>
                      <ul className="mt-2 list-inside list-disc space-y-1.5 text-sm text-foreground leading-relaxed">
                        {template.demoWalkthroughBullets.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {template?.type !== "browser" && phone.trim() ? (
                    <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
                      <p className="font-medium text-foreground">Calling</p>
                      <p className="mt-0.5 font-mono text-foreground">{phone.trim()}</p>
                    </div>
                  ) : null}
                  {template?.type === "browser" ? (
                    <p className="text-sm text-muted-foreground">
                      Next you&apos;ll confirm to start a{" "}
                      <span className="font-medium text-foreground">
                        real browser automation
                      </span>{" "}
                      run: Playwright drives the session (Browser Use), live steps and
                      screenshots stream here—same CRM / webhook capture pattern as
                      voice.
                    </p>
                  ) : (
                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-sm leading-relaxed">
                      <p className="font-medium text-foreground">
                        After the call connects
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        You&apos;ll get a two-column board: your words as transcript,
                        and structured captures beside it. Those capture payloads are
                        what sync to Salesforce, HubSpot, or your API—no retyping from
                        the recording.
                      </p>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "flex-1 sm:flex-none",
                      )}
                      onClick={() => void goBackFromPreview()}
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      className={cn(buttonVariants(), "min-w-[160px] flex-1")}
                      onClick={() => setStep("confirm")}
                    >
                      Review &amp; confirm
                    </button>
                  </div>
                </>
              ) : null}

              {step === "confirm" ? (
                <>
                  <div>
                    <h2 className="text-xl font-semibold text-foreground">
                      Ready to go?
                    </h2>
                    <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                      {template?.type === "browser"
                        ? "We'll create a temporary browser worker and start a live browser run. You'll watch the real automation on the next screen."
                        : "We'll place a test call to your number using a fresh demo worker."}
                    </p>
                  </div>
                  <div className="space-y-2 rounded-lg border border-border/60 bg-muted/15 px-4 py-3 text-sm">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Worker</span>
                      <span className="text-right font-medium text-foreground">
                        {template ? template.name : "Custom scenario"}
                      </span>
                    </div>
                    {template?.type !== "browser" ? (
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Your number</span>
                        <span className="font-mono text-foreground">
                          {phone.trim()}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    {template?.type === "browser"
                      ? "Start the live Playwright automation?"
                      : "Place the test call now?"}
                  </p>
                  {stage ? (
                    <StartProgress stage={stage} voice={template?.type !== "browser"} />
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "flex-1 sm:flex-none",
                      )}
                      onClick={() => setStep("preview")}
                      disabled={busy}
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      className={cn(buttonVariants(), "min-w-[160px] flex-1")}
                      onClick={() => void runDemo()}
                      disabled={
                        busy ||
                        (template?.type !== "browser" &&
                          retellOutbound !== undefined &&
                          !retellOutbound.hasCallerId)
                      }
                    >
                      {busy
                        ? "Working…"
                        : template?.type === "browser"
                          ? "Start browser run"
                          : "Place test call"}
                    </button>
                  </div>
                </>
              ) : null}
            </section>
          ) : null}

          {step === "pick" ? (
            <>
              <section
                aria-labelledby="custom-demo-heading"
                className="relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/[0.08] via-card to-card p-6 shadow-sm sm:p-8"
              >
                <div
                  className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-primary/10 blur-2xl"
                  aria-hidden
                />
                <div className="relative flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
                  <div className="flex min-w-0 flex-1 gap-4">
                    <div
                      className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary"
                      aria-hidden
                    >
                      <PenLine className="size-6" strokeWidth={1.6} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                        Custom demo
                      </p>
                      <h2
                        id="custom-demo-heading"
                        className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
                      >
                        Your scenario, your phone
                      </h2>
                      <p className="mt-2 max-w-xl text-sm text-muted-foreground leading-relaxed">
                        Type what you want the agent to do in plain English. We
                        create a temporary voice worker, provision Retell, and call
                        you—then show the transcript and structured fields beside it,
                        the same data shape you&apos;d push to your CRM.
                      </p>
                    </div>
                  </div>
                  <div className="w-full min-w-0 flex-1 lg:max-w-md">
                    <label
                      htmlFor="custom-demo-scenario"
                      className="sr-only"
                    >
                      Describe your custom demo scenario
                    </label>
                    <textarea
                      id="custom-demo-scenario"
                      value={customScenario}
                      onChange={(e) => setCustomScenario(e.target.value)}
                      rows={5}
                      className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm"
                      placeholder="Example: You’re an intake coordinator for a dental clinic. Call me, greet briefly, ask for my full name and date of birth, confirm I’m a new patient, then thank me and end politely."
                    />
                    <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                      {MIN_SCENARIO_LENGTH}+ characters so the AI can build a solid
                      caller script. During the live view, the right panel is
                      CRM-ready captures—not a separate export step.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      className={cn(buttonVariants(), "mt-4 w-full sm:w-auto")}
                      onClick={startCustomFlow}
                    >
                      Continue — custom voice demo
                    </button>
                  </div>
                </div>
              </section>

              <section
                aria-labelledby="preset-templates-heading"
                className="space-y-6"
              >
                <div>
                  <h2
                    id="preset-templates-heading"
                    className="text-2xl font-semibold tracking-tight text-foreground"
                  >
                    Or choose a preset
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm text-muted-foreground leading-relaxed">
                    Five ready-made roles. Voice: we call you, then show transcript +
                    CRM-ready captures from the same run. Browser: Playwright executes
                    a real task (Browser Use); live steps and structured captures match
                    what you&apos;d wire from voice extracts.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                  {WORKER_TEMPLATES.map((t) => {
                    const Icon = TEMPLATE_ICONS[t.id];
                    return (
                      <div
                        key={t.id}
                        className="group flex flex-col rounded-2xl border border-border/60 bg-card p-5 shadow-xs transition-[border-color,box-shadow] duration-200 hover:border-primary/30 hover:shadow-md"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary transition-colors group-hover:bg-primary/[0.14]"
                            aria-hidden
                          >
                            <Icon className="size-5" strokeWidth={1.6} />
                          </div>
                          <span className="rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {t.type === "voice" ? "Voice" : "Browser"}
                          </span>
                        </div>
                        <h3 className="mt-4 text-base font-semibold leading-snug text-foreground">
                          {t.name}
                        </h3>
                        <p className="mt-2 line-clamp-4 flex-1 text-sm leading-relaxed text-muted-foreground">
                          {t.description}
                        </p>
                        <button
                          type="button"
                          disabled={busy}
                          className={cn(buttonVariants(), "mt-5 w-full")}
                          onClick={() => pickTemplate(t.id)}
                        >
                          Try this Demo
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          ) : null}
        </>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

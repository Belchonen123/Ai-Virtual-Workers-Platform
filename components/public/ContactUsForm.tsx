"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PLANS = {
  starter: "Starter — 1 worker",
  growth: "Growth — up to 5 workers",
  custom: "Custom — unlimited + integrations",
} as const;

type PlanKey = keyof typeof PLANS;

function normalizePlan(raw: string | null): PlanKey | null {
  if (raw === "starter" || raw === "growth" || raw === "custom") return raw;
  return null;
}

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function ContactUsForm() {
  const searchParams = useSearchParams();
  const planFromUrl = useMemo(
    () => normalizePlan(searchParams.get("plan")),
    [searchParams],
  );

  const [plan, setPlan] = useState<PlanKey | "">(planFromUrl ?? "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const saveLead = useMutation(api.leads.create);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const tier = plan || planFromUrl;
    if (!tier) {
      setError("Choose the plan you’re interested in.");
      return;
    }
    const nameTrim = name.trim();
    const emailTrim = email.trim();
    if (!nameTrim) {
      setError("Please enter your name.");
      return;
    }
    if (!emailTrim || !emailTrim.includes("@")) {
      setError("Please enter a valid email.");
      return;
    }

    const notesParts = [
      message.trim(),
      `Interested in: ${PLANS[tier]}`,
    ].filter(Boolean);

    setBusy(true);
    try {
      await saveLead({
        email: emailTrim,
        name: nameTrim,
        company: company.trim() || undefined,
        notes: notesParts.join("\n\n") || undefined,
        source: "contact",
        intent: `get_started:${tier}`,
      });
      setDone(true);
      setName("");
      setEmail("");
      setCompany("");
      setMessage("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-border/60 bg-card p-6 shadow-sm sm:p-8">
        <h2 className="text-lg font-semibold text-foreground">Message sent</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Thanks for reaching out. We&apos;ll reply by email—auth and self-serve
          billing are on the way, so our team will confirm next steps for now.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link className={cn(buttonVariants())} href="/pricing">
            Back to pricing
          </Link>
          <Link className={cn(buttonVariants({ variant: "outline" }))} href="/">
            Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-5">
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="contact-plan" className="text-sm font-medium text-foreground">
          Plan
        </label>
        <select
          id="contact-plan"
          required
          value={plan || planFromUrl || ""}
          onChange={(e) =>
            setPlan(normalizePlan(e.target.value) ?? "")
          }
          className={cn(fieldClass, "h-10")}
        >
          <option value="" disabled>
            Select a plan
          </option>
          {(Object.keys(PLANS) as PlanKey[]).map((key) => (
            <option key={key} value={key}>
              {PLANS[key]}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          Pre-filled when you use <strong className="font-medium">Get started</strong>{" "}
          from pricing.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="contact-name" className="text-sm font-medium text-foreground">
          Full name <span className="text-destructive">*</span>
        </label>
        <input
          id="contact-name"
          name="name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={fieldClass}
          placeholder="Jane Doe"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="contact-email" className="text-sm font-medium text-foreground">
          Work email <span className="text-destructive">*</span>
        </label>
        <input
          id="contact-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={fieldClass}
          placeholder="you@company.com"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="contact-company"
          className="text-sm font-medium text-foreground"
        >
          Company <span className="text-muted-foreground">(optional)</span>
        </label>
        <input
          id="contact-company"
          name="company"
          autoComplete="organization"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          className={fieldClass}
          placeholder="Acme Health"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="contact-message"
          className="text-sm font-medium text-foreground"
        >
          How can we help? <span className="text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id="contact-message"
          name="message"
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className={cn(fieldClass, "min-h-[100px] resize-y")}
          placeholder="Rough volume, timelines, integrations, or questions…"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={busy}
          className={cn(buttonVariants({ size: "lg" }))}
        >
          {busy ? "Sending…" : "Submit"}
        </button>
        <Link
          className={cn(buttonVariants({ variant: "ghost", size: "lg" }))}
          href="/pricing"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}

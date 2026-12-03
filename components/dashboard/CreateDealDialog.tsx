"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STAGE_COLUMNS = [
  { id: "new", label: "New" },
  { id: "qualified", label: "Qualified" },
  { id: "proposal", label: "Proposal" },
  { id: "negotiation", label: "Negotiation" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
] as const;

type StageId = (typeof STAGE_COLUMNS)[number]["id"];

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

function getConvexErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return "Request failed.";
}

function normalizeStageId(raw: string): StageId {
  const s = raw.trim().toLowerCase();
  for (const col of STAGE_COLUMNS) {
    if (col.id === s) return col.id;
  }
  return "new";
}

type CreateDealDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateDealDialog({ open, onOpenChange }: CreateDealDialogProps) {
  const formId = useId();
  const customers = useQuery(api.customers.listForPicker, {});
  const createDeal = useMutation(api.deals.create);

  const [customerId, setCustomerId] = useState<Id<"customers"> | null>(null);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerListOpen, setCustomerListOpen] = useState(false);

  const contacts = useQuery(
    api.contacts.listForPickerByCustomer,
    customerId ? { customerId } : "skip",
  );

  const [primaryContactId, setPrimaryContactId] = useState<
    Id<"contacts"> | ""
  >("");
  const [title, setTitle] = useState("");
  const [valueStr, setValueStr] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [stage, setStage] = useState<StageId>("new");
  const [expectedCloseLocal, setExpectedCloseLocal] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setCustomerId(null);
      setCustomerQuery("");
      setCustomerListOpen(false);
      setPrimaryContactId("");
      setTitle("");
      setValueStr("");
      setCurrency("USD");
      setStage("new");
      setExpectedCloseLocal("");
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    setPrimaryContactId("");
  }, [customerId]);

  const filteredCustomers = useMemo(() => {
    if (!customers) return [];
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers.slice(0, 40);
    return customers
      .filter((c) => c.name.toLowerCase().includes(q))
      .slice(0, 40);
  }, [customers, customerQuery]);

  function pickCustomer(c: { _id: Id<"customers">; name: string }) {
    setCustomerId(c._id);
    setCustomerQuery(c.name);
    setCustomerListOpen(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!customerId) {
      setError("Select a customer.");
      return;
    }
    const t = title.trim();
    if (!t) {
      setError("Title is required.");
      return;
    }
    let valueNum: number | undefined;
    if (valueStr.trim()) {
      const n = Number(valueStr.trim().replace(/,/g, ""));
      if (Number.isNaN(n)) {
        setError("Value must be a number.");
        return;
      }
      valueNum = n;
    }
    let expectedCloseAt: number | undefined;
    if (expectedCloseLocal.trim()) {
      const ms = new Date(expectedCloseLocal).getTime();
      if (Number.isNaN(ms)) {
        setError("Invalid expected close date.");
        return;
      }
      expectedCloseAt = ms;
    }
    setSubmitting(true);
    try {
      await createDeal({
        customerId,
        title: t,
        stage,
        ...(primaryContactId ? { primaryContactId } : {}),
        ...(valueNum !== undefined ? { value: valueNum } : {}),
        ...(currency.trim() ? { currency: currency.trim() } : {}),
        ...(expectedCloseAt !== undefined ? { expectedCloseAt } : {}),
      });
      onOpenChange(false);
    } catch (err) {
      setError(getConvexErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      data-dashboard-modal
    >
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-background/70 backdrop-blur-[2px] transition-opacity"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${formId}-title`}
        className="relative z-10 max-h-[min(90vh,760px)] w-full max-w-md overflow-y-auto rounded-xl border border-border/80 bg-card p-6 shadow-lg"
      >
        <h2
          id={`${formId}-title`}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          New deal
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Link an opportunity to a customer and optional primary contact.
        </p>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div className="relative space-y-1.5">
            <label
              className="text-sm font-medium text-foreground"
              htmlFor={`${formId}-customer`}
            >
              Customer <span className="text-destructive">*</span>
            </label>
            <input
              id={`${formId}-customer`}
              value={customerQuery}
              onChange={(e) => {
                setCustomerQuery(e.target.value);
                setCustomerId(null);
                setCustomerListOpen(true);
              }}
              onFocus={() => setCustomerListOpen(true)}
              className={cn(fieldClass, "h-9")}
              placeholder="Search accounts…"
              disabled={submitting}
              autoComplete="off"
              autoFocus
            />
            {customerListOpen && customers && filteredCustomers.length > 0 ? (
              <ul
                className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-md border border-border/80 bg-card py-1 text-sm shadow-md"
                role="listbox"
              >
                {filteredCustomers.map((c) => (
                  <li key={c._id}>
                    <button
                      type="button"
                      className="w-full px-3 py-2 text-left text-foreground hover:bg-muted/80"
                      onMouseDown={(ev) => ev.preventDefault()}
                      onClick={() => pickCustomer(c)}
                    >
                      {c.name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              className="text-sm font-medium text-foreground"
              htmlFor={`${formId}-contact`}
            >
              Primary contact
            </label>
            <select
              id={`${formId}-contact`}
              value={primaryContactId}
              onChange={(e) => {
                const v = e.target.value;
                setPrimaryContactId(v ? (v as Id<"contacts">) : "");
              }}
              className={cn(fieldClass, "h-9")}
              disabled={submitting || !customerId || !contacts?.length}
            >
              <option value="">—</option>
              {(contacts ?? []).map((c) => (
                <option key={c._id} value={c._id}>
                  {c.displayName}
                </option>
              ))}
            </select>
            {customerId && contacts?.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No contacts linked to this customer yet.
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              className="text-sm font-medium text-foreground"
              htmlFor={`${formId}-title`}
            >
              Title <span className="text-destructive">*</span>
            </label>
            <input
              id={`${formId}-title`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="Expansion — Acme pilot"
              disabled={submitting}
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                className="text-sm font-medium text-foreground"
                htmlFor={`${formId}-value`}
              >
                Value
              </label>
              <input
                id={`${formId}-value`}
                value={valueStr}
                onChange={(e) => setValueStr(e.target.value)}
                className={cn(fieldClass, "h-9")}
                placeholder="25000"
                disabled={submitting}
                inputMode="decimal"
              />
            </div>
            <div className="space-y-1.5">
              <label
                className="text-sm font-medium text-foreground"
                htmlFor={`${formId}-currency`}
              >
                Currency
              </label>
              <input
                id={`${formId}-currency`}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className={cn(fieldClass, "h-9")}
                placeholder="USD"
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              className="text-sm font-medium text-foreground"
              htmlFor={`${formId}-stage`}
            >
              Stage
            </label>
            <select
              id={`${formId}-stage`}
              value={stage}
              onChange={(e) => setStage(normalizeStageId(e.target.value))}
              className={cn(fieldClass, "h-9")}
              disabled={submitting}
            >
              {STAGE_COLUMNS.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              className="text-sm font-medium text-foreground"
              htmlFor={`${formId}-close`}
            >
              Expected close
            </label>
            <input
              id={`${formId}-close`}
              type="datetime-local"
              value={expectedCloseLocal}
              onChange={(e) => setExpectedCloseLocal(e.target.value)}
              className={cn(fieldClass, "h-9")}
              disabled={submitting}
            />
          </div>

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              className={cn(buttonVariants({ variant: "outline" }))}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={cn(buttonVariants())}
            >
              {submitting ? "Saving…" : "Create deal"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

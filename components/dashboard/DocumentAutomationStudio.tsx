"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  Code2,
  CreditCard,
  Diff,
  FileArchive,
  FileCheck2,
  FileSearch,
  FileSignature,
  FileStack,
  History,
  Library,
  Link2,
  PenLine,
  RefreshCw,
  Search,
  Sparkles,
  SplitSquareHorizontal,
  Table2,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  analyzeContractText,
  applyFieldsToHtml,
  createBulkDocuments,
  diffLines,
  generateDocumentLayout,
  parseCsvRows,
  searchTemplatesByIntent,
  type ContractAnalysis,
  type DocumentField,
} from "@/lib/document-automation";
import { cn } from "@/lib/utils";

const input =
  "h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30";
const textarea =
  "min-h-24 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30";
const panel = "rounded-lg border border-border/60 bg-card p-4 shadow-xs";

type AuditEvent = {
  id: number;
  action: string;
  actor: string;
  timestamp: string;
};

type Version = {
  id: number;
  label: string;
  html: string;
};

const sampleContract =
  "Client shall pay a fee of $8,500 within 60 days of invoice receipt. Vendor must deliver the first milestone by June 30, 2026. The agreement includes automatic renewal unless either party cancels 30 days before renewal. Vendor shall indemnify Client for third-party claims.";

const csvSample = `clientName,projectScope,deadline,fee,signerName
Northstar Labs,Security assessment,June 30 2026,$12500,Avery Stone
Brightline Care,Website refresh,July 15 2026,$8400,Morgan Patel
Orbit Studio,Brand agreement,August 1 2026,$6200,Quinn Rivera`;

const initialAuditTrail: AuditEvent[] = [
  { id: 1, action: "Template generated from natural language", actor: "AI Builder", timestamp: "Initial draft" },
  { id: 2, action: "Client name field mapped across document", actor: "Mia Chen", timestamp: "Initial draft" },
];

function nowStamp() {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date());
}

function Stat({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Icon className="size-4 text-primary" strokeWidth={1.8} />
        {label}
      </div>
      <p className="mt-2 text-lg font-semibold tracking-tight text-foreground">{value}</p>
    </div>
  );
}

function RiskPill({ severity }: { severity: "low" | "medium" | "high" }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-medium",
        severity === "high" && "bg-destructive/12 text-destructive",
        severity === "medium" && "bg-primary/10 text-primary",
        severity === "low" && "bg-muted text-muted-foreground",
      )}
    >
      {severity}
    </span>
  );
}

function FieldRow({
  field,
  onChange,
}: {
  field: DocumentField;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{field.label}</span>
      <input className={input} value={field.value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

export function DocumentAutomationStudio() {
  const [description, setDescription] = useState(
    "Freelance agreement with client name, project scope, milestone deadline, fee, payment link, and DocuSign signature.",
  );
  const [layout, setLayout] = useState(() => generateDocumentLayout(description));
  const [fields, setFields] = useState<DocumentField[]>(layout.fields);
  const [contractText, setContractText] = useState(sampleContract);
  const [analysis, setAnalysis] = useState<ContractAnalysis>(() => analyzeContractText(sampleContract));
  const [signatureProvider, setSignatureProvider] = useState<"DocuSign" | "HelloSign">("DocuSign");
  const [signatureStatus, setSignatureStatus] = useState("Ready for embedded signing");
  const [templateQuery, setTemplateQuery] = useState("I need a freelance agreement");
  const [csv, setCsv] = useState(csvSample);
  const [activeUser, setActiveUser] = useState("Mia Chen");
  const [collabNote, setCollabNote] = useState("Taylor is editing payment terms. Sam is resolving a comment on scope.");
  const [versions, setVersions] = useState<Version[]>([
    { id: 1, label: "v1 Initial AI draft", html: layout.html },
  ]);
  const [currentVersionId, setCurrentVersionId] = useState(1);
  const [paymentMode, setPaymentMode] = useState<"Stripe" | "Invoice">("Stripe");
  const [auditTrail, setAuditTrail] = useState<AuditEvent[]>(initialAuditTrail);

  const populatedHtml = useMemo(() => applyFieldsToHtml(layout.html, fields), [fields, layout.html]);
  const templateMatches = useMemo(() => searchTemplatesByIntent(templateQuery), [templateQuery]);
  const csvRows = useMemo(() => parseCsvRows(csv), [csv]);
  const bulkDocuments = useMemo(() => createBulkDocuments(layout.html, csvRows), [csvRows, layout.html]);
  const selectedVersion = versions.find((version) => version.id === currentVersionId) ?? versions[0];
  const diff = selectedVersion ? diffLines(selectedVersion.html, layout.html).filter((line) => line.changed) : [];

  function log(action: string, actor = activeUser) {
    setAuditTrail((events) => [
      { id: events.length + 1, action, actor, timestamp: nowStamp() },
      ...events,
    ]);
  }

  function rebuildLayout() {
    const next = generateDocumentLayout(description);
    setLayout(next);
    setFields(next.fields);
    setVersions((items) => [
      ...items,
      { id: items.length + 1, label: `v${items.length + 1} AI regenerated`, html: next.html },
    ]);
    setCurrentVersionId(versions.length + 1);
    log("Document template regenerated from prompt", "AI Builder");
  }

  function updateField(index: number, value: string) {
    setFields((items) => items.map((field, i) => (i === index ? { ...field, value } : field)));
    log(`Updated variable {{${fields[index]?.key ?? "field"}}}`);
  }

  function runAnalysis() {
    setAnalysis(analyzeContractText(contractText));
    log("Contract PDF/text analyzed for terms, deadlines, obligations, and risk", "AI Analyzer");
  }

  async function handlePdfUpload(file: File | null) {
    if (!file) return;
    const bytes = await file.arrayBuffer();
    const kb = Math.max(1, Math.round(bytes.byteLength / 1024));
    const extracted = `${file.name} (${kb} KB). ${sampleContract}`;
    setContractText(extracted);
    setAnalysis(analyzeContractText(extracted));
    log(`Uploaded ${file.name} for AI contract analysis`, activeUser);
  }

  function saveVersion() {
    const id = versions.length + 1;
    setVersions((items) => [...items, { id, label: `v${id} Manual checkpoint`, html: layout.html }]);
    setCurrentVersionId(id);
    log(`Saved document version v${id}`);
  }

  function rollback(version: Version) {
    setLayout((current) => ({ ...current, html: version.html }));
    setCurrentVersionId(version.id);
    log(`Rolled document back to ${version.label}`);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
            AI Document Studio
          </h1>
          <p className="max-w-3xl text-sm leading-snug text-muted-foreground">
            Generate templates, map variables, analyze contracts, capture signatures, track versions, collaborate, and collect payment from one document workflow.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={saveVersion}>
            <History className="size-4" />
            Save version
          </Button>
          <Button type="button" onClick={rebuildLayout}>
            <Sparkles className="size-4" />
            Generate
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-5">
        <Stat icon={Code2} label="Layout outputs" value="HTML + CSS" />
        <Stat icon={Table2} label="Mapped fields" value={String(fields.length)} />
        <Stat icon={AlertTriangle} label="Risk flags" value={String(analysis.risks.length)} />
        <Stat icon={FileStack} label="Bulk docs" value={String(bulkDocuments.length)} />
        <Stat icon={Users} label="Editors online" value="3" />
      </div>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(420px,0.9fr)]">
        <div className={panel}>
          <div className="flex items-center gap-2">
            <Bot className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Natural language template builder</h2>
          </div>
          <textarea
            className={cn(textarea, "mt-3 min-h-20 w-full")}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase text-muted-foreground">
                <Code2 className="size-3.5" />
                HTML
              </div>
              <pre className="max-h-72 overflow-auto rounded-md border border-border/60 bg-muted/25 p-3 text-xs leading-relaxed text-foreground">
                {layout.html}
              </pre>
            </div>
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase text-muted-foreground">
                <SplitSquareHorizontal className="size-3.5" />
                CSS
              </div>
              <pre className="max-h-72 overflow-auto rounded-md border border-border/60 bg-muted/25 p-3 text-xs leading-relaxed text-foreground">
                {layout.css}
              </pre>
            </div>
          </div>
        </div>

        <div className={panel}>
          <div className="flex items-center gap-2">
            <FileCheck2 className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Live document preview</h2>
          </div>
          <div className="mt-3 max-h-[30rem] overflow-auto rounded-md border border-border/60 bg-white p-5 text-neutral-900">
            <style>{layout.css}</style>
            <div dangerouslySetInnerHTML={{ __html: populatedHtml }} />
          </div>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <div className={panel}>
          <div className="flex items-center gap-2">
            <Link2 className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Dynamic field mapper</h2>
          </div>
          <div className="mt-3 grid gap-3">
            {fields.map((field, index) => (
              <FieldRow key={field.key} field={field} onChange={(value) => updateField(index, value)} />
            ))}
          </div>
        </div>

        <div className={panel}>
          <div className="flex items-center gap-2">
            <FileSearch className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">AI contract analyzer</h2>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              className={cn(input, "min-w-0 flex-1")}
              type="file"
              accept="application/pdf"
              onChange={(event) => void handlePdfUpload(event.target.files?.[0] ?? null)}
            />
            <Button type="button" variant="outline" onClick={runAnalysis}>
              <RefreshCw className="size-4" />
              Analyze
            </Button>
          </div>
          <textarea className={cn(textarea, "mt-3 w-full")} value={contractText} onChange={(event) => setContractText(event.target.value)} />
          <div className="mt-3 space-y-3 text-sm">
            <div>
              <p className="font-medium">Deadlines</p>
              <ul className="mt-1 space-y-1 text-muted-foreground">
                {analysis.deadlines.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
            <div>
              <p className="font-medium">Obligations</p>
              <ul className="mt-1 space-y-1 text-muted-foreground">
                {analysis.obligations.slice(0, 3).map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
            <div className="space-y-2">
              {analysis.risks.map((risk) => (
                <div key={risk.label} className="rounded-md border border-border/60 p-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">{risk.label}</p>
                    <RiskPill severity={risk.severity} />
                  </div>
                  <p className="mt-1 text-muted-foreground">{risk.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={panel}>
          <div className="flex items-center gap-2">
            <FileSignature className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Signature and payment</h2>
          </div>
          <div className="mt-3 grid gap-3">
            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">E-sign provider</span>
              <select className={input} value={signatureProvider} onChange={(event) => setSignatureProvider(event.target.value as "DocuSign" | "HelloSign")}>
                <option>DocuSign</option>
                <option>HelloSign</option>
              </select>
            </label>
            <div className="rounded-md border border-dashed border-border p-4">
              <PenLine className="mb-4 size-5 text-primary" />
              <div className="h-16 rounded-md border border-border/70 bg-muted/20 p-3 font-serif text-2xl italic text-foreground">
                {fields.find((field) => field.key === "signerName")?.value ?? "Signature"}
              </div>
              <Button
                type="button"
                className="mt-3"
                onClick={() => {
                  setSignatureStatus(`Embedded ${signatureProvider} envelope created`);
                  log(`Created ${signatureProvider} signing envelope`);
                }}
              >
                <FileSignature className="size-4" />
                Send for signature
              </Button>
              <p className="mt-2 text-xs text-muted-foreground">{signatureStatus}</p>
            </div>
            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Payment integration</span>
              <select className={input} value={paymentMode} onChange={(event) => setPaymentMode(event.target.value as "Stripe" | "Invoice")}>
                <option>Stripe</option>
                <option>Invoice</option>
              </select>
            </label>
            <Button type="button" variant="outline" onClick={() => log(`${paymentMode} collection block embedded`)}>
              <CreditCard className="size-4" />
              Embed payment block
            </Button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <div className={panel}>
          <div className="flex items-center gap-2">
            <Library className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">AI template library search</h2>
          </div>
          <div className="mt-3 flex gap-2">
            <Search className="mt-2 size-4 shrink-0 text-muted-foreground" />
            <input className={cn(input, "min-w-0 flex-1")} value={templateQuery} onChange={(event) => setTemplateQuery(event.target.value)} />
          </div>
          <div className="mt-3 space-y-2">
            {templateMatches.map((template) => (
              <button
                type="button"
                key={template.id}
                className="w-full rounded-md border border-border/60 p-3 text-left transition-colors hover:bg-muted/30"
                onClick={() => {
                  setDescription(template.description);
                  log(`Template selected: ${template.name}`);
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{template.name}</p>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{template.category}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{template.description}</p>
              </button>
            ))}
          </div>
        </div>

        <div className={panel}>
          <div className="flex items-center gap-2">
            <FileArchive className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Bulk document creation</h2>
          </div>
          <textarea className={cn(textarea, "mt-3 w-full")} value={csv} onChange={(event) => setCsv(event.target.value)} />
          <div className="mt-3 space-y-2">
            {bulkDocuments.map((document) => (
              <div key={document.id} className="flex items-center justify-between gap-3 rounded-md border border-border/60 p-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{document.title}</p>
                  <p className="text-xs text-muted-foreground">{document.html.length} characters generated</p>
                </div>
                <Check className="size-4 text-primary" />
              </div>
            ))}
          </div>
        </div>

        <div className={panel}>
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Real-time collaboration</h2>
          </div>
          <label className="mt-3 grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Active user</span>
            <input className={input} value={activeUser} onChange={(event) => setActiveUser(event.target.value)} />
          </label>
          <textarea className={cn(textarea, "mt-3 w-full")} value={collabNote} onChange={(event) => setCollabNote(event.target.value)} />
          <div className="mt-3 rounded-md border border-border/60 p-3 text-sm">
            <div className="flex items-center gap-2 font-medium">
              <Diff className="size-4 text-primary" />
              Conflict resolution queue
            </div>
            <p className="mt-2 text-muted-foreground">{collabNote}</p>
            <Button type="button" variant="outline" className="mt-3" onClick={() => log("Resolved collaboration conflict")}>
              Resolve conflict
            </Button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.7fr)]">
        <div className={panel}>
          <div className="flex items-center gap-2">
            <History className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Version control and rollback</h2>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-[240px_1fr]">
            <div className="space-y-2">
              {versions.map((version) => (
                <button
                  type="button"
                  key={version.id}
                  className={cn(
                    "w-full rounded-md border p-2 text-left text-sm transition-colors",
                    version.id === currentVersionId ? "border-primary/40 bg-primary/10" : "border-border/60 hover:bg-muted/30",
                  )}
                  onClick={() => setCurrentVersionId(version.id)}
                >
                  {version.label}
                </button>
              ))}
            </div>
            <div className="rounded-md border border-border/60 p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">Diff against current template</p>
                {selectedVersion ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => rollback(selectedVersion)}>
                    Roll back
                  </Button>
                ) : null}
              </div>
              <div className="mt-3 max-h-56 overflow-auto text-xs">
                {diff.length ? diff.map((line) => (
                  <div key={line.line} className="grid gap-1 border-b border-border/40 py-2 last:border-0">
                    <p className="font-medium text-muted-foreground">Line {line.line}</p>
                    <p className="rounded bg-destructive/10 px-2 py-1 text-destructive">- {line.previous || "(blank)"}</p>
                    <p className="rounded bg-primary/10 px-2 py-1 text-primary">+ {line.current || "(blank)"}</p>
                  </div>
                )) : <p className="text-muted-foreground">No differences from the selected version.</p>}
              </div>
            </div>
          </div>
        </div>

        <div className={panel}>
          <div className="flex items-center gap-2">
            <FileCheck2 className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Audit trail</h2>
          </div>
          <div className="mt-3 max-h-72 space-y-2 overflow-auto">
            {auditTrail.map((event) => (
              <div key={event.id} className="rounded-md border border-border/60 p-2 text-sm">
                <p className="font-medium">{event.action}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {event.actor} - {event.timestamp}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

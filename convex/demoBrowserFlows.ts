/**
 * Scripted steps for the browser demo simulation (`startSimulatedRun`).
 * Lives under `convex/` so the Convex bundler always includes it.
 */

export type SimulatedBrowserStep = {
  phase: string;
  url: string;
  title: string;
  actionLine: string;
  screenshotSeed: string;
  delayMs: number;
  agentThinking: string;
  agentEvalPreviousGoal: string;
  agentMemory: string;
  agentNextGoal: string;
  interactionSummary: string;
};

const SCHEDULER_ORIGIN = "https://portal-demo.actualizer.local";

function schedulingAssistantFlow(): SimulatedBrowserStep[] {
  return [
    {
      phase: "navigating",
      url: `${SCHEDULER_ORIGIN}/login`,
      title: "CareConnect Scheduler — Sign in",
      actionLine: "Opened SSO-gated scheduler staging tenant",
      screenshotSeed: "sched-login",
      delayMs: 900,
      agentThinking:
        "I need an authenticated session before any PHI-adjacent search. Staging uses mock SSO—I'll complete the provider login banner then continue.",
      agentEvalPreviousGoal: "N/A (run start)",
      agentMemory:
        "Tenant: Northwell Demo · Locale: America/Chicago · Patient MRN (test): 998877.",
      agentNextGoal:
        "Dismiss the maintenance banner and land on the scheduling hub.",
      interactionSummary: `{"tool":"observe","target":"#maintenance-banner","note":"Read-only; staging notice through Apr 2026"}`,
    },
    {
      phase: "acting",
      url: `${SCHEDULER_ORIGIN}/hub`,
      title: "Scheduling hub",
      actionLine: "Launched multi-facility appointment search",
      screenshotSeed: "sched-hub",
      delayMs: 780,
      agentThinking:
        "Default facility was wrong (inpatient). Switch to 'Ambulatory — River East' so slot grids match the intake form.",
      agentEvalPreviousGoal: "Login state stable; idle on dashboard cards.",
      agentMemory:
        "Constraints from NL task: modality outpt, Dr. Patel or equipotent, patient prefers Tue/Thu PM.",
      agentNextGoal:
        "Open patient context tray and verify MRN matches demo profile.",
      interactionSummary: `{"sequence":[
  {"action":"click","selector":"[data-test=facility-switcher]","value":"Ambulatory — River East"},
  {"action":"click","selector":"a[href*='appointment-search']"}
]}`,
    },
    {
      phase: "acting",
      url: `${SCHEDULER_ORIGIN}/patients/998877`,
      title: "Patient chart — Demographics",
      actionLine: "Verified demographics & coverage snapshot",
      screenshotSeed: "sched-patient",
      delayMs: 820,
      agentThinking:
        "Flag: subscriber id ends in 01—likely stale. I'll still proceed but attach a note for billing to refresh eligibility.",
      agentEvalPreviousGoal: "Facility and search module loaded without errors.",
      agentMemory:
        "Active problems: HTN (controlled). No infection control flags. Language: English.",
      agentNextGoal:
        "Pivot to slot search with visit type 'New patient — specialty follow-up'.",
      interactionSummary: `{"tool":"read_panel","panel":"coverage","extracted":{"plan":"PPO Silver","pcp_required":false}}`,
    },
    {
      phase: "acting",
      url: `${SCHEDULER_ORIGIN}/search`,
      title: "Appointment search — Filters",
      actionLine: "Applied provider, modality, and date-window filters",
      screenshotSeed: "sched-filters",
      delayMs: 850,
      agentThinking:
        "Patel's column is near capacity. Widening to 'any cardiology NP' within 10 mi keeps SLAs while respecting triage.",
      agentEvalPreviousGoal: "Patient context confirmed; navigation to search succeeded.",
      agentMemory:
        "Original ask: Dr. Patel. Fallback chain: Patel → Chen NP → open pool.",
      agentNextGoal:
        "Execute search; rank first three viable openings by travel time proxy.",
      interactionSummary: `{"filters_applied":{
  "visit_type":"NEW_SPEC_FU",
  "provider_scope":["Patel MD","Chen NP"],
  "window":"next_14d",
  "sessions":"in_person_only"
}}`,
    },
    {
      phase: "observing",
      url: `${SCHEDULER_ORIGIN}/search/results`,
      title: "Slot results (18 matches)",
      actionLine: "Ranked slots; flagged conflicts with existing hold",
      screenshotSeed: "sched-results",
      delayMs: 900,
      agentThinking:
        "Row 4 overlaps an anesthesia hold on the same limb—skip. Top pick: Thu 3:20p meets preference and room resource rules.",
      agentEvalPreviousGoal:
        "Filter query returned unblocked grid except noted hold.",
      agentMemory:
        "Selected candidate id SLOT-44F9A. Backup: Wed 8:10a (earlier but farther site).",
      agentNextGoal:
        "Open book dialog and attach reason for visit + intake packet flags.",
      interactionSummary: `{"ranked":[{"slot_id":"SLOT-44F9A","start":"2026-05-01T20:20:00Z","score":0.92},{"slot_id":"SLOT-51B2","start":"2026-04-30T13:10:00Z","score":0.81}]}`,
    },
    {
      phase: "acting",
      url: `${SCHEDULER_ORIGIN}/book`,
      title: "Book visit — Confirmation draft",
      actionLine: "Prefilled reason for visit; confirmed tele-nurse prereqs",
      screenshotSeed: "sched-book",
      delayMs: 880,
      agentThinking:
        "Consent teleforms are current (signed 12d ago). I'll complete booking without duplicating questionnaires.",
      agentEvalPreviousGoal: "Slot hold acquired (TTL 120s).",
      agentMemory:
        "Visit length 40m per template; buffer 10m before for vitals queue.",
      agentNextGoal:
        "Submit book; capture confirmation artifact IDs for CRM sync.",
      interactionSummary: `{"action":"fill_form","fields":{
  "reason":"Cardiology f/u — palpitations, Holter pending",
  "interpreter":false,
  "transport":null
}}`,
    },
    {
      phase: "extracting",
      url: `${SCHEDULER_ORIGIN}/confirmation`,
      title: "Appointment confirmed",
      actionLine: "Persisted confirmation JSON + ICS handoff token",
      screenshotSeed: "sched-confirmed",
      delayMs: 760,
      agentThinking:
        "All required fields present. I'll normalize timestamps to ISO-8601 UTC for the webhook payload your CRM expects.",
      agentEvalPreviousGoal: "Booking API returned 201 with confirmation bundle.",
      agentMemory:
        "confirmationId: CC-7Q8M-992 · checkout token valid 15m for portal deep-link.",
      agentNextGoal:
        "Emit structured capture rows and close the automation run cleanly.",
      interactionSummary: `{"emit_capture":{
  "confirmationId":"CC-7Q8M-992",
  "startIso":"2026-05-01T20:20:00.000Z",
  "endIso":"2026-05-01T21:00:00.000Z",
  "location":"River East — Cardiology Suite 3",
  "providerName":"Dr. Anika Patel",
  "copayNotes":"$40 specialist — collected at check-in per plan"
}}`,
    },
  ];
}

function genericBrowserFlow(workerLabel: string): SimulatedBrowserStep[] {
  const seed = encodeURIComponent(workerLabel.slice(0, 24) || "demo");
  return [
    {
      phase: "navigating",
      url: "https://ops-portal.example.internal/pipelines",
      title: "Ops portal — Pipelines",
      actionLine: "Authenticated into read-only ops workspace",
      screenshotSeed: `ops-${seed}-1`,
      delayMs: 720,
      agentThinking: `Starting simulated walkthrough for "${workerLabel}". Establishing session and workspace context.`,
      agentEvalPreviousGoal: "N/A (run start)",
      agentMemory: "Mode: simulation · No outbound mutations to production systems.",
      agentNextGoal: "Load the workload queue and classify top items by SLA risk.",
      interactionSummary: `{"tool":"session","workspace":"read_only_demo","trace_id":"sim-${seed}"}`,
    },
    {
      phase: "observing",
      url: "https://ops-portal.example.internal/pipelines/queue",
      title: "Queue — SLA view",
      actionLine: "Scored queue by deadline proximity and owner availability",
      screenshotSeed: `ops-${seed}-2`,
      delayMs: 800,
      agentThinking:
        "Two items breach in <45m. I'll drill into the riskiest without reassigning yet—need evidence from activity log.",
      agentEvalPreviousGoal: "Queue snapshot fetched; 14 open, 3 warming.",
      agentMemory: "Riskiest: TASK-7781 (vendor callback outstanding).",
      agentNextGoal: "Open TASK-7781 detail drawer and extract blocker summary.",
      interactionSummary: `{"ordered":[{"id":"TASK-7781","risk":"high"},{"id":"TASK-6610","risk":"medium"}]}`,
    },
    {
      phase: "acting",
      url: "https://ops-portal.example.internal/tasks/TASK-7781",
      title: "Task detail — TASK-7781",
      actionLine: "Parsed activity timeline; drafted stakeholder note",
      screenshotSeed: `ops-${seed}-3`,
      delayMs: 880,
      agentThinking:
        "Root cause is missing API callback signature—not people capacity. Note will suggest rotating webhook secret and replaying last payload.",
      agentEvalPreviousGoal: "Detail view interactive; comments stream loaded.",
      agentMemory: "Vendor: LarkSP · Last ping 22m ago · Owner: on-call SRE.",
      agentNextGoal: "Attach structured summary block for dashboard consumers.",
      interactionSummary: `{"comment_draft":"Blocked on 401 from LarkSP callback — rotate signing key per runbook 4.2; replay event evt_19aac."}`,
    },
    {
      phase: "acting",
      url: "https://ops-portal.example.internal/tasks/TASK-7781/automation",
      title: "Lightweight automation — Safe mode",
      actionLine: "Ran guarded checklist (no side effects) and captured deltas",
      screenshotSeed: `ops-${seed}-4`,
      delayMs: 840,
      agentThinking:
        "Safe mode prevents POST. I'll snapshot field diffs the human approver can apply in one click later.",
      agentEvalPreviousGoal: "Automation sandbox healthy; diff engine returned 6 lines.",
      agentMemory: "Diff highlights: priority bumped P2→P1; tag 'vendor' added.",
      agentNextGoal: "Package capture payload for handoff.",
      interactionSummary: `{"safe_mode":true,"diff_lines":6,"would_apply":["set_priority:P1","add_tags:[vendor]"]}`,
    },
    {
      phase: "extracting",
      url: "https://ops-portal.example.internal/handoff",
      title: "Handoff summary",
      actionLine: "Emitted JSON handoff + audit trail hash",
      screenshotSeed: `ops-${seed}-5`,
      delayMs: 700,
      agentThinking:
        "Run complete. Hashing transcript for audit—downstream BI can join on task id + hash.",
      agentEvalPreviousGoal: "All steps executed without sandbox violations.",
      agentMemory: "audit_hash: sim_demo_7f3a…",
      agentNextGoal: "Finalize task row and release UI lease.",
      interactionSummary: `{"handoff":{"taskId":"TASK-7781","summary":"Vendor callback auth failure; recommend key rotation + replay","audit_hash":"sim_demo_7f3a91"}}`,
    },
  ];
}

export function buildSimulatedStepsFromWorker(worker: {
  name: string;
  configuration: Record<string, unknown>;
}): SimulatedBrowserStep[] {
  const cfg =
    worker.configuration && typeof worker.configuration === "object"
      ? (worker.configuration as Record<string, unknown>)
      : {};
  const templateId =
    typeof cfg.templateId === "string" ? cfg.templateId : undefined;
  const role = typeof cfg.role === "string" ? cfg.role : undefined;

  if (
    templateId === "scheduling_assistant" ||
    role === "scheduling_assistant"
  ) {
    return schedulingAssistantFlow();
  }

  return genericBrowserFlow(worker.name);
}

type LegacySimStep = {
  url: string;
  title: string;
  actionLine: string;
  screenshotSeed: string;
};

export function enrichLegacyCompiledSteps(
  steps: LegacySimStep[],
): SimulatedBrowserStep[] {
  const n = steps.length;
  return steps.map((s, i) => {
    const phase =
      i === 0 ? "navigating" : i === n - 1 ? "extracting" : "acting";
    return {
      phase,
      url: s.url,
      title: s.title,
      actionLine: s.actionLine,
      screenshotSeed: s.screenshotSeed,
      delayMs: 820,
      agentThinking: `Step ${i + 1} of ${n}: interpreting viewport and choosing the next safe action.`,
      agentEvalPreviousGoal:
        i === 0
          ? "N/A (run start)"
          : `Prior step completed: ${steps[i - 1]!.actionLine}`,
      agentMemory: `Compiled scenario index ${i + 1}.`,
      agentNextGoal:
        i === n - 1
          ? "Finalize captures and close the browser session."
          : `Advance toward: ${steps[i + 1]!.title}`,
      interactionSummary: JSON.stringify(
        { step: i + 1, total: n, focus: s.actionLine },
        null,
        0,
      ),
    };
  });
}

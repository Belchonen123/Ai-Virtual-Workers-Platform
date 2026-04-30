import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** JSON-style object map (string keys, arbitrary nested JSON via Convex validators). */
const jsonObject = v.record(v.string(), v.any());

const taskType = v.union(v.literal("voice"), v.literal("browser"));

const callDirection = v.union(v.literal("inbound"), v.literal("outbound"));

const exceptionSeverity = v.union(
  v.literal("low"),
  v.literal("medium"),
  v.literal("high"),
  v.literal("critical"),
);

export default defineSchema({
  workers: defineTable({
    name: v.string(),
    type: v.string(),
    status: v.string(),
    description: v.string(),
    /** Worker-specific settings (JSON object). */
    configuration: jsonObject,
    /** Retell AI voice agent id when this worker handles phone calls. */
    retellAgentId: v.optional(v.string()),
    /** Browser Use / browser automation settings (JSON object). */
    browserUseConfig: v.optional(jsonObject),
    /** Unix ms when the worker record was created. */
    createdAt: v.number(),
    /** Unix ms of last run; omitted if never run. */
    lastRun: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_type", ["type"])
    .index("by_createdAt", ["createdAt"]),

  tasks: defineTable({
    workerId: v.id("workers"),
    taskType: taskType,
    status: v.string(),
    /** What initiated the run (e.g. "schedule", "api", "manual"). */
    triggerSource: v.string(),
    /** Unix ms when execution began; omit if queued / not yet started. */
    startedAt: v.optional(v.number()),
    /** Unix ms when execution finished successfully or with error. */
    completedAt: v.optional(v.number()),
    /** Wall-clock duration in ms (often completedAt - startedAt). */
    duration: v.optional(v.number()),
    /** Estimated or billed cost in your billing currency (e.g. USD). */
    cost: v.optional(v.number()),
    /** Call / voice transcript when taskType is voice. */
    transcript: v.optional(v.string()),
    /** Failure details when status indicates error. */
    errorMessage: v.optional(v.string()),
  })
    .index("by_workerId", ["workerId"])
    .index("by_workerId_startedAt", ["workerId", "startedAt"])
    .index("by_status", ["status"])
    .index("by_taskType", ["taskType"]),

  /** Companies / accounts your workers engage with. */
  customers: defineTable({
    name: v.string(),
    domain: v.optional(v.string()),
    industry: v.optional(v.string()),
    /** e.g. prospect, active, churned */
    status: v.string(),
    planTier: v.optional(v.string()),
    notes: v.optional(v.string()),
    /** Id in external CRM if synced */
    externalId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"])
    .index("by_domain", ["domain"]),

  /** People associated with customers (leads, buyers, ops contacts). */
  contacts: defineTable({
    customerId: v.optional(v.id("customers")),
    /** Primary label in UI (often "First Last" or role). */
    displayName: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    jobTitle: v.optional(v.string()),
    /** e.g. new, qualified, meeting_set, customer */
    leadStage: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_customerId", ["customerId"])
    .index("by_email", ["email"])
    .index("by_phone", ["phone"])
    .index("by_createdAt", ["createdAt"]),

  /** One row per phone conversation tied to workers / tasks / CRM records. */
  callLogs: defineTable({
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    direction: callDirection,
    fromNumber: v.string(),
    toNumber: v.string(),
    startedAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    durationMs: v.optional(v.number()),
    /** e.g. completed, no_answer, voicemail, failed */
    disposition: v.string(),
    summary: v.optional(v.string()),
    retellCallId: v.optional(v.string()),
    recordingUrl: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_customerId_startedAt", ["customerId", "startedAt"])
    .index("by_contactId_startedAt", ["contactId", "startedAt"])
    .index("by_workerId_startedAt", ["workerId", "startedAt"])
    .index("by_taskId", ["taskId"])
    .index("by_retellCallId", ["retellCallId"]),

  /**
   * Realtime-ish view of an active Retell phone call (updated via webhooks + client poll).
   * Rows are created when an outbound test call starts; `transcript` streams from Retell.
   */
  voiceLiveCalls: defineTable({
    retellCallId: v.string(),
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    /** dialing | connected | talking | completed */
    uiPhase: v.string(),
    transcript: v.string(),
    retellCallStatus: v.string(),
    disconnectionReason: v.optional(v.string()),
    startTimestamp: v.optional(v.number()),
    endTimestamp: v.optional(v.number()),
    updatedAt: v.number(),
    createdAt: v.number(),
  }).index("by_retellCallId", ["retellCallId"]),

  /** Structured payloads extracted during voice or browser runs (forms, APIs, parsers). */
  capturedData: defineTable({
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    /** e.g. form_fields, pricing_table, retell_tool_result, task_structured_extract */
    kind: v.string(),
    label: v.optional(v.string()),
    sourceUrl: v.optional(v.string()),
    /** LLM-extracted key facts for dashboards (plain strings). */
    structuredFields: v.optional(v.record(v.string(), v.string())),
    /** One-line outcome from structured extraction. */
    extractionSummary: v.optional(v.string()),
    payload: jsonObject,
    capturedAt: v.number(),
  })
    .index("by_taskId", ["taskId"])
    .index("by_workerId_capturedAt", ["workerId", "capturedAt"])
    .index("by_customerId_capturedAt", ["customerId", "capturedAt"])
    .index("by_contactId_capturedAt", ["contactId", "capturedAt"])
    .index("by_kind", ["kind"]),

  /** Ops issues: automation failures, escalations, data problems. */
  exceptions: defineTable({
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    severity: exceptionSeverity,
    /** e.g. automation_failure, compliance, escalation, data_quality */
    category: v.string(),
    /** open, acknowledged, resolved, dismissed */
    status: v.string(),
    title: v.string(),
    detail: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
    context: v.optional(jsonObject),
    createdAt: v.number(),
    resolvedAt: v.optional(v.number()),
    resolvedBy: v.optional(v.string()),
    /** Ops: how this was handled (editable on the exception detail screen). */
    resolutionNotes: v.optional(v.string()),
  })
    .index("by_status", ["status"])
    .index("by_status_severity", ["status", "severity"])
    .index("by_workerId", ["workerId"])
    .index("by_taskId", ["taskId"])
    .index("by_customerId", ["customerId"])
    .index("by_createdAt", ["createdAt"]),

  /** Key-value workspace settings (e.g. outbound webhook URL). */
  settingsKV: defineTable({
    key: v.string(),
    value: v.string(),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  /** Public-site demo runs (templates + custom scenarios). */
  demoSessions: defineTable({
    kind: v.union(v.literal("template"), v.literal("custom")),
    templateId: v.optional(v.string()),
    visitorPhone: v.optional(v.string()),
    scenarioText: v.optional(v.string()),
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    retellCallId: v.optional(v.string()),
    status: v.string(),
    createdAt: v.number(),
  }).index("by_createdAt", ["createdAt"]),

  /** Chatbot and marketing leads. */
  leads: defineTable({
    name: v.optional(v.string()),
    email: v.string(),
    company: v.optional(v.string()),
    intent: v.optional(v.string()),
    notes: v.optional(v.string()),
    source: v.string(),
    createdAt: v.number(),
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_email", ["email"]),

  /**
   * Streaming UI state for simulated (or future SDK) browser automation.
   * Updated stepwise while a browser task runs.
   */
  browserLiveSessions: defineTable({
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    phase: v.string(),
    currentUrl: v.optional(v.string()),
    currentTitle: v.optional(v.string()),
    /** Placeholder or CDN URL for demo screenshot frames. */
    screenshotUrl: v.optional(v.string()),
    /** Latest frame from Browser Use (preferred over screenshotUrl when set). */
    screenshotStorageId: v.optional(v.id("_storage")),
    stepNumber: v.optional(v.number()),
    agentThinking: v.optional(v.string()),
    agentEvalPreviousGoal: v.optional(v.string()),
    agentMemory: v.optional(v.string()),
    agentNextGoal: v.optional(v.string()),
    interactionSummary: v.optional(v.string()),
    /** Short human-readable line: what the browser is doing now. */
    actionLine: v.optional(v.string()),
    log: v.string(),
    updatedAt: v.number(),
    createdAt: v.number(),
  }).index("by_taskId", ["taskId"]),
});

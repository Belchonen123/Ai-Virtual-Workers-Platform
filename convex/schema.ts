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
  workspaces: defineTable({
    name: v.string(),
    slug: v.string(),
    createdAt: v.number(),
    /** Clerk user id of the account this workspace belongs to. Absent on the shared demo workspace. */
    ownerId: v.optional(v.string()),
    /** Default From: for Resend (must be a verified sender). */
    defaultOutboundEmailFrom: v.optional(v.string()),
    /** Appended to outbound SMS (e.g. "Reply STOP to opt out."). */
    smsComplianceFooter: v.optional(v.string()),
    /** Self-attestation: brand/campaign registered for A2P 10DLC — required for bulk SMS sends in app layer. */
    a2p10dlcSelfAttested: v.optional(v.boolean()),
    /** P4.4 / P9.3 — Public branding (landing pages, future surfaces). */
    brandLogoUrl: v.optional(v.string()),
    /** CSS hex e.g. #0f172a — accent for CTAs and focus on hosted pages. */
    brandPrimaryHex: v.optional(v.string()),
    /**
     * P11.4 — Workspace merge values (templates, workflows). Top-level string keys
     * become `{{workspace.yourKey}}` alongside built-in workspace fields.
     */
    customValues: v.optional(jsonObject),
    /**
     * P15.1 — Appended to the system prompt for contact “next best action” suggestions
     * (e.g. homecare vs real-estate tone and priorities).
     */
    aiNextActionGuidance: v.optional(v.string()),
  })
    .index("by_slug", ["slug"])
    .index("by_ownerId", ["ownerId"]),

  /**
   * P15.1 — Cached Claude suggestion per contact (short TTL to limit API spend).
   */
  contactAiSuggestions: defineTable({
    contactId: v.id("contacts"),
    workspaceId: v.id("workspaces"),
    validUntil: v.number(),
    generatedAt: v.number(),
    action: v.union(
      v.literal("send_sms"),
      v.literal("schedule_call"),
      v.literal("send_email"),
      v.literal("wait"),
      v.literal("escalate"),
    ),
    reason: v.string(),
    draftBody: v.optional(v.string()),
    draftSubject: v.optional(v.string()),
    model: v.optional(v.string()),
  }).index("by_contactId", ["contactId"]),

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
    /** Notes the worker works from (prices, hours, policies). See also `workerFiles`. */
    knowledge: v.optional(v.string()),
    /** Unix ms when the worker record was created. */
    createdAt: v.number(),
    /** Unix ms of last run; omitted if never run. */
    lastRun: v.optional(v.number()),
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_status", ["status"])
    .index("by_type", ["type"])
    .index("by_createdAt", ["createdAt"]),

  /** Files uploaded for a worker; `text` is what the worker actually reads. */
  workerFiles: defineTable({
    workerId: v.id("workers"),
    storageId: v.id("_storage"),
    name: v.string(),
    size: v.number(),
    contentType: v.string(),
    /** processing | ready | failed */
    status: v.string(),
    text: v.optional(v.string()),
    error: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_workerId", ["workerId"]),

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
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_workerId", ["workerId"])
    .index("by_workerId_startedAt", ["workerId", "startedAt"])
    .index("by_status", ["status"])
    .index("by_taskType", ["taskType"]),

  /** Companies / accounts your workers engage with. */
  customers: defineTable({
    name: v.string(),
    /** Lower-cased trimmed `name` for indexed lookup (findOrCreateByName). */
    nameKey: v.optional(v.string()),
    domain: v.optional(v.string()),
    industry: v.optional(v.string()),
    /** e.g. prospect, active, churned */
    status: v.string(),
    planTier: v.optional(v.string()),
    notes: v.optional(v.string()),
    /** Id in external CRM if synced */
    externalId: v.optional(v.string()),
    /** voice_inbound | voice_outbound | browser | chatbot | manual | imported */
    firstSeenSource: v.optional(v.string()),
    /** Denormalized list stats (maintained at write + backfill). */
    contactCount: v.optional(v.number()),
    callCount: v.optional(v.number()),
    capturedCount: v.optional(v.number()),
    openExceptionCount: v.optional(v.number()),
    lastActivityAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"])
    .index("by_domain", ["domain"])
    .index("by_nameKey", ["nameKey"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["domain", "status"],
    }),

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
    /** Normalized E.164 phone (e.g. +15551234567). */
    phoneE164: v.optional(v.string()),
    /** Company name from extraction (even when not linked to customers). */
    company: v.optional(v.string()),
    /** Unix ms when the last call ended. */
    lastCallAt: v.optional(v.number()),
    /** One-line summary of last call (cap ~280 chars in app layer). */
    lastCallSummary: v.optional(v.string()),
    /** booked | info_only | objection | voicemail | failed | other */
    lastCallDisposition: v.optional(v.string()),
    /** voice_inbound | voice_outbound | browser | chatbot | manual | imported */
    firstSeenSource: v.optional(v.string()),
    /** Per-workspace custom field key/values. */
    customFields: v.optional(v.record(v.string(), v.string())),
    /** Soft-delete; omit/false = active in CRM lists. */
    archived: v.optional(v.boolean()),
    /** P8.4 — SMS opt-out (STOP keywords / compliance). */
    optedOutSms: v.optional(v.boolean()),
    /** P8.4 — Email opt-out (unsubscribe link / one-click). */
    optedOutEmail: v.optional(v.boolean()),
    /** P8.4 — When the contact last changed opt-out state (subscribe or unsubscribe). */
    optedOutAt: v.optional(v.number()),
    /** P8.4 — e.g. stop_keyword | unsubscribe_link | manual */
    optOutReason: v.optional(v.string()),
    /** Phone opt-out. Follow-up calls must not dial this contact. */
    optedOutCalls: v.optional(v.boolean()),
    /** 0–100 qualification score maintained by the virtual worker. */
    leadScore: v.optional(v.number()),
    /** hot | warm | cold | do_not_contact */
    leadScoreLabel: v.optional(v.string()),
    /** @deprecated Prefer optedOutEmail; kept for backward compatibility. */
    marketingOptOutEmail: v.optional(v.boolean()),
    /** @deprecated Prefer optedOutSms; kept for backward compatibility. */
    marketingOptOutSms: v.optional(v.boolean()),
    /** callLogs + capturedData rows linked to this contact (denormalized). */
    interactionCount: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_customerId", ["customerId"])
    .index("by_workspace", ["workspaceId"])
    .index("by_email", ["email"])
    .index("by_phone", ["phone"])
    .index("by_phoneE164", ["phoneE164"])
    .index("by_createdAt", ["createdAt"])
    .searchIndex("search_displayName", {
      searchField: "displayName",
      filterFields: ["email", "phoneE164", "archived"],
    }),

  /**
   * P11.2 — Saved segment filters (contacts, deals, appointments).
   * filterGroup: { logic: "AND"|"OR", filters: (Filter | FilterGroup)[] }; Filter uses P6.6 ops.
   */
  smartLists: defineTable({
    workspaceId: v.id("workspaces"),
    /** "contact" | "deal" | "appointment" */
    entity: v.string(),
    name: v.string(),
    filterGroup: jsonObject,
    sortBy: v.optional(v.string()),
    sortDir: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_workspaceId_entity", ["workspaceId", "entity"]),

  /**
   * P11.3 — Workspace tag registry (color, label); contact.tags[] remains source of truth.
   */
  tags: defineTable({
    workspaceId: v.id("workspaces"),
    /** Lowercase normalized */
    key: v.string(),
    label: v.string(),
    color: v.string(),
    contactCount: v.number(),
    description: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_workspaceId_key", ["workspaceId", "key"])
    .index("by_workspaceId", ["workspaceId"]),

  /** CRM note timeline (contact, account, or call-scoped). */
  notes: defineTable({
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    taskId: v.optional(v.id("tasks")),
    body: v.string(),
    author: v.optional(v.string()),
    pinned: v.optional(v.boolean()),
    createdAt: v.number(),
    updatedAt: v.number(),
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_contactId_createdAt", ["contactId", "createdAt"])
    .index("by_customerId_createdAt", ["customerId", "createdAt"])
    .searchIndex("search_body", {
      searchField: "body",
      filterFields: ["contactId", "customerId"],
    }),

  /** Follow-up tasks / reminders (e.g. “call Friday 3pm”). */
  followUps: defineTable({
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    title: v.string(),
    dueAt: v.number(),
    completedAt: v.optional(v.number()),
    completedBy: v.optional(v.string()),
    priority: v.optional(v.string()),
    createdAt: v.number(),
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_contactId_dueAt", ["contactId", "dueAt"])
    .index("by_customerId_dueAt", ["customerId", "dueAt"])
    .index("by_dueAt", ["dueAt"]),

  /** Deal pipeline rows tied to a customer account. */
  deals: defineTable({
    customerId: v.id("customers"),
    primaryContactId: v.optional(v.id("contacts")),
    title: v.string(),
    stage: v.string(),
    value: v.optional(v.number()),
    currency: v.optional(v.string()),
    expectedCloseAt: v.optional(v.number()),
    closedAt: v.optional(v.number()),
    notes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_customerId", ["customerId"])
    .index("by_stage", ["stage"])
    .index("by_expectedCloseAt", ["expectedCloseAt"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["customerId", "stage"],
    }),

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
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_customerId_startedAt", ["customerId", "startedAt"])
    .index("by_contactId_startedAt", ["contactId", "startedAt"])
    .index("by_workerId_startedAt", ["workerId", "startedAt"])
    .index("by_taskId", ["taskId"])
    .index("by_retellCallId", ["retellCallId"])
    .index("by_createdAt", ["createdAt"]),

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
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_retellCallId", ["retellCallId"])
    .index("by_taskId", ["taskId"]),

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
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_taskId", ["taskId"])
    .index("by_workerId_capturedAt", ["workerId", "capturedAt"])
    .index("by_customerId_capturedAt", ["customerId", "capturedAt"])
    .index("by_contactId_capturedAt", ["contactId", "capturedAt"])
    .index("by_kind", ["kind"])
    .index("by_capturedAt", ["capturedAt"]),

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
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_status", ["status"])
    .index("by_status_severity", ["status", "severity"])
    .index("by_workerId", ["workerId"])
    .index("by_taskId", ["taskId"])
    .index("by_customerId", ["customerId"])
    .index("by_createdAt", ["createdAt"]),

  /**
   * Workspace-level definitions for custom fields on CRM entities.
   * Values live on documents (e.g. contacts.customFields) keyed by `key`.
   */
  customFieldDefs: defineTable({
    entity: v.string(),
    key: v.string(),
    label: v.string(),
    type: v.string(),
    options: v.optional(v.array(v.string())),
    order: v.number(),
    createdAt: v.number(),
    workspaceId: v.optional(v.id("workspaces")),
  })
    .index("by_entity", ["entity"])
    .index("by_entity_key", ["entity", "key"]),

  /**
   * Workspace-scoped CRM lead pipeline stages. `contact.leadStage` stores the `key`.
   */
  leadStages: defineTable({
    key: v.string(),
    label: v.string(),
    /** Theme token: slate | blue | cyan | violet | green | red | amber | orange | pink | teal | gray */
    color: v.string(),
    order: v.number(),
    workspaceId: v.id("workspaces"),
    createdAt: v.number(),
  })
    .index("by_workspaceId_order", ["workspaceId", "order"])
    .index("by_workspaceId_key", ["workspaceId", "key"]),

  /**
   * Inbox thread per contact + channel (email / SMS / voice).
   */
  inboxConversations: defineTable({
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    channel: v.union(
      v.literal("email"),
      v.literal("sms"),
      v.literal("voice"),
    ),
    lastPreview: v.optional(v.string()),
    lastMessageAt: v.number(),
    /** Inbound messages not yet cleared in UI (best-effort; resets on open / mark read). */
    unreadCount: v.optional(v.number()),
    inboxStatus: v.optional(
      v.union(
        v.literal("open"),
        v.literal("snoozed"),
        v.literal("resolved"),
      ),
    ),
    snoozedUntil: v.optional(v.number()),
    /** Opaque assignee id (e.g. local persisted inbox user id). */
    assignedToUserId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace_contact_channel", ["workspaceId", "contactId", "channel"])
    .index("by_workspace_lastMessage", ["workspaceId", "lastMessageAt"])
    .index("by_workspace_channel_lastMessage", [
      "workspaceId",
      "channel",
      "lastMessageAt",
    ]),

  /** Single message in an inbox thread (email bodies + delivery state). */
  inboxMessages: defineTable({
    conversationId: v.id("inboxConversations"),
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    channel: v.union(
      v.literal("email"),
      v.literal("sms"),
      v.literal("voice"),
    ),
    status: v.union(
      v.literal("queued"),
      v.literal("sending"),
      v.literal("sent"),
      v.literal("failed"),
      v.literal("received"),
      v.literal("skipped"),
    ),
    externalId: v.optional(v.string()),
    subject: v.optional(v.string()),
    htmlBody: v.optional(v.string()),
    textBody: v.optional(v.string()),
    fromAddress: v.optional(v.string()),
    toAddress: v.optional(v.string()),
    replyTo: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
    /** resend | postmark */
    provider: v.optional(v.string()),
    /** Provider delivery timestamp (e.g. Resend email.delivered). */
    deliveredAt: v.optional(v.number()),
    /** First open (e.g. Resend email.opened). */
    readAt: v.optional(v.number()),
    lastClickedAt: v.optional(v.number()),
    lastClickedUrl: v.optional(v.string()),
    /** Inbound attachment metadata (not file bytes). */
    attachments: v.optional(
      v.array(
        v.object({
          name: v.string(),
          contentType: v.optional(v.string()),
          contentLength: v.optional(v.number()),
        }),
      ),
    ),
    createdAt: v.number(),
  })
    .index("by_conversation", ["conversationId", "createdAt"])
    .index("by_workspace", ["workspaceId", "createdAt"])
    .index("by_contactId_createdAt", ["contactId", "createdAt"])
    .index("by_externalId", ["externalId"]),

  /**
   * P8.4 — Opaque token for List-Unsubscribe / public unsubscribe (per contact).
   */
  emailUnsubscribeTokens: defineTable({
    token: v.string(),
    contactId: v.id("contacts"),
    workspaceId: v.id("workspaces"),
    createdAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_contactId", ["contactId"]),

  /**
   * T8 — Email & SMS marketing templates (merge fields; SMS sends via Telnyx from inbox).
   */
  messageTemplates: defineTable({
    workspaceId: v.id("workspaces"),
    /** "sms" | "email" */
    channel: v.string(),
    name: v.string(),
    subject: v.optional(v.string()),
    body: v.string(),
    bodyHtml: v.optional(v.string()),
    variables: v.optional(v.array(v.string())),
    tags: v.optional(v.array(v.string())),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_workspaceId_channel", ["workspaceId", "channel"]),

  /**
   * P9.1 — Config-driven lead forms (hosted URL + embed); not a block page builder.
   */
  forms: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    slug: v.string(),
    /** [{ key, label, type, required?, options?, defaultValue? }] */
    fields: v.array(jsonObject),
    submitButtonText: v.string(),
    /** "message" | "redirect" */
    confirmationKind: v.string(),
    confirmationValue: v.string(),
    styling: v.optional(jsonObject),
    /** P9.2 — Multi-step survey: fields carry optional numeric `step` (0-based groups). */
    multiStep: v.optional(v.boolean()),
    /**
     * P9.2 — { rules: [{ afterStep, condition: { field, equals? | in? | notEquals? }, gotoStep }] }
     * First matching rule after `afterStep` wins; else next step is current+1 if ≤ max step.
     */
    stepLogic: v.optional(jsonObject),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspaceId", ["workspaceId"])
    .index("by_slug", ["slug"]),

  formSubmissions: defineTable({
    workspaceId: v.id("workspaces"),
    formId: v.id("forms"),
    contactId: v.optional(v.id("contacts")),
    data: jsonObject,
    ipAddress: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_formId_createdAt", ["formId", "createdAt"]),

  /**
   * P9.3 — Hosted landing pages (markdown + optional form embed); not a block builder.
   */
  landingPages: defineTable({
    workspaceId: v.id("workspaces"),
    slug: v.string(),
    title: v.string(),
    subtitle: v.optional(v.string()),
    bodyMarkdown: v.string(),
    embeddedFormId: v.optional(v.id("forms")),
    ctaText: v.optional(v.string()),
    ctaUrl: v.optional(v.string()),
    styling: v.optional(jsonObject),
    /** When set, page is public at /p/[slug] */
    publishedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspaceId", ["workspaceId"])
    .index("by_slug", ["slug"]),

  /**
   * T8.2 — Bulk sends / campaigns (rate-limited dispatch, honors marketing opt-outs).
   */
  campaigns: defineTable({
    workspaceId: v.id("workspaces"),
    /** "sms" | "email" */
    channel: v.string(),
    name: v.string(),
    templateId: v.id("messageTemplates"),
    /** e.g. { kind: "contact_filter", filter: {...} } */
    audience: jsonObject,
    scheduledAt: v.optional(v.number()),
    /** draft | scheduled | sending | sent | failed | canceled */
    status: v.string(),
    stats: v.optional(jsonObject),
    /** Last API dispatch timestamp (token-bucket / spacing between sends). */
    lastDispatchAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspaceId_status", ["workspaceId", "status"])
    .index("by_scheduledAt", ["scheduledAt"]),

  campaignSends: defineTable({
    campaignId: v.id("campaigns"),
    contactId: v.id("contacts"),
    messageId: v.optional(v.id("inboxMessages")),
    /** queued | sending | sent | failed | skipped */
    status: v.string(),
    sentAt: v.optional(v.number()),
    errorMessage: v.optional(v.string()),
  })
    .index("by_campaignId", ["campaignId"])
    .index("by_campaignId_status", ["campaignId", "status"])
    .index("by_messageId", ["messageId"]),

  /**
   * Visual automation definitions (triggers + serialized step graph).
   * Steps are a flat array; edges use `next` / `branches` (see P6.3 for StepKind).
   */
  workflows: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    description: v.optional(v.string()),
    enabled: v.boolean(),
    /** e.g. { kind: "call_ended", filter: {...} } or { kind: "contact_created", ... } */
    trigger: jsonObject,
    /** Serialized steps: { id, kind, config, next?, branches? }[] */
    steps: v.array(jsonObject),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspaceId", ["workspaceId"])
    .index("by_workspaceId_enabled", ["workspaceId", "enabled"]),

  /** One execution of a workflow for a contact / trigger payload. */
  workflowRuns: defineTable({
    workspaceId: v.id("workspaces"),
    workflowId: v.id("workflows"),
    contactId: v.optional(v.id("contacts")),
    triggerEvent: jsonObject,
    /** running | waiting | completed | failed | canceled */
    status: v.string(),
    currentStepId: v.optional(v.string()),
    /** [{ stepId, startedAt, completedAt?, result? }, ...] */
    stepHistory: v.array(jsonObject),
    waitingUntil: v.optional(v.number()),
    error: v.optional(v.string()),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
    /** Set while an action executes this step id (idempotency / single-flight). */
    processingStepId: v.optional(v.string()),
    processingStartedAt: v.optional(v.number()),
  })
    .index("by_workspaceId_status", ["workspaceId", "status"])
    .index("by_workflowId", ["workflowId"])
    .index("by_contactId", ["contactId"])
    .index("by_waitingUntil", ["waitingUntil"]),

  /**
   * T7 — Bookable calendars (Calendly-style): availability, buffers, round-robin pool.
   * `availability` JSON shape: { mon: [{ start: "09:00", end: "17:00" }], ... }.
   */
  calendars: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    /** For public booking URL (unique per deployment; enforce in app layer if needed). */
    slug: v.string(),
    ownerName: v.string(),
    ownerEmail: v.string(),
    timezone: v.string(),
    slotDurationMinutes: v.number(),
    bufferMinutes: v.number(),
    minNoticeMinutes: v.number(),
    maxAdvanceDays: v.number(),
    availability: jsonObject,
    /** e.g. [{ provider: "google", calendarId, ... }] */
    externalCalendars: v.optional(v.array(jsonObject)),
    /** Host emails participating in round-robin for this calendar. */
    roundRobinPool: v.optional(v.array(v.string())),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspaceId", ["workspaceId"])
    .index("by_slug", ["slug"]),

  /** Booked time slots on a calendar (GHL / Calendly parity). */
  appointments: defineTable({
    workspaceId: v.id("workspaces"),
    calendarId: v.id("calendars"),
    contactId: v.optional(v.id("contacts")),
    ownerEmail: v.string(),
    startAt: v.number(),
    endAt: v.number(),
    /** booked | rescheduled | canceled | no_show | completed */
    status: v.string(),
    notes: v.optional(v.string()),
    externalEventId: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_workspaceId_startAt", ["workspaceId", "startAt"])
    .index("by_calendarId_startAt", ["calendarId", "startAt"])
    .index("by_contactId", ["contactId"])
    .index("by_externalEventId", ["externalEventId"]),

  /** Programmatic access keys for `/api/v1/*` when `REQUIRE_API_AUTH=1` on the Next.js server. */
  apiKeys: defineTable({
    name: v.string(),
    /** First 8 characters of the full key (display only). */
    prefix: v.string(),
    /** sha256 hex digest of the full key string. */
    hash: v.string(),
    scopes: v.array(v.string()),
    createdAt: v.number(),
    lastUsedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
    workspaceId: v.optional(v.id("workspaces")),
  }).index("by_prefix", ["prefix"]),

  /** Key-value workspace settings (e.g. outbound webhook URL). */
  settingsKV: defineTable({
    key: v.string(),
    value: v.string(),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  /** Outbound webhook delivery attempts and retries (CRM integrations). */
  webhookDeliveries: defineTable({
    url: v.string(),
    event: v.string(),
    bodyJson: v.string(),
    attemptCount: v.number(),
    nextAttemptAt: v.optional(v.number()),
    lastAttemptAt: v.optional(v.number()),
    lastStatusCode: v.optional(v.number()),
    lastError: v.optional(v.string()),
    succeededAt: v.optional(v.number()),
    abandonedAt: v.optional(v.number()),
    createdAt: v.number(),
    workspaceId: v.optional(v.id("workspaces")),
  }).index("by_nextAttemptAt", ["nextAttemptAt"]),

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
    workspaceId: v.optional(v.id("workspaces")),
  }).index("by_createdAt", ["createdAt"]),

  /** CRM mutation audit trail (contact, customer, deal, note, …). */
  auditLog: defineTable({
    entity: v.string(),
    entityId: v.string(),
    action: v.string(),
    actor: v.optional(v.string()),
    changes: v.optional(jsonObject),
    workspaceId: v.optional(v.id("workspaces")),
    createdAt: v.number(),
  })
    .index("by_entity_entityId", ["entity", "entityId"])
    .index("by_createdAt", ["createdAt"]),

  /** Chatbot and marketing leads. */
  leads: defineTable({
    name: v.optional(v.string()),
    email: v.string(),
    company: v.optional(v.string()),
    intent: v.optional(v.string()),
    notes: v.optional(v.string()),
    source: v.string(),
    createdAt: v.number(),
    workspaceId: v.optional(v.id("workspaces")),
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
    /** Browser Use Cloud run behind this session (for the event log and Stop). */
    cloudRunId: v.optional(v.string()),
    /** Browser Use live view link; cleared when the run ends. Anyone with it can drive the browser. */
    liveViewUrl: v.optional(v.string()),
    log: v.string(),
    updatedAt: v.number(),
    createdAt: v.number(),
    workspaceId: v.optional(v.id("workspaces")),
  }).index("by_taskId", ["taskId"]),

  /**
   * Per-workspace virtual worker: persona, calling window, and the two
   * outbound switches. Both switches default off. Calls also require
   * FOLLOW_UP_CALLS_ENABLED=1 on the Convex deployment.
   */
  virtualWorkerSettings: defineTable({
    workspaceId: v.id("workspaces"),
    outboundCallsEnabled: v.boolean(),
    outreachSendEnabled: v.boolean(),
    receivesCalendlyWebhooks: v.boolean(),
    timeZone: v.string(),
    businessStart: v.string(),
    businessEnd: v.string(),
    callingDays: v.array(v.number()),
    maxAttempts: v.number(),
    retryMinutes: v.array(v.number()),
    defaultEventTypeUri: v.optional(v.string()),
    defaultWorkerId: v.optional(v.id("workers")),
    personaName: v.string(),
    playbook: v.string(),
    /** Newest Calendly event updated_at already stored by the poll. */
    calendlyPollWatermarkMs: v.optional(v.number()),
    calendlyPollAt: v.optional(v.number()),
    /** ok | error */
    calendlyPollStatus: v.optional(v.string()),
    calendlyPollDetail: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_workspaceId", ["workspaceId"]),

  /** Cached Calendly event types for the workspace that claimed the account. */
  calendlyEventTypes: defineTable({
    workspaceId: v.id("workspaces"),
    calendlyUri: v.string(),
    name: v.string(),
    slug: v.string(),
    durationMinutes: v.number(),
    schedulingUrl: v.string(),
    active: v.boolean(),
    kind: v.string(),
    syncedAt: v.number(),
  })
    .index("by_workspaceId", ["workspaceId"])
    .index("by_workspace_uri", ["workspaceId", "calendlyUri"]),

  /** Bookings learned from Calendly webhooks or a manual sync. */
  calendlyBookings: defineTable({
    workspaceId: v.id("workspaces"),
    inviteeUri: v.string(),
    eventUri: v.string(),
    eventTypeUri: v.string(),
    eventName: v.string(),
    inviteeName: v.string(),
    inviteeEmail: v.string(),
    inviteePhone: v.optional(v.string()),
    timezone: v.string(),
    startAt: v.number(),
    endAt: v.number(),
    /** active | canceled */
    status: v.string(),
    cancelReason: v.optional(v.string()),
    contactId: v.optional(v.id("contacts")),
    appointmentId: v.optional(v.id("appointments")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace_start", ["workspaceId", "startAt"])
    .index("by_inviteeUri", ["inviteeUri"])
    .index("by_contactId", ["contactId"])
    .index("by_eventUri", ["eventUri"]),

  /** Single-use scheduling links the worker generated. */
  calendlySchedulingLinks: defineTable({
    workspaceId: v.id("workspaces"),
    eventTypeUri: v.string(),
    bookingUrl: v.string(),
    contactId: v.optional(v.id("contacts")),
    /** active | recorded */
    status: v.string(),
    createdAt: v.number(),
  })
    .index("by_workspaceId", ["workspaceId"])
    .index("by_contactId", ["contactId"]),

  /** Idempotency log for Calendly webhooks. The signing key is never stored. */
  calendlyWebhookReceipts: defineTable({
    workspaceId: v.optional(v.id("workspaces")),
    idempotencyKey: v.string(),
    event: v.string(),
    summary: v.string(),
    processedAt: v.number(),
  }).index("by_idempotencyKey", ["idempotencyKey"]),

  /**
   * Outbound follow-up calls. New rows are needs_approval and are not dialed
   * until a person approves them and both outbound switches are on.
   */
  followUpCalls: defineTable({
    workspaceId: v.id("workspaces"),
    contactId: v.optional(v.id("contacts")),
    bookingId: v.optional(v.id("calendlyBookings")),
    workerId: v.optional(v.id("workers")),
    sourceTaskId: v.optional(v.id("tasks")),
    taskId: v.optional(v.id("tasks")),
    reason: v.string(),
    /**
     * needs_approval | queued | dialing | awaiting_outcome | completed |
     * skipped | capped | canceled | paused_disabled
     */
    status: v.string(),
    scheduledFor: v.number(),
    timeZone: v.string(),
    attemptCount: v.number(),
    maxAttempts: v.number(),
    phoneE164: v.optional(v.string()),
    approved: v.boolean(),
    lastOutcome: v.optional(v.string()),
    outcomeNote: v.optional(v.string()),
    holdReason: v.optional(v.string()),
    wantsToMeet: v.optional(v.boolean()),
    calendlyLinkUrl: v.optional(v.string()),
    retellCallId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status_scheduledFor", ["status", "scheduledFor"])
    .index("by_workspaceId", ["workspaceId"])
    .index("by_contactId", ["contactId"])
    .index("by_booking_reason", ["bookingId", "reason"])
    .index("by_sourceTaskId", ["sourceTaskId"])
    .index("by_taskId", ["taskId"]),

  /** SMS and email the worker drafted. Approving does not send. */
  outreachDrafts: defineTable({
    workspaceId: v.id("workspaces"),
    contactId: v.optional(v.id("contacts")),
    followUpCallId: v.optional(v.id("followUpCalls")),
    /** email | sms */
    channel: v.string(),
    subject: v.optional(v.string()),
    body: v.string(),
    /** draft | approved | rejected */
    status: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_workspace_status", ["workspaceId", "status"])
    .index("by_contactId", ["contactId"]),

  /** Stored daily activity summary. This is not emailed. */
  dailyDigests: defineTable({
    workspaceId: v.id("workspaces"),
    dayKey: v.string(),
    body: v.string(),
    stats: jsonObject,
    createdAt: v.number(),
  }).index("by_workspace_day", ["workspaceId", "dayKey"]),
});

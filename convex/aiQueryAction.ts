"use node";

import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import type { ActionCtx } from "./_generated/server";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { pickModel } from "../lib/ai-models";

const MAX_TOOL_ROUNDS = 5;
const MODEL = pickModel(
  "standard",
  process.env.ANTHROPIC_ASK_AI_MODEL,
  process.env.ANTHROPIC_MODEL,
);

export type ToolTraceEntry = {
  name: string;
  input: unknown;
  output: unknown;
};

export type RunAskAiResult =
  | { ok: false; error: string }
  | { ok: true; answer: string; toolTrace: ToolTraceEntry[] };

/** JSON Schema tool defs for Claude Messages API. */
const CRM_TOOLS: Anthropic.Tool[] = [
  {
    name: "get_call_disposition_stats",
    description:
      "Count calls in a time window (using call end/start time) grouped by disposition (e.g. booked, completed, objection). Use for 'how many calls last week…'.",
    input_schema: {
      type: "object",
      properties: {
        from_ms: {
          type: "number",
          description: "Range start (Unix ms), inclusive",
        },
        to_ms: {
          type: "number",
          description: "Range end (Unix ms), inclusive",
        },
      },
      required: ["from_ms", "to_ms"],
    },
  },
  {
    name: "search_contacts",
    description:
      "Find contacts with optional filters: text search across name/company/email, lead stage, tag substring, created date range.",
    input_schema: {
      type: "object",
      properties: {
        search_text: { type: "string" },
        lead_stage: { type: "string" },
        tag_contains: { type: "string" },
        created_after_ms: { type: "number" },
        created_before_ms: { type: "number" },
        limit: { type: "number", description: "Max rows 1–80, default 25" },
      },
    },
  },
  {
    name: "get_contact_detail",
    description:
      "Full CRM snapshot for one contact: profile, tags, last call, recent inbox messages preview, deal count.",
    input_schema: {
      type: "object",
      properties: {
        contact_id: { type: "string", description: "Convex contacts id" },
      },
      required: ["contact_id"],
    },
  },
  {
    name: "contact_message_history",
    description:
      "Inbox messages for a contact (email/SMS). Use to answer 'did they respond?'; inbound messages indicate responses.",
    input_schema: {
      type: "object",
      properties: {
        contact_id: { type: "string" },
        limit: { type: "number" },
      },
      required: ["contact_id"],
    },
  },
  {
    name: "find_contacts_by_identity",
    description:
      "Fuzzy match when the user gives a person name and/or company ('Sarah from Cedar Ridge'). Returns best-scoring contacts.",
    input_schema: {
      type: "object",
      properties: {
        needle: {
          type: "string",
          description: "Name and/or company fragment",
        },
        limit: { type: "number" },
      },
      required: ["needle"],
    },
  },
  {
    name: "list_deals",
    description: "List deals in the workspace with optional stage filter and updated-after.",
    input_schema: {
      type: "object",
      properties: {
        stage_contains: { type: "string" },
        updated_after_ms: { type: "number" },
        limit: { type: "number" },
      },
    },
  },
  {
    name: "follow_ups_summary",
    description: "Counts open / overdue / due-next-7-days follow-ups.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "appointment_stats",
    description:
      "Appointment counts in a time window by status (booked, completed, etc.) using appointment start time.",
    input_schema: {
      type: "object",
      properties: {
        from_ms: { type: "number" },
        to_ms: { type: "number" },
      },
      required: ["from_ms", "to_ms"],
    },
  },
  {
    name: "list_workflows",
    description: "List automation workflows (name, id, enabled).",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "workflow_analytics_summary",
    description:
      "Run volume and completion rate for one workflow. Provide workflow_id or workflow_name_search.",
    input_schema: {
      type: "object",
      properties: {
        workflow_id: { type: "string" },
        workflow_name_search: { type: "string" },
      },
    },
  },
  {
    name: "open_exceptions_summary",
    description: "Open exceptions for the workspace with severity breakdown.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "list_customers",
    description: "Search customer accounts by name substring.",
    input_schema: {
      type: "object",
      properties: {
        name_contains: { type: "string" },
        limit: { type: "number" },
      },
    },
  },
];

const SYSTEM = `You are an assistant for a CRM / virtual-worker ops dashboard (Actualizer).

You MUST call tools to ground factual answers in workspace data. Never invent counts or contact names.

Guidelines:
- The user message starts with Context: workspace_slug, workspace_name, and now_ms. Use now_ms to convert 'last week', 'last 7 days', 'yesterday' into from_ms / to_ms for tools (Unix ms).
- Prefer the smallest number of tool calls. Chain tools when needed (e.g. find_contacts_by_identity then contact_message_history).

After tools return, answer in concise Markdown: lead with the number or answer, then short bullets. Reference tool result "links" hrefs for where to click in the app.`;

async function dispatchTool(
  ctx: ActionCtx,
  workspaceId: Id<"workspaces">,
  name: string,
  raw: unknown,
): Promise<unknown> {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;

  switch (name) {
    case "get_call_disposition_stats":
      return await ctx.runQuery(internal.aiQuery.toolGetCallDispositionStats, {
        workspaceId,
        fromMs: Number(input.from_ms),
        toMs: Number(input.to_ms),
      });
    case "search_contacts":
      return await ctx.runQuery(internal.aiQuery.toolSearchContacts, {
        workspaceId,
        searchText:
          typeof input.search_text === "string" ? input.search_text : undefined,
        leadStage:
          typeof input.lead_stage === "string" ? input.lead_stage : undefined,
        tagContains:
          typeof input.tag_contains === "string" ? input.tag_contains : undefined,
        createdAfterMs:
          typeof input.created_after_ms === "number"
            ? input.created_after_ms
            : undefined,
        createdBeforeMs:
          typeof input.created_before_ms === "number"
            ? input.created_before_ms
            : undefined,
        limit: typeof input.limit === "number" ? input.limit : undefined,
      });
    case "get_contact_detail":
      return await ctx.runQuery(internal.aiQuery.toolGetContactDetail, {
        workspaceId,
        contactId: input.contact_id as Id<"contacts">,
      });
    case "contact_message_history":
      return await ctx.runQuery(internal.aiQuery.toolContactMessageHistory, {
        workspaceId,
        contactId: input.contact_id as Id<"contacts">,
        limit: typeof input.limit === "number" ? input.limit : undefined,
      });
    case "find_contacts_by_identity":
      return await ctx.runQuery(internal.aiQuery.toolFindContactsByIdentity, {
        workspaceId,
        needle: String(input.needle ?? ""),
        limit: typeof input.limit === "number" ? input.limit : undefined,
      });
    case "list_deals":
      return await ctx.runQuery(internal.aiQuery.toolListDeals, {
        workspaceId,
        stageContains:
          typeof input.stage_contains === "string"
            ? input.stage_contains
            : undefined,
        updatedAfterMs:
          typeof input.updated_after_ms === "number"
            ? input.updated_after_ms
            : undefined,
        limit: typeof input.limit === "number" ? input.limit : undefined,
      });
    case "follow_ups_summary":
      return await ctx.runQuery(internal.aiQuery.toolFollowUpsSummary, {
        workspaceId,
      });
    case "appointment_stats":
      return await ctx.runQuery(internal.aiQuery.toolAppointmentStats, {
        workspaceId,
        fromMs: Number(input.from_ms),
        toMs: Number(input.to_ms),
      });
    case "list_workflows":
      return await ctx.runQuery(internal.aiQuery.toolListWorkflows, {
        workspaceId,
      });
    case "workflow_analytics_summary":
      return await ctx.runQuery(internal.aiQuery.toolWorkflowAnalyticsSummary, {
        workspaceId,
        workflowId:
          typeof input.workflow_id === "string" && input.workflow_id
            ? (input.workflow_id as Id<"workflows">)
            : undefined,
        workflowNameSearch:
          typeof input.workflow_name_search === "string"
            ? input.workflow_name_search
            : undefined,
      });
    case "open_exceptions_summary":
      return await ctx.runQuery(internal.aiQuery.toolOpenExceptionsSummary, {
        workspaceId,
      });
    case "list_customers":
      return await ctx.runQuery(internal.aiQuery.toolListCustomers, {
        workspaceId,
        nameContains:
          typeof input.name_contains === "string"
            ? input.name_contains
            : undefined,
        limit: typeof input.limit === "number" ? input.limit : undefined,
      });
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

export const runAskAi = action({
  args: {
    message: v.string(),
    workspaceSlug: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<RunAskAiResult> => {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      return {
        ok: false,
        error: "Ask AI requires ANTHROPIC_API_KEY on the Convex deployment.",
      };
    }

    const slug =
      (args.workspaceSlug ?? "default").trim().toLowerCase() || "default";
    const ws = await ctx.runQuery(internal.aiQuery.resolveWorkspace, {
      slug,
    });
    if (!ws) {
      return { ok: false, error: `Workspace "${slug}" not found.` };
    }
    const workspaceId = ws._id;

    const now = Date.now();
    const userContent = `[Context: workspace_slug=${slug}; workspace_name=${ws.name}; now_ms=${now} — use for date ranges in tool calls]\n\n${args.message.trim()}`;

    const anthropic = new Anthropic({ apiKey });
    const toolTrace: ToolTraceEntry[] = [];
    const messages: Anthropic.MessageParam[] = [
      { role: "user", content: userContent },
    ];

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const response = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 12_000,
        system: SYSTEM,
        tools: CRM_TOOLS,
        messages,
      });

      const toolBlocks = response.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
      );

      if (toolBlocks.length === 0) {
        const text = response.content
          .filter((b): b is Anthropic.TextBlock => b.type === "text")
          .map((b) => b.text)
          .join("\n")
          .trim();
        return {
          ok: true,
          answer: text || "_No response text._",
          toolTrace,
        };
      }

      messages.push({ role: "assistant", content: response.content });

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const tu of toolBlocks) {
        try {
          const out = await dispatchTool(ctx, workspaceId, tu.name, tu.input);
          toolTrace.push({ name: tu.name, input: tu.input, output: out });
          toolResults.push({
            type: "tool_result",
            tool_use_id: tu.id,
            content: JSON.stringify(out),
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          toolTrace.push({
            name: tu.name,
            input: tu.input,
            output: { error: msg },
          });
          toolResults.push({
            type: "tool_result",
            tool_use_id: tu.id,
            is_error: true,
            content: msg,
          });
        }
      }
      messages.push({ role: "user", content: toolResults });
    }

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 6000,
      system:
        SYSTEM +
        "\nTool round cap reached — summarize using prior tool results only.",
      messages,
    });
    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return {
      ok: true,
      answer:
        text ||
        "I ran several lookups but could not complete — try a narrower question.",
      toolTrace,
    };
  },
});

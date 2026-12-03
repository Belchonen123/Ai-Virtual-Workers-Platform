import { defaultConfigForKind } from "@/lib/workflowStepDescriptors";
import type { BuilderTreeNode } from "@/lib/workflowTree";
import type { TriggerFilterKey } from "@/lib/workflowTriggerCatalog";

const TID = "_template_";

function stepNode(
  kind: string,
  config: Record<string, unknown>,
): BuilderTreeNode {
  return {
    type: "step",
    step: {
      id: TID,
      kind,
      config: { ...defaultConfigForKind(kind), ...config },
    },
  };
}

function ifNode(
  ifConfig: Record<string, unknown>,
  trueBranch: BuilderTreeNode[],
  falseBranch: BuilderTreeNode[],
): BuilderTreeNode {
  return {
    type: "if",
    step: {
      id: TID,
      kind: "if_condition",
      config: { ...defaultConfigForKind("if_condition"), ...ifConfig },
    },
    trueBranch,
    falseBranch,
  };
}

export type HomecareWorkflowTemplate = {
  slug: string;
  name: string;
  summary: string;
  description: string;
  screenshotSrc: string;
  suggestedWorkflowName: string;
  suggestedWorkflowDescription: string;
  triggerKind: string;
  triggerFilters: Record<TriggerFilterKey, string>;
  trunk: BuilderTreeNode[];
};

export const HOMECARE_WORKFLOW_TEMPLATES: HomecareWorkflowTemplate[] = [
  {
    slug: "web-lead-sms-voice",
    name: "Web lead: fast SMS, then voice if silent",
    summary:
      "SMS soon after a new lead, wait 5 minutes, branch on reply vs. auto voice call.",
    description:
      "Starts on Contact created. Sends an SMS after a short wait, pauses 5 minutes, then branches: if the contact has tag sms_replied (add it with a separate “Message received” workflow or manually), sends a confirmation email; otherwise starts an outbound voice call. Set worker ID on the voice step before enabling.",
    screenshotSrc: "/workflow-templates/web-lead-sms-voice.svg",
    suggestedWorkflowName: "Web lead · SMS + voice escalation",
    suggestedWorkflowDescription:
      "Homecare inbound lead: SMS within a minute, then call if no text back (tag sms_replied when they reply).",
    triggerKind: "contact.created",
    triggerFilters: {
      tagsContains: "",
      tagAdded: "",
      dispositionEquals: "",
      sourceEquals: "",
    },
    trunk: [
      stepNode("wait", { durationMs: 60_000 }),
      stepNode("send_sms", {
        to: "{{contact.phoneE164}}",
        body: "Hi {{contact.firstName}} — thanks for reaching out about home care. Reply HELP and a coordinator will text you back.",
      }),
      stepNode("wait", { durationMs: 300_000 }),
      ifNode(
        { field: "contact.tags", op: "contains", value: "sms_replied" },
        [
          stepNode("send_email", {
            to: "{{contact.email}}",
            subject: "We saw your message",
            body: "<p>Thanks for texting us — a coordinator will follow up shortly.</p>",
            fromAddress: "",
          }),
        ],
        [
          stepNode("start_voice_call", {
            workerId: "",
            fromNumber: "",
            toNumber: "{{contact.phoneE164}}",
          }),
        ],
      ),
    ],
  },
  {
    slug: "booked-confirm-email-sms",
    name: "Booked: confirmation email + SMS",
    summary: "When a call is marked booked, send email and SMS confirmations.",
    description:
      "Trigger: Call booked (after your voice agent sets disposition to booked). Sends a confirmation email then an SMS with next steps.",
    screenshotSrc: "/workflow-templates/booked-confirm.svg",
    suggestedWorkflowName: "Booking · Email + SMS confirmation",
    suggestedWorkflowDescription:
      "Homecare: confirm visit/booking by email and text.",
    triggerKind: "call.booked",
    triggerFilters: {
      tagsContains: "",
      tagAdded: "",
      dispositionEquals: "",
      sourceEquals: "",
    },
    trunk: [
      stepNode("send_email", {
        to: "{{contact.email}}",
        subject: "Your visit is booked",
        body: "<p>Hi {{contact.firstName}}, we confirmed your visit. We attached prep notes and arrival windows in this thread.</p>",
        fromAddress: "",
      }),
      stepNode("send_sms", {
        to: "{{contact.phoneE164}}",
        body: "Hi {{contact.firstName}} — your home care visit is booked. Check email for details. Reply if you need to reschedule.",
      }),
    ],
  },
  {
    slug: "call-objection-followup",
    name: "Call ended with objection",
    summary: "Tag the lead and create a follow-up task two days out.",
    description:
      "Trigger: Call ended with disposition “objection” (match your CRM disposition label exactly in the filter). Tags the contact and schedules a follow-up for 48 hours later.",
    screenshotSrc: "/workflow-templates/objection-followup.svg",
    suggestedWorkflowName: "Objection · Tag + 2-day task",
    suggestedWorkflowDescription:
      "Homecare sales: flag objections and auto-create a callback task.",
    triggerKind: "call.ended",
    triggerFilters: {
      tagsContains: "",
      tagAdded: "",
      dispositionEquals: "objection",
      sourceEquals: "",
    },
    trunk: [
      stepNode("add_tag", { tag: "objection_followup" }),
      stepNode("create_follow_up", {
        title: "Revisit objection — callback",
        dueOffsetMs: 172_800_000,
        priority: "normal",
      }),
    ],
  },
  {
    slug: "callback-requested-voice",
    name: "Callback requested → voice",
    summary:
      "When a contact gets the callback_requested tag, start your voice workflow.",
    description:
      "Trigger: Contact tagged with callback_requested. Pair with your morning routine (e.g. bulk-tag at 9am from a list) or tag from your website/IVR. Start an outbound voice step — set worker ID before enabling.",
    screenshotSrc: "/workflow-templates/callback-voice.svg",
    suggestedWorkflowName: "Callback queue · Voice outreach",
    suggestedWorkflowDescription:
      "Dial contacts who asked for a callback (tag: callback_requested).",
    triggerKind: "contact.tagged",
    triggerFilters: {
      tagsContains: "",
      tagAdded: "callback_requested",
      dispositionEquals: "",
      sourceEquals: "",
    },
    trunk: [
      stepNode("start_voice_call", {
        workerId: "",
        fromNumber: "",
        toNumber: "{{contact.phoneE164}}",
      }),
    ],
  },
  {
    slug: "new-contact-welcome-drip",
    name: "Form → new contact: welcome + drip",
    summary:
      "After a contact record is created (form, import, or CRM), send welcome email and drip markers.",
    description:
      "Trigger: Contact created — use this when your website form or Zapier creates the contact in the CRM (or narrow with “Contact has tag”, e.g. website_lead). Sends welcome email, adds drip_homecare, and sets custom field drip_sequence for your nurture logic.",
    screenshotSrc: "/workflow-templates/welcome-drip.svg",
    suggestedWorkflowName: "Intake · Welcome email + drip",
    suggestedWorkflowDescription:
      "Onboard new families: welcome message and drip enrollment markers.",
    triggerKind: "contact.created",
    triggerFilters: {
      tagsContains: "",
      tagAdded: "",
      dispositionEquals: "",
      sourceEquals: "",
    },
    trunk: [
      stepNode("send_email", {
        to: "{{contact.email}}",
        subject: "Welcome from our care team",
        body: "<p>Hi {{contact.firstName}}, thanks for connecting with us. A care coordinator will reach out soon with next steps.</p>",
        fromAddress: "",
      }),
      stepNode("add_tag", { tag: "drip_homecare" }),
      stepNode("set_custom_field", {
        key: "drip_sequence",
        value: "homecare_v1",
      }),
    ],
  },
];

export function getHomecareTemplateBySlug(
  slug: string,
): HomecareWorkflowTemplate | undefined {
  const s = slug.trim().toLowerCase();
  return HOMECARE_WORKFLOW_TEMPLATES.find((t) => t.slug === s);
}

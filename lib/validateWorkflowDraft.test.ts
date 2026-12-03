import { describe, expect, it } from "vitest";

import { persistedStepsToTree, treeToPersistedSteps } from "./workflowTree";
import { validateWorkflowDraft } from "./validateWorkflowDraft";

/** Mirrors P15.3 acceptance: book → SMS → wait → reminders → if no-show → tag + follow-up. */
const HOMECARE_STYLE_DRAFT = {
  name: "Homecare booking follow-up",
  description: "Assumes no-show is reflected in trigger.payload.appointmentStatus.",
  enabled: false,
  trigger: {
    kind: "appointment.booked",
    tagsContains: "homecare_lead",
  },
  steps: [
    {
      id: "step_sms_confirm",
      kind: "send_sms",
      config: {
        to: "{{contact.phoneE164}}",
        body: "Thanks — your call is booked.",
      },
      next: "step_wait_before",
    },
    {
      id: "step_wait_before",
      kind: "wait",
      config: { durationMs: 86_400_000 },
      next: "step_email_remind",
    },
    {
      id: "step_email_remind",
      kind: "send_email",
      config: {
        to: "{{contact.email}}",
        subject: "Reminder: call tomorrow",
        body: "<p>See you soon.</p>",
      },
      next: "step_sms_remind",
    },
    {
      id: "step_sms_remind",
      kind: "send_sms",
      config: {
        to: "{{contact.phoneE164}}",
        body: "Reminder: your call is tomorrow.",
      },
      next: "step_if_no_show",
    },
    {
      id: "step_if_no_show",
      kind: "if_condition",
      config: {
        field: "trigger.payload.appointmentStatus",
        op: "eq",
        value: "no_show",
      },
      branches: [{ key: "true" as const, nextId: "step_tag" }],
    },
    {
      id: "step_tag",
      kind: "add_tag",
      config: { tag: "no_show" },
      next: "step_followup",
    },
    {
      id: "step_followup",
      kind: "create_follow_up",
      config: {
        title: "Call after no-show",
        dueOffsetMs: 259_200_000,
      },
    },
  ],
};

describe("validateWorkflowDraft", () => {
  it("accepts a 7-step homecare-style graph and round-trips through the builder tree", () => {
    const result = validateWorkflowDraft(HOMECARE_STYLE_DRAFT);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.steps.length).toBeGreaterThanOrEqual(6);
    expect(result.value.trigger.kind).toBe("appointment.booked");

    const trunk = persistedStepsToTree(result.value.steps);
    expect(trunk.length).toBeGreaterThan(0);

    const roundTrip = treeToPersistedSteps(trunk);
    expect(roundTrip.length).toBe(result.value.steps.length);

    const kinds = result.value.steps.map((s) => s.kind);
    expect(kinds).toContain("send_sms");
    expect(kinds).toContain("send_email");
    expect(kinds).toContain("wait");
    expect(kinds).toContain("if_condition");
    expect(kinds).toContain("add_tag");
    expect(kinds).toContain("create_follow_up");
  });

  it("rejects if_condition with linear next", () => {
    const bad = {
      ...HOMECARE_STYLE_DRAFT,
      steps: [
        {
          id: "a",
          kind: "if_condition",
          config: { field: "contact.email", op: "exists", value: "" },
          next: "b",
          branches: [{ key: "true", nextId: "b" }],
        },
        { id: "b", kind: "wait", config: {} },
      ],
    };
    const result = validateWorkflowDraft(bad);
    expect(result.ok).toBe(false);
  });

  it("rejects two entry heads", () => {
    const bad = {
      ...HOMECARE_STYLE_DRAFT,
      steps: [
        {
          id: "x",
          kind: "wait",
          config: {},
        },
        {
          id: "y",
          kind: "wait",
          config: {},
        },
      ],
    };
    const result = validateWorkflowDraft(bad);
    expect(result.ok).toBe(false);
  });
});

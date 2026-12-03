/**
 * P8.3 — Drip sequences are workflows with trigger contact.tagged + linear wait/send steps.
 */

import type { BuilderTreeNode } from "@/lib/workflowTree";

export const SEQUENCE_STEP_KINDS = ["send_email", "send_sms", "wait"] as const;

export type SequenceStepKind = (typeof SEQUENCE_STEP_KINDS)[number];

const ALLOWED = new Set<string>(SEQUENCE_STEP_KINDS);

function isSendKind(kind: string): boolean {
  return kind === "send_email" || kind === "send_sms";
}

/** Validates root trunk only (no if/else). Pattern: send, (wait, send)* */
export function validateSequenceTrunk(trunk: BuilderTreeNode[]): string | null {
  for (const n of trunk) {
    if (n.type !== "step") {
      return "Use a linear timeline only — remove if/else branches from this sequence.";
    }
    if (!ALLOWED.has(n.step.kind)) {
      return `Step type "${n.step.kind}" is not allowed. Use Send email, Send SMS, or Wait.`;
    }
  }
  if (trunk.length === 0) {
    return "Add at least one message step.";
  }
  const first = trunk[0].step.kind;
  if (!isSendKind(first)) {
    return "Start with Send email or Send SMS.";
  }
  for (let i = 1; i < trunk.length; i++) {
    const prev = trunk[i - 1].step.kind;
    const cur = trunk[i].step.kind;
    if (isSendKind(prev)) {
      if (cur !== "wait") {
        return "After each send, add a Wait before the next message.";
      }
    } else if (prev === "wait") {
      if (!isSendKind(cur)) {
        return "After each wait, add Send email or Send SMS.";
      }
    }
  }
  const last = trunk[trunk.length - 1].step.kind;
  if (last === "wait") {
    return "Remove the trailing wait, or add another message after it.";
  }
  return null;
}

export function isSequenceTriggerDoc(trigger: Record<string, unknown>): boolean {
  return trigger.sequence === true && trigger.kind === "contact.tagged";
}

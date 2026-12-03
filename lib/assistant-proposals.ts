/**
 * Command center proposals.
 *
 * The assistant never acts on its own. When you ask it to do something, it
 * proposes an action; you see exactly what will happen and press Confirm.
 */

export type ProposalKind =
  | "call"
  | "browser_task"
  | "email"
  | "appointment"
  | "follow_up"
  | "create_worker";

export type Proposal = {
  kind: ProposalKind;
  /** One line shown on the card, e.g. "Call +1 555 010 1234 with Intake Coordinator". */
  title: string;
  /** Supporting detail (the email body, the browser task, the purpose). */
  detail: string;
  args: Record<string, string>;
};

const TOOL_TO_KIND: Record<string, ProposalKind> = {
  propose_call: "call",
  propose_browser_task: "browser_task",
  propose_email: "email",
  propose_appointment: "appointment",
  propose_follow_up: "follow_up",
  propose_create_worker: "create_worker",
};

export function isProposalTool(name: string): boolean {
  return name in TOOL_TO_KIND;
}

function s(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Validates a proposal tool call. Returns the proposal, or a message telling the model what is missing. */
export function buildProposal(
  toolName: string,
  raw: unknown,
): { ok: true; proposal: Proposal } | { ok: false; error: string } {
  const kind = TOOL_TO_KIND[toolName];
  const i = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!kind) return { ok: false, error: `Unknown action ${toolName}.` };

  switch (kind) {
    case "call": {
      const workerId = s(i.worker_id, 64);
      const phone = s(i.phone, 32);
      if (!workerId || !phone) return { ok: false, error: "worker_id and phone are required." };
      const who = s(i.person_name, 80);
      return {
        ok: true,
        proposal: {
          kind,
          title: `Call ${who ? `${who} at ` : ""}${phone} with ${s(i.worker_name, 80) || "the voice worker"}`,
          detail: s(i.reason, 300),
          args: { workerId, phone },
        },
      };
    }
    case "browser_task": {
      const task = s(i.task, 2000);
      if (!task) return { ok: false, error: "task is required." };
      return {
        ok: true,
        proposal: {
          kind,
          title: `Run a browser task${s(i.worker_name, 80) ? ` with ${s(i.worker_name, 80)}` : ""}`,
          detail: task,
          args: { task, workerId: s(i.worker_id, 64) },
        },
      };
    }
    case "email": {
      const to = s(i.to, 254).toLowerCase();
      const subject = s(i.subject, 140);
      const body = s(i.body, 4000);
      if (!to.includes("@") || !subject || !body) return { ok: false, error: "to, subject and body are required." };
      return {
        ok: true,
        proposal: { kind, title: `Email ${to}: ${subject}`, detail: body, args: { to, subject, body, name: s(i.person_name, 80) } },
      };
    }
    case "appointment": {
      const startLocal = s(i.start_local, 20);
      if (!LOCAL.test(startLocal)) return { ok: false, error: "start_local must be YYYY-MM-DDTHH:mm." };
      const who = s(i.person_name, 80);
      return {
        ok: true,
        proposal: {
          kind,
          title: `Book ${who || "an appointment"} for ${startLocal.replace("T", " at ")}`,
          detail: s(i.purpose, 200),
          args: { startLocal: startLocal.slice(0, 16), purpose: s(i.purpose, 200), contactId: s(i.contact_id, 64) },
        },
      };
    }
    case "follow_up": {
      const title = s(i.title, 200);
      const dueLocal = s(i.due_local, 20);
      if (!title) return { ok: false, error: "title is required." };
      if (dueLocal && !LOCAL.test(dueLocal)) return { ok: false, error: "due_local must be YYYY-MM-DDTHH:mm." };
      return {
        ok: true,
        proposal: {
          kind,
          title: `Add a follow-up: ${title}`,
          detail: dueLocal ? `Due ${dueLocal.replace("T", " at ")}` : "Due the next business morning",
          args: { title, dueLocal: dueLocal.slice(0, 16), contactId: s(i.contact_id, 64) },
        },
      };
    }
    case "create_worker": {
      const name = s(i.name, 120);
      const type = s(i.type, 12).toLowerCase();
      const description = s(i.description, 4000);
      if (!name || !description || (type !== "voice" && type !== "browser")) {
        return { ok: false, error: "name, description and type (voice or browser) are required." };
      }
      return {
        ok: true,
        proposal: { kind, title: `Create a ${type} worker: ${name}`, detail: description, args: { name, type, description } },
      };
    }
  }
}

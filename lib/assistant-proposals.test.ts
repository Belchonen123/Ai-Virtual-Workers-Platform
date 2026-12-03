import { describe, expect, it } from "vitest";
import { buildProposal, isProposalTool } from "./assistant-proposals";

describe("buildProposal", () => {
  it("recognizes proposal tools only", () => {
    expect(isProposalTool("propose_call")).toBe(true);
    expect(isProposalTool("search_contacts")).toBe(false);
  });
  it("builds a call proposal with a readable title", () => {
    const r = buildProposal("propose_call", { worker_id: "w1", worker_name: "Intake", phone: "+15550101234", person_name: "Dana" });
    expect(r.ok && r.proposal.title).toBe("Call Dana at +15550101234 with Intake");
    expect(r.ok && r.proposal.args).toEqual({ workerId: "w1", phone: "+15550101234" });
  });
  it("tells the model what is missing", () => {
    expect(buildProposal("propose_call", { phone: "+1555" })).toEqual({ ok: false, error: "worker_id and phone are required." });
    expect(buildProposal("propose_email", { to: "not-an-email", subject: "s", body: "b" }).ok).toBe(false);
    expect(buildProposal("propose_appointment", { start_local: "tuesday" }).ok).toBe(false);
    expect(buildProposal("propose_create_worker", { name: "x", type: "robot", description: "d" }).ok).toBe(false);
  });
  it("normalizes times and addresses", () => {
    const a = buildProposal("propose_appointment", { start_local: "2026-12-08T14:00:00", person_name: "Dana", purpose: "Demo" });
    expect(a.ok && a.proposal.args.startLocal).toBe("2026-12-08T14:00");
    const e = buildProposal("propose_email", { to: " Dana@Example.com ", subject: "Hi", body: "Hello" });
    expect(e.ok && e.proposal.args.to).toBe("dana@example.com");
  });
  it("defaults a follow-up with no time to the next business morning", () => {
    const f = buildProposal("propose_follow_up", { title: "Send quote" });
    expect(f.ok && f.proposal.detail).toBe("Due the next business morning");
  });
});

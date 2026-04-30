export type WorkerTemplateId =
  | "intake_coordinator"
  | "scheduling_assistant"
  | "insurance_verifier"
  | "quality_assurance_caller"
  | "billing_confirmer";

export type WorkerTemplate = {
  id: WorkerTemplateId;
  name: string;
  type: "voice" | "browser";
  /** Shown in the UI and stored as worker.description */
  description: string;
  /** Deep-merged into worker.configuration after channel defaults */
  starterConfiguration: Record<string, unknown>;
  /** Browser only: merged into browserUseConfig (naturalLanguageTask, hints, etc.) */
  browserUseConfig?: Record<string, unknown>;
  /** Shown on the marketing demo preview for browser templates */
  demoWalkthroughBullets?: string[];
};

export const WORKER_TEMPLATES: WorkerTemplate[] = [
  {
    id: "intake_coordinator",
    name: "Intake Coordinator",
    type: "voice",
    description:
      "Outbound voice agent for new leads (homecare, home health, or similar). Confirms identity and callback number, captures care needs and urgency, notes payer type (insurance/self-pay/LTC), and records preferred visit windows. Closes with a concise verbal summary your team can paste into the EMR intake form.",
    starterConfiguration: {
      role: "intake_coordinator",
      objectives: [
        "Verify name and best callback number",
        "Capture reason for inquiry and care needs",
        "Record payer or funding type if offered",
        "Offer preferred times for a clinician or coordinator follow-up",
      ],
      successCriteria:
        "Caller confirms accuracy of details; any red-flag symptoms routed for urgent escalation per your protocol.",
      handoffFormat:
        "End with: one-sentence chief concern, payer, preferred window, and confirmed phone.",
    },
  },
  {
    id: "scheduling_assistant",
    name: "Scheduling Assistant",
    type: "browser",
    description:
      "Browser automation worker that operates your scheduling or EHR portal: sign in (or use an already-open session), search for slots that match patient and provider constraints, book the appointment, and capture confirmation details for the chart or CRM.",
    starterConfiguration: {
      role: "scheduling_assistant",
      primarySystems: ["scheduling_portal", "ehr_optional"],
      complianceNote:
        "Use only test/staging environments until credentials and BAA are approved for production.",
    },
    browserUseConfig: {
      naturalLanguageTask: [
        "Using the organization's scheduling application (use a staging URL if production access is not configured):",
        "1) Navigate to appointment search for the correct clinic or provider group.",
        "2) Apply filters for modality, provider if specified, and the patient's preferred dates/times.",
        "3) Book the first valid slot that matches constraints; if none, report the next three available alternatives.",
        "4) Capture on-screen: confirmation ID, date/time, location or telehealth link, and any copay or prep instructions.",
        "5) Return a final JSON object: { confirmationId, startIso, endIso, location, providerName, copayNotes, errors? }.",
      ].join("\n"),
    },
    demoWalkthroughBullets: [
      "Multi-step EHR-style flow: SSO tenant, facility context, patient MRN validation",
      "Filter-grade slot search with conflict detection and ranked alternatives",
      "Structured booking artifact (confirmation id, ISO times, copay) pushed to captured data",
      "Agent reasoning + tool JSON stream in the live view (simulated Browser Use telemetry)",
    ],
  },
  {
    id: "insurance_verifier",
    name: "Insurance Verifier",
    type: "voice",
    description:
      "Calls payer lines or uses IVR flows to verify eligibility and benefits for a scheduled or pending service. Collects member ID, group, plan type, copay/deductible where read back, authorization or referral requirements, and payer reference numbers for the billing team.",
    starterConfiguration: {
      role: "insurance_verifier",
      objectives: [
        "Confirm member is active for date of service",
        "Capture copay, deductible remaining, and out-of-pocket when provided",
        "Determine if prior authorization or referral is required",
        "Record payer rep name/id and call reference number when offered",
      ],
      dataToReadBack:
        "Always repeat reference numbers and coverage limits digit-by-digit or clarify spelling when unsure.",
    },
  },
  {
    id: "quality_assurance_caller",
    name: "Quality Assurance Caller",
    type: "voice",
    description:
      "Post-visit or post-delivery satisfaction survey calls. Greets the contact, explains the short survey, collects Likert ratings for key experience questions, invites brief free-text feedback, and flags scores below threshold for supervisor callback.",
    starterConfiguration: {
      role: "quality_assurance_caller",
      surveyDefaults: {
        scale: "1-5",
        themes: ["overall_satisfaction", "staff_communication", "timeliness", "would_recommend"],
      },
      escalationRule:
        "If any score is 2 or below (or equivalent), offer a callback from a human lead and note best callback time.",
      closing:
        "Thank the respondent; confirm whether feedback may be used internally for training (if your policy allows).",
    },
  },
  {
    id: "billing_confirmer",
    name: "Billing Confirmer",
    type: "voice",
    description:
      "Pre-invoice confirmation calls for patients or guarantors. Verifies mailing and email on file, explains upcoming balance or payment plan options, confirms card-on-file or autopay plan appetite, and documents disputes, hardship flags, or requests for itemized bills for AR follow-up.",
    starterConfiguration: {
      role: "billing_confirmer",
      objectives: [
        "Verify identity and relationship to patient if guarantor",
        "Confirm billing address and best email for statements",
        "Present balance or installment plan options per script",
        "Log consent, decline, or dispute with clear next steps",
      ],
      complianceTone:
        "Stay factual and neutral; do not collect full card numbers on an unsecured line—direct to portal or compliant capture per your PCI policy.",
    },
  },
];

export function getTemplateById(id: string): WorkerTemplate | undefined {
  return WORKER_TEMPLATES.find((t) => t.id === id);
}

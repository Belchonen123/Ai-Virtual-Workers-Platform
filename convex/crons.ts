import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "process outbound webhook retries",
  { minutes: 1 },
  internal.integrationWebhooks.processWebhookRetries,
);

crons.interval(
  "poll scheduled marketing campaigns",
  { seconds: 30 },
  internal.campaigns.pollScheduledCampaigns,
);

crons.interval(
  "close calls whose end-of-call webhook was missed",
  { minutes: 2 },
  internal.liveVoiceCallActions.reconcileOpenCalls,
);

// Without this, a workflow or sequence that reaches a "wait" step never resumes.
crons.interval(
  "wake waiting workflow runs",
  { minutes: 1 },
  internal.workflowRunner.wakeWaitingRuns,
);

crons.interval(
  "process follow-up call queue",
  { minutes: 1 },
  internal.followUpCallActions.processDue,
);

crons.interval(
  "schedule meeting reminders and no-show checks",
  { minutes: 5 },
  internal.followUpCalls.sweepBookings,
);

crons.interval(
  "poll Calendly scheduled events",
  { minutes: 5 },
  internal.calendlyActions.pollScheduledEvents,
);

crons.daily(
  "virtual worker daily digest",
  { hourUTC: 12, minuteUTC: 5 },
  internal.workerAnalytics.generate,
);

export default crons;

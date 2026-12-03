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

export default crons;

/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as aiQuery from "../aiQuery.js";
import type * as aiQueryAction from "../aiQueryAction.js";
import type * as aiSuggestions from "../aiSuggestions.js";
import type * as aiSuggestionsAction from "../aiSuggestionsAction.js";
import type * as apiKeys from "../apiKeys.js";
import type * as appointments from "../appointments.js";
import type * as assistantActions from "../assistantActions.js";
import type * as assistantStore from "../assistantStore.js";
import type * as audit from "../audit.js";
import type * as browserLive from "../browserLive.js";
import type * as browserRuns from "../browserRuns.js";
import type * as browserTaskDescription from "../browserTaskDescription.js";
import type * as browserUseAutomation from "../browserUseAutomation.js";
import type * as calendars from "../calendars.js";
import type * as calendly from "../calendly.js";
import type * as calendlyActions from "../calendlyActions.js";
import type * as calendlyWebhook from "../calendlyWebhook.js";
import type * as callLogs from "../callLogs.js";
import type * as campaignActions from "../campaignActions.js";
import type * as campaigns from "../campaigns.js";
import type * as capturedData from "../capturedData.js";
import type * as compliance from "../compliance.js";
import type * as connectionTest from "../connectionTest.js";
import type * as contactPromotion from "../contactPromotion.js";
import type * as contactStats from "../contactStats.js";
import type * as contacts from "../contacts.js";
import type * as crons from "../crons.js";
import type * as customFieldDefs from "../customFieldDefs.js";
import type * as customValues from "../customValues.js";
import type * as customerStats from "../customerStats.js";
import type * as customers from "../customers.js";
import type * as dashboard from "../dashboard.js";
import type * as deals from "../deals.js";
import type * as demoBrowserFlows from "../demoBrowserFlows.js";
import type * as demoSessions from "../demoSessions.js";
import type * as exceptions from "../exceptions.js";
import type * as followUpCallActions from "../followUpCallActions.js";
import type * as followUpCalls from "../followUpCalls.js";
import type * as followUps from "../followUps.js";
import type * as forms from "../forms.js";
import type * as functions from "../functions.js";
import type * as http from "../http.js";
import type * as inbox from "../inbox.js";
import type * as inquiryNotifications from "../inquiryNotifications.js";
import type * as integrationWebhooks from "../integrationWebhooks.js";
import type * as landingPages from "../landingPages.js";
import type * as leadStages from "../leadStages.js";
import type * as leads from "../leads.js";
import type * as liveVoiceCall from "../liveVoiceCall.js";
import type * as liveVoiceCallActions from "../liveVoiceCallActions.js";
import type * as messages from "../messages.js";
import type * as notes from "../notes.js";
import type * as outboundCalls from "../outboundCalls.js";
import type * as postCallFollowUp from "../postCallFollowUp.js";
import type * as postCallFollowUpStore from "../postCallFollowUpStore.js";
import type * as reports from "../reports.js";
import type * as resend from "../resend.js";
import type * as resendWebhook from "../resendWebhook.js";
import type * as retellCallUi from "../retellCallUi.js";
import type * as retellSetup from "../retellSetup.js";
import type * as retellToolEvents from "../retellToolEvents.js";
import type * as retellToolPayload from "../retellToolPayload.js";
import type * as retellTranscript from "../retellTranscript.js";
import type * as search from "../search.js";
import type * as sequences from "../sequences.js";
import type * as settings from "../settings.js";
import type * as smartLists from "../smartLists.js";
import type * as tags from "../tags.js";
import type * as taskStructuredExtract from "../taskStructuredExtract.js";
import type * as tasks from "../tasks.js";
import type * as telnyx from "../telnyx.js";
import type * as templates from "../templates.js";
import type * as tenancy from "../tenancy.js";
import type * as twilio from "../twilio.js";
import type * as voiceCrmLink from "../voiceCrmLink.js";
import type * as virtualWorker from "../virtualWorker.js";
import type * as webhookDeliveries from "../webhookDeliveries.js";
import type * as webhookDeliveriesReplay from "../webhookDeliveriesReplay.js";
import type * as workerBrowserAgent from "../workerBrowserAgent.js";
import type * as workerAnalytics from "../workerAnalytics.js";
import type * as workerKnowledge from "../workerKnowledge.js";
import type * as workerKnowledgeActions from "../workerKnowledgeActions.js";
import type * as workerVoiceAgent from "../workerVoiceAgent.js";
import type * as workers from "../workers.js";
import type * as workflowActions from "../workflowActions.js";
import type * as workflowDispatch from "../workflowDispatch.js";
import type * as workflowDraftAction from "../workflowDraftAction.js";
import type * as workflowRunner from "../workflowRunner.js";
import type * as workflows from "../workflows.js";
import type * as workspaces from "../workspaces.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  aiQuery: typeof aiQuery;
  aiQueryAction: typeof aiQueryAction;
  aiSuggestions: typeof aiSuggestions;
  aiSuggestionsAction: typeof aiSuggestionsAction;
  apiKeys: typeof apiKeys;
  appointments: typeof appointments;
  assistantActions: typeof assistantActions;
  assistantStore: typeof assistantStore;
  audit: typeof audit;
  browserLive: typeof browserLive;
  browserRuns: typeof browserRuns;
  browserTaskDescription: typeof browserTaskDescription;
  browserUseAutomation: typeof browserUseAutomation;
  calendars: typeof calendars;
  calendly: typeof calendly;
  calendlyActions: typeof calendlyActions;
  calendlyWebhook: typeof calendlyWebhook;
  callLogs: typeof callLogs;
  campaignActions: typeof campaignActions;
  campaigns: typeof campaigns;
  capturedData: typeof capturedData;
  compliance: typeof compliance;
  connectionTest: typeof connectionTest;
  contactPromotion: typeof contactPromotion;
  contactStats: typeof contactStats;
  contacts: typeof contacts;
  crons: typeof crons;
  customFieldDefs: typeof customFieldDefs;
  customValues: typeof customValues;
  customerStats: typeof customerStats;
  customers: typeof customers;
  dashboard: typeof dashboard;
  deals: typeof deals;
  demoBrowserFlows: typeof demoBrowserFlows;
  demoSessions: typeof demoSessions;
  exceptions: typeof exceptions;
  followUpCallActions: typeof followUpCallActions;
  followUpCalls: typeof followUpCalls;
  followUps: typeof followUps;
  forms: typeof forms;
  functions: typeof functions;
  http: typeof http;
  inbox: typeof inbox;
  inquiryNotifications: typeof inquiryNotifications;
  integrationWebhooks: typeof integrationWebhooks;
  landingPages: typeof landingPages;
  leadStages: typeof leadStages;
  leads: typeof leads;
  liveVoiceCall: typeof liveVoiceCall;
  liveVoiceCallActions: typeof liveVoiceCallActions;
  messages: typeof messages;
  notes: typeof notes;
  outboundCalls: typeof outboundCalls;
  postCallFollowUp: typeof postCallFollowUp;
  postCallFollowUpStore: typeof postCallFollowUpStore;
  reports: typeof reports;
  resend: typeof resend;
  resendWebhook: typeof resendWebhook;
  retellCallUi: typeof retellCallUi;
  retellSetup: typeof retellSetup;
  retellToolEvents: typeof retellToolEvents;
  retellToolPayload: typeof retellToolPayload;
  retellTranscript: typeof retellTranscript;
  search: typeof search;
  sequences: typeof sequences;
  settings: typeof settings;
  smartLists: typeof smartLists;
  tags: typeof tags;
  taskStructuredExtract: typeof taskStructuredExtract;
  tasks: typeof tasks;
  telnyx: typeof telnyx;
  templates: typeof templates;
  tenancy: typeof tenancy;
  twilio: typeof twilio;
  voiceCrmLink: typeof voiceCrmLink;
  virtualWorker: typeof virtualWorker;
  webhookDeliveries: typeof webhookDeliveries;
  webhookDeliveriesReplay: typeof webhookDeliveriesReplay;
  workerBrowserAgent: typeof workerBrowserAgent;
  workerAnalytics: typeof workerAnalytics;
  workerKnowledge: typeof workerKnowledge;
  workerKnowledgeActions: typeof workerKnowledgeActions;
  workerVoiceAgent: typeof workerVoiceAgent;
  workers: typeof workers;
  workflowActions: typeof workflowActions;
  workflowDispatch: typeof workflowDispatch;
  workflowDraftAction: typeof workflowDraftAction;
  workflowRunner: typeof workflowRunner;
  workflows: typeof workflows;
  workspaces: typeof workspaces;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};

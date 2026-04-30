/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as browserLive from "../browserLive.js";
import type * as browserRuns from "../browserRuns.js";
import type * as browserUseAutomation from "../browserUseAutomation.js";
import type * as callLogs from "../callLogs.js";
import type * as capturedData from "../capturedData.js";
import type * as connectionTest from "../connectionTest.js";
import type * as contacts from "../contacts.js";
import type * as customers from "../customers.js";
import type * as dashboard from "../dashboard.js";
import type * as demoBrowserFlows from "../demoBrowserFlows.js";
import type * as demoSessions from "../demoSessions.js";
import type * as exceptions from "../exceptions.js";
import type * as http from "../http.js";
import type * as integrationWebhooks from "../integrationWebhooks.js";
import type * as leads from "../leads.js";
import type * as liveVoiceCall from "../liveVoiceCall.js";
import type * as liveVoiceCallActions from "../liveVoiceCallActions.js";
import type * as outboundCalls from "../outboundCalls.js";
import type * as retellCallUi from "../retellCallUi.js";
import type * as settings from "../settings.js";
import type * as taskStructuredExtract from "../taskStructuredExtract.js";
import type * as tasks from "../tasks.js";
import type * as workerBrowserAgent from "../workerBrowserAgent.js";
import type * as workerVoiceAgent from "../workerVoiceAgent.js";
import type * as workers from "../workers.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  browserLive: typeof browserLive;
  browserRuns: typeof browserRuns;
  browserUseAutomation: typeof browserUseAutomation;
  callLogs: typeof callLogs;
  capturedData: typeof capturedData;
  connectionTest: typeof connectionTest;
  contacts: typeof contacts;
  customers: typeof customers;
  dashboard: typeof dashboard;
  demoBrowserFlows: typeof demoBrowserFlows;
  demoSessions: typeof demoSessions;
  exceptions: typeof exceptions;
  http: typeof http;
  integrationWebhooks: typeof integrationWebhooks;
  leads: typeof leads;
  liveVoiceCall: typeof liveVoiceCall;
  liveVoiceCallActions: typeof liveVoiceCallActions;
  outboundCalls: typeof outboundCalls;
  retellCallUi: typeof retellCallUi;
  settings: typeof settings;
  taskStructuredExtract: typeof taskStructuredExtract;
  tasks: typeof tasks;
  workerBrowserAgent: typeof workerBrowserAgent;
  workerVoiceAgent: typeof workerVoiceAgent;
  workers: typeof workers;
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

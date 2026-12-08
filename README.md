# Actualizer: AI workers that call and browse

Describe a job in plain English and an AI worker does it: a **voice worker** phones someone and follows your script, a **browser worker** opens real web pages and carries out the task. Either way you watch it happen, and the transcript, the steps and the details it captured land in a realtime dashboard with a built-in CRM.

**Live:** https://ai-virtual-workers-platform.vercel.app (no account needed: signed out, you are in a shared demo workspace with made-up data)
**Case study:** https://belchonen123.github.io/work/actualizer.html

![Actualizer home page](docs/screenshot.webp)

## Try it in two minutes

1. Open the [dashboard](https://ai-virtual-workers-platform.vercel.app/dashboard). The banner says you are in the shared demo.
2. Type into **Tell your workforce what to do**, for example "Look up three wholesale vacuum suppliers and their prices". The assistant proposes the work as a card and nothing runs until you confirm.
3. Open [Demo](https://ai-virtual-workers-platform.vercel.app/demo) and start the browser preset to watch a run stream its steps. The voice presets place a real phone call to the number you enter.
4. Click **Create a private workspace** to sign up. Everything you add from then on is visible only to your account.

## The problem

Small operations teams lose hours to work that is the same every time: confirming appointments, qualifying a new lead, checking a supplier's price on a portal. The usual options are to hire for it or to wire together a phone-bot product, a scraping tool and a CRM that do not know about each other.

Actualizer treats all of it as one thing: a **worker** with a job description, and a **task** each time it runs. A call and a web lookup share the same record shape, the same review queue and the same CRM, so the output of one can be the input of the next (a call books the calendar and creates the follow-up; the follow-up email is written from what was said on the call).

## How it fits together

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js app<br/>marketing, dashboard, demo]
  end
  subgraph Convex[Convex backend]
    FN[Queries and mutations<br/>workspace check on every row]
    ACT[Actions<br/>call out to providers]
    DB[(Tables: workers, tasks,<br/>captured data, CRM)]
    CRON[Scheduled jobs]
    HTTP[HTTP routes<br/>provider webhooks]
  end
  UI <-->|realtime subscriptions| FN
  FN --> DB
  FN -->|schedule| ACT
  CRON --> ACT
  ACT -->|write the script, extract fields| Claude[Claude]
  ACT -->|place the call| Retell[Retell AI]
  ACT -->|run the web task| BU[Browser Use Cloud]
  ACT -->|email, text| Msg[Resend, Twilio, Telnyx]
  Retell -->|transcript, call ended| HTTP
  HTTP --> DB
  ACT -->|signed POST| Hook[Your webhook]
  Clerk[Clerk] -.->|who is signed in| FN
```

A run, start to finish:

1. You create a worker from a description. An action asks Claude to turn it into a voice prompt (for Retell) or a browser task plan.
2. Running it creates a `tasks` row. For voice, an action starts the Retell call; for browser, it starts a Browser Use session.
3. Progress streams back. Retell posts transcript updates to a Convex HTTP route; browser steps and screenshots are written as they happen. The dashboard is subscribed, so it updates without polling.
4. When the run ends, Claude extracts structured fields into `capturedData`, the CRM is updated (contact, customer, appointment, follow-up), and anything that failed goes to **Needs review**.
5. If a webhook is configured, the result is POSTed with an HMAC signature and retried on failure.

## What was hard

- **Accounts added to an app that had none.** Every table was written before sign-in existed. Instead of adding a filter to a few hundred handlers and hoping none was missed, `convex/functions.ts` wraps the database for every public query and mutation with row-level rules: a handler that forgets to filter still cannot read or write another workspace's rows, and tables without a rule are denied. Rows from before accounts belong to the demo workspace. `scripts/check-isolation.sh` checks it against a real deployment with two made-up accounts.
- **Calls end messily.** A provider's "call ended" webhook can be late or never arrive, which leaves a task stuck on "in progress". A scheduled job closes calls whose ending was missed, and the dashboard explains failures in plain words instead of showing a provider error code.
- **Voice setup without a setup screen.** A voice worker creates its own Retell agent the first time it is asked to call, so "create worker, press Run" works without a provisioning step.
- **The promise made on the call has to be kept.** If the worker says "I'll email you the catalog", a follow-up is drafted from the transcript after the call. In demo mode only addresses on an allowlist are actually contacted; everything else is drafted and held for a person.
- **Models chosen by what the call is for.** `lib/ai-models.ts` is the only place the app names a model: a more capable model writes the instructions a worker will follow, a mid-size one answers questions and extracts fields, a small one makes short suggestions. Each is overridable with an environment variable.

## What is in the app

| Area | Where | What it does |
| ---- | ----- | ------------ |
| Marketing site | `/`, `/how-it-works`, `/pricing`, `/crm`, `/contact` | Product pages, a contact form and an AI chat widget |
| Live demo | `/demo` | A voice worker calls your phone, or you watch a browser run |
| Dashboard | `/dashboard` | Command box, workers, tasks, needs-review queue, call analytics |
| CRM | `/dashboard/contacts`, `customers`, `deals`, `inbox` | Contacts, accounts, pipeline, a shared inbox |
| Automation | `/dashboard/workflows`, `sequences`, `calendars`, `calendly`, `follow-up-calls` | Multi-step workflows, follow-up sequences, booking calendars, Calendly, and the follow-up call queue |
| Settings | `/dashboard/settings` | Lead stages, custom fields, suggestion guidance, webhooks |
| Reports | `/dashboard/exec`, `/dashboard/worker-analytics` | Summary charts and the virtual-worker digest (calls, connect rate, bookings) |
| Public pages | `/f/<form>`, `/book/<calendar>`, `/p/<page>` | Hosted forms, booking pages and landing pages built in the dashboard |
| HTTP API | `/api/v1/*`, documented at `/docs` | Tasks, workers, captured data, CSV export and import |

## Stack

- **Frontend:** Next.js 16 (App Router), React 19, Tailwind CSS 4
- **Backend:** [Convex](https://convex.dev): queries, mutations, actions, HTTP routes, scheduled jobs
- **Sign-in:** [Clerk](https://clerk.com), optional for visitors (signed out is the shared demo)
- **Voice:** [Retell AI](https://retellai.com)
- **Browser tasks:** [Browser Use](https://browser-use.com) Cloud; a self-hosted runner is in `services/browser-use-runner` as an alternative
- **AI:** Claude (Anthropic), called from Convex actions and the marketing chat route
- **Email and text:** Resend, Postmark inbound, Twilio or Telnyx (all optional)
- **Scheduling:** Calendly API v2 (optional personal access token)

## Calendly and follow-up calls

The virtual worker can read Calendly, store bookings, and queue outbound calls. **Nothing dials, texts, or emails unless you turn it on.** New follow-up rows wait for approval. Dialing also requires both of these, and the default for each is off:

1. The workspace switch on **Follow-up calls** (“Allow approved follow-up calls to dial…”).
2. `FOLLOW_UP_CALLS_ENABLED` set to exactly `1` in the Convex deployment. Unset, empty, and `true` all stay off.

Message drafts (the Calendly link after someone asks to meet) can be approved or rejected in the dashboard. Approving does not send them. `OUTREACH_SEND_ENABLED` is reserved and unused.

### Connect Calendly

Set these on the Convex deployment (names only; `npm run convex:env:push` copies them from `.env.local`):

| Name | Purpose |
| ---- | ------- |
| `CALENDLY_API_TOKEN` | Personal access token. Used by Convex actions. |
| `CALENDLY_WEBHOOK_SIGNING_KEY` | Optional. Signing key for a webhook subscription. Paid Calendly plans only. Requests without a valid signature are rejected. |
| `FOLLOW_UP_CALLS_ENABLED` | Set to `1` only when approved calls should actually dial. |
| `OUTREACH_SEND_ENABLED` | Reserved. Leave unset. |

In Calendly, webhooks require a paid plan. A free plan does not need one. After **Check connection** and **Use this workspace**, a Convex job polls scheduled events and cancellations every 5 minutes and stores them through the same booking path as a webhook, so the two never create two copies of one invitee. The Calendly page shows the last poll time and status.

A paid plan can also subscribe a webhook to:

`https://<your-deployment>.convex.site/calendly-webhook`

Subscribe to `invitee.created`, `invitee.canceled`, and `routing_form_submission.created`. Paste the signing key into `CALENDLY_WEBHOOK_SIGNING_KEY`. Routing form submissions are delivered only by that webhook; the poll covers bookings and cancellations. Then open **Dashboard → Calendly**, run **Check connection**, **Use this workspace**, and **Sync event types**.

Calls still use the existing Retell variables (`RETELL_API_KEY`, `RETELL_OUTBOUND_FROM_NUMBER`). The follow-up queue will not create a Retell agent by itself: the voice worker needs an agent id first (run that worker once from the dashboard).

Quiet hours are fixed: no follow-up dials before 8:00 or at/after 21:00 in the workspace time zone, and business hours can only make that window shorter. A contact marked do-not-call, or tagged `dnc` / `do-not-call`, is skipped. Each row stops after its attempt cap (3 by default, 5 at most).

What is not built yet is listed in [docs/virtual-worker-roadmap.md](docs/virtual-worker-roadmap.md).

## Run it locally

You need Node.js 20 or newer and a Convex account.

```bash
npm install
cp .env.example .env.local      # then fill in the values you have
npm run convex:env:push         # copies server-side keys from .env.local to your Convex dev deployment
npm run dev:with-convex         # Convex and Next.js together
```

Open http://localhost:3000. The dashboard is at `/dashboard`.

Only `NEXT_PUBLIC_CONVEX_URL` is needed to load the app. Sign-in needs the Clerk keys, voice calls need the Retell variables, browser runs need `BROWSER_USE_API_KEY` (without it they play a scripted simulation), the chat widget needs `ANTHROPIC_API_KEY`, and email or text need their own keys. Every variable name is listed in `.env.example` and `.env.convex.example`. Never commit `.env.local`.

## Commands

| Command | Purpose |
| ------- | ------- |
| `npm run dev` | Next.js only |
| `npm run dev:with-convex` | Convex and Next.js in one process |
| `npm run convex:env:push` | Sync selected variables from `.env.local` to Convex |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest) |
| `npx tsc --noEmit` | Type-check |
| `bash scripts/check-isolation.sh` | Checks that two accounts and the demo cannot see each other's data |

## Honest status

This is a working demo, not a finished product.

- **The shared demo is open on purpose.** Signed out, anyone can add, edit and delete what is in it, and can start a worker. Do not put real data there.
- **Private workspaces are isolated in the dashboard**, but two things have not caught up with accounts yet: the HTTP API (`/api/v1/*`) works on the shared demo only, and outbound webhooks can only be configured for the shared demo.
- **The HTTP API is open** unless `REQUIRE_API_AUTH=1` is set, and `/admin` is open unless `ADMIN_SECRET` is set. Set both before hosting a copy with anything real in it.
- **No billing.** Pricing is shown; paid plans start with a conversation.
- **Calls, email and texts use real provider accounts.** Use test numbers and addresses.

## Repo layout

| Path | Role |
| ---- | ---- |
| `app/` | Next.js routes: marketing, dashboard, public pages, API routes |
| `convex/` | Schema, functions, provider webhooks, scheduled jobs. Start with `functions.ts` and `tenancy.ts` |
| `components/` | UI: marketing, dashboard, demo, inbox |
| `lib/` | Shared helpers and their tests |
| `services/browser-use-runner/` | Optional self-hosted browser runner (see its README) |

## Deploy

- **Web app:** on Vercel, built from `main`. Set the variables from `.env.example`. `NEXT_PUBLIC_APP_URL` should be the public address of the site; if it is missing or set to localhost, the app falls back to the host's own address so social previews and links stay correct.
- **Convex:** push functions to the deployment the site uses after setting its secrets in the Convex dashboard.
- **Browser runner (optional):** only if you do not use Browser Use Cloud. Host `services/browser-use-runner` separately (for example Fly.io) and set `BROWSER_USE_RUNNER_URL` and `BROWSER_USE_RUNNER_SECRET` in Convex. It needs Chromium, which a Vercel function cannot run.

## Contact

Ben Tzion Elchonen, belchonen18@gmail.com

## License

Private project unless otherwise noted.

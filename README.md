# Actualizer: AI virtual workers

Hire an AI worker instead of a seat. A worker is a job described in plain English; it places **voice calls** (Retell) or carries out **browser tasks** (Browser Use), and reports back with transcripts, screenshots and captured fields in a realtime dashboard with a built-in CRM.

**Live:** https://ai-virtual-workers-platform.vercel.app
**Repository:** https://github.com/Belchonen123/Ai-Virtual-Workers-Platform

![Actualizer home page](docs/screenshot.webp)

## What is in the app

| Area | Where | What it does |
| ---- | ----- | ------------ |
| Marketing site | `/`, `/how-it-works`, `/pricing`, `/crm`, `/contact` | Product pages, contact form and an AI chat widget |
| Live demo | `/demo` | Try a voice worker on your own phone, or watch a browser run |
| Dashboard | `/dashboard` | Workers, tasks, contacts, customers, deals, inbox, campaigns, sequences, workflows, reports |
| Public pages | `/f/<form>`, `/book/<calendar>`, `/p/<page>` | Hosted forms, booking pages and landing pages built in the dashboard |
| HTTP API | `/api/v1/*`, documented at `/docs` | Tasks, workers, captured data, CSV export and import |

## Stack

- **Frontend:** Next.js 16 (App Router), React 19, Tailwind CSS 4
- **Backend:** [Convex](https://convex.dev) (queries, mutations, actions, HTTP routes, scheduled jobs)
- **Voice:** [Retell AI](https://retellai.com)
- **AI:** Claude (Anthropic), from Convex actions and the marketing chat route
- **Browser automation:** a self-hosted runner in `services/browser-use-runner` (Playwright)
- **Email and SMS:** Resend, Postmark inbound, Telnyx or Twilio (all optional)

## Run it locally

You need Node.js 20 or newer and a Convex account.

```bash
npm install
cp .env.example .env.local      # then fill in the values you have
npm run convex:env:push         # copies server-side keys from .env.local to your Convex dev deployment
npm run dev:with-convex         # Convex and Next.js together
```

Open http://localhost:3000. The dashboard is at `/dashboard`.

Only `NEXT_PUBLIC_CONVEX_URL` is needed to load the app. Voice calls need the Retell variables, the chat widget needs `ANTHROPIC_API_KEY`, and email or SMS need their own keys. Every variable name is listed in `.env.example` and `.env.convex.example`. Never commit `.env.local`.

## Commands

| Command | Purpose |
| ------- | ------- |
| `npm run dev` | Next.js only |
| `npm run dev:with-convex` | Convex and the app in one process |
| `npm run convex:env:push` | Sync selected variables from `.env.local` to Convex |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest) |
| `npx tsc --noEmit` | Type-check |
| `npm run test:e2e` | Playwright tests (needs a running Convex dev deployment) |

## Before putting real data in it

This is a prototype **without sign-in**. Until that is added:

- Anyone who can reach the site can open `/dashboard` and call the Convex functions behind it.
- `/api/v1/*` accepts calls without a key unless `REQUIRE_API_AUTH=1` is set (keys are created under Dashboard → Settings → API keys).
- `/admin` is open unless `ADMIN_SECRET` is set.
- Outbound calls, email and SMS use real provider accounts. Use test numbers and addresses.

## Repo layout

| Path | Role |
| ---- | ---- |
| `app/` | Next.js routes: marketing, dashboard, public pages, API routes |
| `convex/` | Schema, functions, webhooks, scheduled jobs |
| `components/` | UI: marketing, dashboard, demo, inbox |
| `lib/` | Shared helpers and their tests |
| `services/browser-use-runner/` | Optional Node service for browser automation (see its README) |

## Deploy (ChatGPT Sites branch)

This branch (`sites-migration`) builds the app as a Cloudflare Worker with [vinext](https://github.com/cloudflare/vinext) for ChatGPT Sites. The `main` branch still builds with plain Next.js for Vercel.

| Command | Purpose |
| ------- | ------- |
| `npm run install:ci` | Locked install (`npm ci`) |
| `npm run dev` | vinext dev server on port 5173 |
| `npm run build` | Builds the Worker to `dist/server/index.js` and assets to `dist/client` |
| `npm start` | Runs the built Worker locally through Wrangler |

- **Web app:** published by Codex with the Sites tools. `.openai/hosting.json` holds the Site identity; no D1 or R2 storage is used. Secrets are set on the Site, never in source.
- **Public settings:** `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_APP_URL` are read when a request runs, so they can be set on the Site. The other `NEXT_PUBLIC_*` values are optional and are fixed at build time.
- **Convex:** unchanged. `npx convex deploy` after setting the production secrets in the Convex dashboard.
- **Browser runner:** host `services/browser-use-runner` separately (for example Fly.io) and set `BROWSER_USE_RUNNER_URL` and `BROWSER_USE_RUNNER_SECRET` in Convex. The old Vercel route `/_browser-use-runner` does not exist on Sites.

## License

Private project unless otherwise noted.

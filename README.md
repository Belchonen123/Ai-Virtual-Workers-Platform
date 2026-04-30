# AI Virtual Workers Platform

Product-facing app (**Actualizer**): AI workers that run **voice** calls (Retell) and **browser** automation (Browser Use), with a Convex backend for realtime tasks, transcripts, and captured data.

**Repository:** [github.com/Belchonen123/Ai-Virtual-Workers-Platform](https://github.com/Belchonen123/Ai-Virtual-Workers-Platform)

## Stack

- **Frontend:** Next.js 16 (App Router), React 19, Tailwind CSS
- **Backend:** [Convex](https://convex.dev) (queries, mutations, actions, HTTP routes)
- **Voice:** [Retell AI](https://retellai.com) outbound/inbound agents
- **LLM:** Anthropic (Convex actions + optional Next.js marketing chat)
- **Browser automation:** Self-hosted runner under `services/browser-use-runner` (see that folder’s README)

## Prerequisites

- Node.js 20+
- npm
- Convex account (`npx convex dev` links this project to a dev deployment)
- API keys as described in `.env.example`

## Quick start

```bash
npm install
cp .env.example .env.local
# Edit .env.local: Convex URLs, ANTHROPIC_API_KEY, RETELL_API_KEY,
# RETELL_OUTBOUND_FROM_NUMBER (E.164 caller ID from Retell), etc.

# Push server-side secrets from .env.local to your Convex deployment:
npm run convex:env:push

# Convex + Next together (recommended for local dev):
npm run dev:with-convex
```

Open [http://localhost:3000](http://localhost:3000). The dashboard lives under `/dashboard`; public marketing and demo flows use the main routes (`/demo`, `/pricing`, etc.).

## Scripts

| Command | Purpose |
| -------- | ------- |
| `npm run dev` | Next.js only |
| `npm run convex:dev` | Convex codegen/watch only |
| `npm run dev:with-convex` | Convex + Next in one process |
| `npm run convex:env:push` | Sync selected vars from `.env.local` → Convex |
| `npm run build` | Production build |
| `npm run lint` | ESLint |

## Environment notes

- **Never commit** `.env.local` or `.env.convex.local` — they are gitignored.
- Use **`.env.example`** (and **`.env.convex.example`**) as templates.
- Voice outbound calls require **`RETELL_OUTBOUND_FROM_NUMBER`** on the Convex deployment (not only in Next.js).

## Repo layout (high level)

| Path | Role |
| ---- | ---- |
| `app/` | Next.js routes (marketing, dashboard, API routes) |
| `convex/` | Schema, functions, Retell webhooks, Browser Use hooks |
| `components/` | UI (marketing, dashboard, demo) |
| `lib/` | Shared helpers, site config, templates |
| `services/browser-use-runner/` | Optional Node runner for browser automation |

## Deploy

- **Vercel (monorepo):** Root **`vercel.json`** declares **`experimentalServices`**: Next.js at `/` and **`browser-use-runner`** under **`/_browser-use-runner`**. Redeploy/import after committing that file. Set Convex **`BROWSER_USE_RUNNER_URL`** to the full runner endpoint (include **`/run`**), e.g. `https://<your-deployment>.vercel.app/_browser-use-runner/run`, plus **`BROWSER_USE_RUNNER_SECRET`** on both Convex and the runner. The runner uses Playwright/Chromium; if Vercel’s runner service fails to build or run, host **`services/browser-use-runner`** separately (e.g. Fly.io — see that folder’s README).
- **Next.js:** Any Node host; set `NEXT_PUBLIC_*` and server env vars per `.env.example`.
- **Convex:** `npx convex deploy` for production (after configuring prod deployment and secrets in the Convex dashboard).

## License

Private project unless otherwise noted.

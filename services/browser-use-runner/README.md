# Browser Use runner (Convex sidecar)

HTTP service wrapping [`browser-use`](https://www.npmjs.com/package/browser-use) **v0.6.0** (TypeScript + Playwright). Convex posts automation jobs to **`POST /run`** using `BROWSER_USE_RUNNER_URL` (must be the **full URL**, including `/run`).

## Routes

- **`GET /healthz`** — `{ "ok": true }`
- **`POST /run`** — JSON body; header **`X-Runner-Secret`** must equal `BROWSER_USE_RUNNER_SECRET`

## Local development

From this directory:

```bash
npm install && npm start
```

Requires **`ANTHROPIC_API_KEY`** and **`BROWSER_USE_RUNNER_SECRET`** in the environment (optional **`PORT`**, default **8080**). The `postinstall` script installs Chromium for local dev; the Docker image skips that via `npm install --ignore-scripts`.

### Smoke tests (`curl`)

**Health:**

```bash
curl -sS http://127.0.0.1:8080/healthz
```

Expect JSON with `"ok": true`.

**Run a short task:**

```bash
curl -sS -X POST http://127.0.0.1:8080/run \
  -H "Content-Type: application/json" \
  -H "X-Runner-Secret: your-long-random-string" \
  -d '{"taskDescription":"Open https://example.com and read the main heading.","maxSteps":8,"headless":true}'
```

Or use **`npm run healthcheck`** (hits `/healthz` on `PORT` or 8080).

## Environment variables

These names show up across **Convex** and the **runner** (e.g. Fly.io):

| Name | Where to set | Purpose |
|------|----------------|---------|
| **`BROWSER_USE_RUNNER_URL`** | Convex dashboard | Public URL of this service, **including path** `/run` (e.g. `https://your-app.fly.dev/run`). |
| **`BROWSER_USE_RUNNER_SECRET`** | Convex **and** runner | Shared HMAC-style shared secret; Convex sends `X-Runner-Secret`, runner validates. |
| **`BROWSER_LIVE_INGEST_URL`** | Convex dashboard | Usually `https://<deployment>.convex.site/browser-live-step` for live step updates (`X-Browser-Live-Secret`). |
| **`ANTHROPIC_API_KEY`** | **Runner only** (Fly secrets) | Claude API key; the agent runs inside this Node process, not in Convex. |

Optional on the runner: **`BROWSER_USE_ANTHROPIC_MODEL`** (default `claude-sonnet-4-20250514`).

## Docker

Build and run locally:

```bash
docker build -t browser-use-runner .
docker run --rm -p 8080:8080 \
  -e ANTHROPIC_API_KEY \
  -e BROWSER_USE_RUNNER_SECRET \
  browser-use-runner
```

The image is based on **`mcr.microsoft.com/playwright:v1.58.2-jammy`** (Chromium and libraries preinstalled). Dependencies install with **`--ignore-scripts`** to avoid a second Playwright browser download. The process runs as **`pwuser`**.

## Deploy on Fly.io

1. Install the [Fly CLI](https://fly.io/docs/hands-on/install-flyctl/) and log in.
2. Copy **`fly.toml`** and set **`app`** to your Fly app name (or run **`fly launch`** from this folder and merge settings).
3. Set runner secrets (at minimum):

   ```bash
   fly secrets set ANTHROPIC_API_KEY=sk-ant-api03-... BROWSER_USE_RUNNER_SECRET=your-long-random-string
   ```

4. Deploy:

   ```bash
   fly deploy
   ```

5. In the **Convex** dashboard, set:

   - `BROWSER_USE_RUNNER_URL` = `https://<your-app>.fly.dev/run` (or your custom domain + `/run`)
   - `BROWSER_USE_RUNNER_SECRET` = same value as on Fly
   - `BROWSER_LIVE_INGEST_URL` = `https://<your-deployment>.convex.site/browser-live-step`

The sample **`fly.toml`** maps **8080**, enables an HTTP health check on **`/healthz`**, and uses a 2&nbsp;GB VM; increase memory if heavy pages fail under load.

## Response shape

Success **200**: `{ success, extractedData, screenshots, errors, stepCount }` with `screenshots` as `{ step, url, imageBase64 }[]`.

Error **500**: `{ "error": "<message>" }`.

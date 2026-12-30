# LendLoop

**Borrow what you need. Lend what you don't.**

LendLoop is a neighborhood tool-lending board built with **Next.js (App Router)**, **TypeScript**, **Clerk**, **Convex**, **Tailwind CSS**, and self-hosted **n8n** workflow automation.

---

## Features

- **Privacy-Minimized Public Board (`/`):** Displays available tools with **name and category only** (zero owner identity, email, condition, or description in the public Convex query response) plus a Clerk sign-in call to action.
- **Authenticated Lending & Borrowing (`/dashboard`):**
  - **All Tools:** Browse all neighborhood tools with live availability (`Available` / `Borrowed`), category filtering, lender display name, **Trusted Lender** badge, and date-range borrow requests with past-date, duplicate-pending, and overlap protection.
  - **My Listings:** Create, edit, and delete your own tool listings (blocked while an approved loan is active).
  - **My Requests:** Track submitted borrow requests, cancel pending requests, and inspect recent **automation activity** (e.g., *"Notification sent 5 minutes ago"*, *"Reminder sent 2 days ago"*).
  - **Incoming Requests:** Approve, decline, or mark approved loans as returned, with automation activity per loan.
  - **Admin Panel:** Server-enforced `admin` role can remove any listing (without active approved loans), view all platform loans, and mark/unmark any lender as a **Trusted Lender**.
- **Automated n8n Workflows:**
  1. **`01-request-notification.json`:** Triggered on borrow request creation and status transitions; reads exact raw webhook bytes (failing closed if absent), verifies HMAC-SHA256 + ±5 min replay window, deduplicates `eventId`s with a 15-minute TTL, formats a minimized notification, and delivers with automatic retries (3 tries, fixed 2s interval).
  2. **`02-overdue-reminders.json`:** Scheduled daily (09:00 UTC); signs a `GET /api/n8n/overdue-loans` call to Convex, notifies each overdue borrower with per-item error isolation (`continueRegularOutput`), and signs an idempotent `POST /api/n8n/reminder-status` write-back recording `sent` or `failed` per item.
  3. **`03-error-workflow.json`:** Explicit workflow ID `lendloop-error-workflow` linked from Workflows 1 & 2; scrubs signatures, bearer tokens, API keys, emails, and long secret-like strings before emitting failure alerts.

---

## Architecture

```mermaid
flowchart LR
  User["Browser (Next.js App Router)"]
  Clerk["Clerk Auth (JWT + Role Claims)"]
  Convex["Convex Backend\n(Schema, RBAC, HTTP Actions)"]
  N8N["Self-Hosted n8n\n(Docker Compose, 127.0.0.1)"]
  Notifier["Mock Notifier (Local-Dev Only) /\nEmail / Slack / Discord"]

  User -- "Auth & Session" --> Clerk
  User -- "Queries & Mutations (Clerk JWT)" --> Convex
  Convex -- "POST Signed Webhook\n(HMAC-SHA256 + Timestamp)" --> N8N
  N8N -- "GET /api/n8n/overdue-loans\n(Signed HMAC-SHA256)" --> Convex
  N8N -- "POST /api/n8n/reminder-status\n(Signed + Idempotency Key)" --> Convex
  N8N -- "Notifications & Error Alerts\n(3x Retries, 2s Fixed Interval)" --> Notifier
```

---

## Local Setup

### Prerequisites

- **Node.js 20+** and **npm 10+**
- **Docker** and **Docker Compose** (for self-hosted n8n + local mock notifier)
- Free **Clerk** account and **Convex** account

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` (for Next.js) and `.env` (for Docker Compose):

```bash
cp .env.example .env.local
cp .env.example .env
```

Generate strong local secrets:

```bash
openssl rand -hex 32   # Use for N8N_SHARED_SECRET (set in BOTH Convex & .env)
openssl rand -hex 24   # Use for N8N_ENCRYPTION_KEY (set in .env)
```

### 3. Configure Clerk & Convex

1. In **Clerk Dashboard -> JWT Templates**, create a template named `convex` (using Clerk's built-in Convex preset) and include `"role": "{{user.public_metadata.role}}"` in the JWT claims.
   - To grant `admin`, add `{ "role": "admin" }` to that user's **Public Metadata** in Clerk. Removing it demotes the user back to `"user"` on their next sync.
2. Start Convex and sync schema/functions:
   ```bash
   npx convex dev
   ```
3. Set the backend environment variables in your Convex deployment (via Convex Dashboard or `npx convex env set`):
   - `CLERK_JWT_ISSUER_DOMAIN`
   - `N8N_SHARED_SECRET`
   - `N8N_REQUEST_WEBHOOK_URL` (see tunnel note below)

### 4. Start n8n and the Local Mock Notifier

```bash
docker compose up -d --build
```

Both containers bind strictly to loopback (`127.0.0.1`):
- **n8n UI:** `http://127.0.0.1:5678` — **Important:** complete the n8n owner account setup **before** exposing port `5678` via `cloudflared` / `ngrok` for Convex Cloud webhooks.
- **Mock Notifier (local-dev only):** `http://127.0.0.1:4000/notifications` (inspect delivered notifications & error alerts) and `http://127.0.0.1:4000/health`.

Import all 3 workflows in one CLI command (mounted read-only at `/workflows` inside the n8n container):

```bash
docker compose exec n8n n8n import:workflow --separate --input=/workflows
```

Then open n8n UI, activate `LendLoop — 03 Error Workflow`, verify that Workflows 1 & 2 point to it under **Settings -> Error Workflow** (re-link if n8n reassigned workflow IDs during UI import), and activate Workflows 1 & 2.

### 5. Run Next.js

```bash
npm run dev
```

Open `http://localhost:3000`.

---

## Environment Variables

| Variable | Where Used | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next.js (`.env.local`) | Clerk frontend auth |
| `CLERK_SECRET_KEY` | Next.js (`.env.local`) | Clerk middleware verification |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Next.js (`.env.local`) | Post-sign-in redirect (Clerk Core 3 / `@clerk/nextjs` v7) |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Next.js (`.env.local`) | Post-sign-up redirect (Clerk Core 3 / `@clerk/nextjs` v7) |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex Dashboard | Verifies Clerk JWT tokens in Convex |
| `NEXT_PUBLIC_CONVEX_URL` | Next.js (`.env.local`) | Convex realtime client URL |
| `CONVEX_SITE_URL` | n8n (`.env`) | Base URL for Convex HTTP Actions (`/api/n8n/*`) |
| `N8N_SHARED_SECRET` | Convex & n8n (`.env`) | Shared secret for bidirectional HMAC-SHA256 |
| `N8N_REQUEST_WEBHOOK_URL` | Convex Dashboard | Workflow 1 webhook endpoint |
| `WEBHOOK_URL` | n8n (`.env`) | Public/local base URL for n8n webhooks |
| `N8N_SECURE_COOKIE` | n8n (`.env`) | `false` for local HTTP; set `true` behind HTTPS |
| `N8N_ENCRYPTION_KEY` | n8n (`.env`) | Encrypts n8n credentials at rest |
| `NOTIFICATION_WEBHOOK_URL` | n8n (`.env`) | Notification target (defaults to local-dev `mock-notifier`) |
| `ERROR_ALERT_WEBHOOK_URL` | n8n (`.env`) | Error workflow alert target (defaults to local-dev `mock-notifier`) |

---

## Verification & Test Suite

Run all checks locally without requiring external API keys:

```bash
npm run typecheck   # TypeScript strict check (tsc --noEmit)
npm run lint        # ESLint
npm test            # Vitest suite (RBAC, loan lifecycle, HMAC, HTTP endpoints, n8n workflows, mock-notifier, docker-compose)
npm run build       # Production Next.js build
```

---

## Continuous Integration

GitHub Actions workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to `main` and on every pull request targeting `main`:

- **`checks` job:** Node.js 22 with npm cache → `npm ci` → `npm run typecheck` → `npm run lint` → `npm test` → `npm run build`. The build does not need `.env.local`; non-secret `NEXT_PUBLIC_*` placeholders are set only to keep it deterministic.
- **`docker` job:** validates `docker-compose.yml` with `docker compose config -q` (dummy values for the required n8n variables), then builds the `mock-notifier` image and the production Next.js image from the root `Dockerfile`.

The workflow uses least-privilege `permissions: contents: read`, and a `concurrency` group cancels superseded runs on the same ref.

---

## Production Docker Image (Next.js)

The root [`Dockerfile`](Dockerfile) is a multi-stage `node:22-alpine` build:

1. **`deps`** — `npm ci` (full install for building).
2. **`builder`** — `npm run build` with `NEXT_TELEMETRY_DISABLED=1`. `NEXT_PUBLIC_*` values are inlined into the client bundle at build time, so pass them as build args.
3. **`prod-deps`** — `npm ci --omit=dev`, plus the `typescript` package copied from the builder (required at runtime because `next start` loads `next.config.ts`).
4. **`runner`** — runs as the non-root `nextjs` user, `NODE_ENV=production`, listens on `0.0.0.0:3000`, and has a `HEALTHCHECK` against `/`.

Build and run:

```bash
docker build \
  --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_xxx \
  --build-arg NEXT_PUBLIC_CONVEX_URL=https://<deployment>.convex.cloud \
  -t lendloop-web .

docker run -d --name lendloop-web -p 3000:3000 \
  -e CLERK_SECRET_KEY=sk_live_xxx \
  lendloop-web
```

Optional build args: `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`, `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` (default to the routes in `.env.example`). Runtime secrets are passed with `-e` / `--env-file` and are never baked into the image; the root `.dockerignore` excludes `.env*`, `node_modules`, `.next`, tests, and the n8n/mock-notifier sources.

The `docker-compose.yml` stack (n8n + mock-notifier) additionally uses `restart: unless-stopped`, `init: true`, `no-new-privileges`, dropped Linux capabilities on the mock notifier, and `json-file` log rotation (`max-size: 10m`, `max-file: 3`).

---

## Security & Data-Minimization Decisions

1. **Server-Side RBAC in Convex (`convex/lib/auth.ts`):**
   - Every authenticated query and mutation enforces identity via `requireUser` / `requireAdmin` and ownership via `assertToolOwner` / `assertToolOwnerOrAdmin`.
   - Roles are derived exclusively from verified Clerk JWT claims and default safely to `"user"` (including demoting users when `admin` is removed in Clerk). No client mutation accepts a `role` argument.
2. **Strict Public Data Minimization:**
   - `tools.listPublicAvailable` explicitly projects only `{ _id, name, category }` for `available` tools. Owner IDs, names, emails, descriptions, and borrowed items never leave the server on the public route.
   - Authenticated client queries expose only display names and `isTrustedLender` badges — never other users' email addresses.
   - Outbound n8n webhook payloads and `GET /api/n8n/overdue-loans` return only the fields strictly required to send the notification/reminder.
3. **Bidirectional HMAC-SHA256 + Replay Protection (`convex/lib/hmac.ts`):**
   - Both Convex -> n8n and n8n -> Convex requests are signed with HMAC-SHA256 over the canonical string `${timestamp}.${rawBody}`.
   - Receivers fail closed when raw body bytes are missing, validate `X-LendLoop-Timestamp` within a **±5 minute** window, and compare digests in **constant time** (`timingSafeEqualBytes` in Convex Web Crypto; `crypto.timingSafeEqual` in n8n).
   - `GET /api/n8n/overdue-loans` always computes today's UTC date server-side (no unsigned query parameters), and `POST /api/n8n/reminder-status` enforces a **16 KB** body cap.
4. **Idempotent Delivery & Write-Backs:**
   - Workflow 1 deduplicates `eventId`s via workflow static data (15-minute TTL) so retries/replays within the replay window do not send duplicate notifications.
   - `GET /api/n8n/overdue-loans` excludes loans already reminded today (`status === "sent"`).
   - `POST /api/n8n/reminder-status` requires an `idempotencyKey` backed by an indexed lookup in `automationEvents`, verifies the loan is `approved`, enforces field length bounds, and binds `idempotencyKey` to its `loanId`.
5. **Secret Hygiene, Local Isolation & Failure Visibility:**
   - Zero secrets are stored in source code or exported n8n JSON files.
   - Docker ports bind strictly to `127.0.0.1`, and `mock-notifier` is local-dev only.
   - Local Docker Compose sets `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` as a pragmatic demo tradeoff so Code nodes can read `N8N_SHARED_SECRET` directly from environment variables without manual UI credential setup; in production, move signing secrets into n8n Credentials and set `N8N_BLOCK_ENV_ACCESS_IN_NODE=true`.
   - HTTP nodes in n8n are configured with 3 retries at a fixed 2-second interval (`waitBetweenTries: 2000`), and Workflows 1 & 2 link to `03-error-workflow.json`, which scrubs signatures, tokens, API keys, emails, and long secret-like strings before emitting alerts.

---

## What to Change for Production

- **Secret Management & n8n Hardening:** Store `N8N_SHARED_SECRET`, `N8N_ENCRYPTION_KEY`, and provider keys in AWS Secrets Manager / KMS or Vault, support dual-key rotation for zero-downtime HMAC rotation, move n8n secrets into n8n Credentials, and set `N8N_BLOCK_ENV_ACCESS_IN_NODE=true` and `N8N_SECURE_COOKIE=true`.
- **n8n High Availability & Persistence:** Move n8n from default SQLite to managed PostgreSQL with Redis-backed queue mode, TLS termination behind a reverse proxy/ALB, SSO/RBAC on the n8n UI, and restricted network egress/ingress.
- **Notification Delivery:** Replace the local-dev `mock-notifier` with a transactional email provider (Resend, Postmark, or Amazon SES with SPF/DKIM/DMARC) or Slack/Discord with bounce/complaint handling and preference controls.
- **Rate Limiting & Audit Logging:** Add rate limiting on Convex HTTP endpoints and borrow request mutations, ship structured logs and n8n error alerts to Sentry/Datadog/PagerDuty, and sync user deletions/role changes via verified Clerk webhooks.

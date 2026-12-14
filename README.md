# LendLoop

> **Borrow what you need. Lend what you don’t.**

LendLoop is a neighborhood tool-lending board where neighbors list tools they are willing to lend, request to borrow from each other for specific date ranges, and receive automated lifecycle notifications and daily overdue return reminders powered by **n8n**.

Built with **Next.js (App Router)**, **TypeScript**, **Clerk**, **Convex**, and **self-hosted n8n (Docker Compose)**.

---

## Table of Contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Local Setup](#local-setup)
4. [Environment Variables](#environment-variables)
5. [Roles & Server-Side RBAC](#roles--server-side-rbac)
6. [Security & Data-Minimization Decisions](#security--data-minimization-decisions)
7. [Automation, Reliability & Error Handling (n8n)](#automation-reliability--error-handling-n8n)
8. [Testing](#testing)
9. [What I Would Change for Production](#what-i-would-change-for-production)

---

## Features

- **Public Catalog (`/`)**: Read-only list of currently available tools pulled live from Convex displaying **name and category only** (no owner details), paired with a Clerk **“Sign in to lend or borrow”** CTA.
- **Authenticated Workspace (`/board`)**:
  - **Browse tools**: View all neighborhood tools with live availability status (`Available` / `On loan until …`), filter by category, search, see **Trusted Lender** badges, and submit borrow requests for a date range (with overlap protection).
  - **My listings**: Create, edit, and delete your own tool listings (`name`, `category`, `condition`, `short description`).
  - **My requests**: Track outgoing borrow requests, cancel pending requests, and view recent automation activity (e.g. *“Approval notification sent 5 minutes ago”*, *“Reminder sent 2 days ago”*).
  - **Incoming requests**: Approve or decline requests on your own tools, and mark active loans as returned.
  - **Admin panel** (`admin` role only): View all neighborhood loans, remove any listing, grant/revoke **Trusted Lender** status, and inspect n8n Error Workflow alerts.
- **Automated Workflows (`n8n/workflows/`)**:
  1. `01-request-notification.json` — Event-driven borrow lifecycle notifications (`requested`, `approved`, `declined`, `returned`).
  2. `02-overdue-reminders.json` — Daily scheduled overdue reminder job with idempotent Convex write-backs.
  3. `03-error-handler.json` — Centralized n8n Error Workflow that emails ops and persists failure telemetry to Convex so failures are never silent.

---

## Architecture

```mermaid
flowchart LR
    Browser["Next.js App Router\n(Public / & Auth /board)"]
    Clerk["Clerk Auth\n(OIDC + JWT Template)"]
    Convex["Convex Backend\n(Queries, Mutations, RBAC,\nHTTP Actions, Scheduler)"]
    N8N["Self-Hosted n8n\n(Docker Compose)"]
    Mailpit["Mailpit Local SMTP\n(:1025 / Web UI :8025)"]

    Browser -- "Sign in / JWT" --> Clerk
    Browser -- "Verified JWT + Realtime RPC" --> Convex
    Clerk -. "JWKS Verification" .-> Convex

    Convex -- "1. Signed POST Webhook\n(HMAC-SHA256 + Timestamp)" --> N8N
    N8N -- "2. Signed GET /overdue-loans\n& POST /*-status (Idempotent)" --> Convex
    N8N -- "3. Notification / Reminder /\nOps Alert Emails" --> Mailpit
```

### Data Model (`convex/schema.ts`)

| Table | Purpose | Key Indexes |
| --- | --- | --- |
| `users` | Synced from verified Clerk JWT (`clerkId`, `name`, `email`, `role`, `isTrustedLender`) | `by_clerkId`, `by_email` |
| `tools` | Tool listings with soft-delete (`isDeleted`, `deletedAt`, `deletedBy`) to preserve loan audit integrity | `by_owner`, `by_active`, `by_active_category` |
| `loans` | Borrow requests & active/historical loans (`startDate`, `endDate`, `status`, `reminderCount`, `lastReminderSentAt`) | `by_tool_status`, `by_borrower`, `by_lender`, `by_status_endDate` |
| `automationEvents` | Idempotency ledger & activity feed for every notification, reminder, and n8n error | `by_idempotencyKey`, `by_loan`, `by_workflow` |

---

## Local Setup

### Prerequisites

- **Node.js 20+** and **npm**
- **Docker** & **Docker Compose** (for self-hosted n8n + local Mailpit email inbox)
- Free **Clerk** account ([dashboard.clerk.com](https://dashboard.clerk.com))
- Free **Convex** account ([dashboard.convex.dev](https://dashboard.convex.dev))

### Step 1: Install Dependencies

```bash
npm install
```

### Step 2: Generate Local Secrets & Environment Files

Generate three 32-byte hex secrets:

```bash
openssl rand -hex 32   # CONVEX_TO_N8N_HMAC_SECRET
openssl rand -hex 32   # N8N_TO_CONVEX_HMAC_SECRET
openssl rand -hex 32   # N8N_ENCRYPTION_KEY
```

Create `.env.local` (for Next.js) and `.env` (for Docker Compose / n8n) from `.env.example`:

```bash
cp .env.example .env.local
cp .env.example .env
```

### Step 3: Configure Clerk

1. Create an application in the [Clerk Dashboard](https://dashboard.clerk.com) (this repo uses **Clerk Core 3**, `@clerk/nextjs` v7).
2. Copy **Publishable Key** (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`) and **Secret Key** (`CLERK_SECRET_KEY`) into `.env.local`.
3. In Clerk Dashboard, go to **Configure → Sessions → JWT templates → New template → Convex**:
   - Keep the template name as **`convex`** (so `aud` is `"convex"` and `email` is included).
   - Copy the **Issuer** URL (e.g. `https://<your-subdomain>.clerk.accounts.dev`).
   - *(Optional for Clerk-managed RBAC)* Add the custom claim `"role": "{{user.public_metadata.role}}"` to the JWT template so setting `{"role": "admin"}` in a user's Clerk Public Metadata automatically grants admin privileges.

### Step 4: Configure & Start Convex

1. Initialize and start your Convex dev deployment:
   ```bash
   npx convex dev
   ```
   This populates `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` in `.env.local`.
2. Note your **Convex HTTP Actions URL** (`CONVEX_SITE_URL`): replace `.convex.cloud` in `NEXT_PUBLIC_CONVEX_URL` with `.convex.site` (e.g., `https://happy-otter-123.convex.site`), and add `CONVEX_SITE_URL` to `.env`.
3. Set Convex server-side environment variables:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN "https://<your-subdomain>.clerk.accounts.dev"
   npx convex env set ADMIN_EMAILS "your-admin-email@example.com"
   npx convex env set CONVEX_TO_N8N_HMAC_SECRET "<your-outbound-hex-secret>"
   npx convex env set N8N_TO_CONVEX_HMAC_SECRET "<your-inbound-hex-secret>"
   npx convex env set N8N_REQUEST_WEBHOOK_URL "<your-n8n-webhook-url>"
   ```
   > **Connecting Convex Cloud to local n8n**: Because Convex Cloud runs on the internet, it cannot reach `http://localhost:5678` directly for outbound webhooks (Workflow 1). Expose port `5678` temporarily with `npx cloudflared tunnel --url http://localhost:5678` (no account required) or `ngrok http 5678`, and set `N8N_REQUEST_WEBHOOK_URL` to `https://<your-tunnel>/webhook/lendloop-request-event`. (Workflow 2 — Overdue Reminders — initiates outbound calls *from* local n8n *to* Convex Cloud, so it works even without a tunnel!)
4. *(Optional)* Seed sample neighborhood tools + one overdue loan for immediate testing:
   ```bash
   npx convex run seed:seedDemoData
   ```

### Step 5: Start Self-Hosted n8n + Mailpit

Ensure `.env` has `CONVEX_SITE_URL`, `CONVEX_TO_N8N_HMAC_SECRET`, `N8N_TO_CONVEX_HMAC_SECRET`, and `N8N_ENCRYPTION_KEY`, then start the containers:

```bash
docker compose up -d
```

- **n8n UI**: [http://localhost:5678](http://localhost:5678)
- **Mailpit Web Inbox** (view all notification, reminder, and ops error emails): [http://localhost:8025](http://localhost:8025)

Follow [`n8n/README.md`](./n8n/README.md) to:
1. Create the `LendLoop Local SMTP (Mailpit)` credential (`host: mailpit`, `port: 1025`, SSL/TLS off).
2. Import all 3 workflows from `n8n/workflows/`.
3. Set **LendLoop — Error Handler** as the Error Workflow in Workflow 1 & Workflow 2 settings.
4. Activate Workflow 1 and Workflow 2.

### Step 6: Run the Next.js App

```bash
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000).

---

## Environment Variables

| Variable | Where Set | Required | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Yes | Clerk frontend authentication |
| `CLERK_SECRET_KEY` | `.env.local` | Yes | Clerk Next.js middleware & server auth |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | Yes | Convex realtime WebSocket/RPC endpoint |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex Env | Yes | Clerk JWKS issuer URL used by `convex/auth.config.ts` |
| `ADMIN_EMAILS` | Convex Env | Optional | Comma-separated email allowlist bootstrapped as `admin` (alongside Clerk `publicMetadata.role`) |
| `CONVEX_TO_N8N_HMAC_SECRET` | Convex Env & `.env` | Yes | Shared secret signing Convex → n8n webhooks |
| `N8N_TO_CONVEX_HMAC_SECRET` | Convex Env & `.env` | Yes | Shared secret signing n8n → Convex HTTP calls |
| `N8N_REQUEST_WEBHOOK_URL` | Convex Env | Yes | Full URL of n8n's `/webhook/lendloop-request-event` endpoint |
| `CONVEX_SITE_URL` | `.env` (Docker) | Yes | Convex `.convex.site` base URL called by n8n |
| `N8N_ENCRYPTION_KEY` | `.env` (Docker) | Yes | Encrypts n8n's stored SMTP/API credentials at rest |
| `LENDLOOP_FROM_EMAIL` | `.env` (Docker) | Optional | Sender email address (default `notifications@lendloop.local`) |
| `LENDLOOP_OPS_ALERT_EMAIL` | `.env` (Docker) | Optional | Recipient for n8n Error Workflow alerts (`ops@lendloop.local`) |

---

## Roles & Server-Side RBAC

All authorization checks are enforced inside **Convex queries and mutations** (`convex/lib/auth.ts`, `convex/tools.ts`, `convex/loans.ts`, `convex/users.ts`) — never solely in the UI:

| Action | Unauthenticated | `user` | `admin` | Server Enforcement |
| --- | --- | --- | --- | --- |
| View public available tools (`name` + `category` only) | Allowed | Allowed | Allowed | `tools.listPublic` strips all owner/loan fields |
| View full catalog & availability | Denied | Allowed | Allowed | `requireAuth(ctx)` |
| Create tool listing | Denied | Allowed | Allowed | `requireAuth(ctx)`, `ownerId` set from verified user |
| Edit tool listing | Denied | Own only | Own only | `tool.ownerId === user._id` |
| Delete / remove tool listing | Denied | Own only (when not on loan) | Any listing | `tool.ownerId === user._id \|\| effectiveRole === "admin"` |
| Request to borrow tool | Denied | Other users' tools | Other users' tools | Blocks self-borrowing & overlapping approved dates |
| Approve / Decline / Mark Returned | Denied | Lender only | Lender only | `loan.lenderId === user._id` |
| Cancel pending request | Denied | Borrower only | Borrower only | `loan.borrowerId === user._id` |
| View all loans & n8n error logs | Denied | Denied | Allowed | `requireAdmin(ctx)` |
| Mark / revoke Trusted Lender | Denied | Denied | Allowed | `requireAdmin(ctx)` |

**Privilege-escalation protection**: `users.syncCurrentUser` derives `clerkId`, `email`, and `role` strictly from `ctx.auth.getUserIdentity()` (cryptographically verified Clerk JWT) and server-side `ADMIN_EMAILS`. Role is never accepted as a client mutation argument.

---

## Security & Data-Minimization Decisions

1. **Strict Data Minimization**:
   - `tools.listPublic` projects only `{ _id, name, category }`. No owner IDs, names, emails, descriptions, or loan timestamps cross the wire for anonymous visitors.
   - Authenticated catalog & loan views return display names only — neighbor email addresses are never sent to browser clients (except a user's own email and the Admin directory).
   - Convex → n8n webhook payloads and `GET /api/automation/overdue-loans` include only the exact fields required to render and send the notification — no full user documents, Clerk subjects, or unrelated records.
2. **Bidirectional Signed Webhooks (HMAC-SHA256)**:
   - Separate **directional secrets** (`CONVEX_TO_N8N_HMAC_SECRET` vs. `N8N_TO_CONVEX_HMAC_SECRET`) limit blast radius if one side is rotated or compromised.
   - Canonical signed string: `${timestamp}.${METHOD}.${pathname}.${rawBody}`, sent in `X-LendLoop-Timestamp` and `X-LendLoop-Signature: v1=<hex>`.
   - **Replay protection**: Requests older/newer than 5 minutes (`±300s`) are rejected.
   - **Timing-safe verification**: Uses `constantTimeEqual` in Convex (`convex/lib/crypto.ts`) and `crypto.timingSafeEqual` in n8n Code nodes.
   - **Zero secrets in code or workflow JSON**: Exported n8n JSON files reference container env vars (`$env.*`) and named n8n SMTP credentials only.
3. **Auditability & Referential Integrity**:
   - Removing a listing soft-deletes (`isDeleted: true`, `deletedBy`, `deletedAt`) and loans snapshot `toolNameSnapshot`, ensuring loan history and automation audit trails remain intact even if a listing is moderated by an admin.
   - Only the **lender** can mark a loan as returned, preventing a borrower from unilaterally closing an overdue loan to suppress reminders.
4. **Defense-in-Depth Headers**:
   - `next.config.ts` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and restrictive `Permissions-Policy`.
   - Convex HTTP automation endpoints return `Cache-Control: no-store`.

---

## Automation, Reliability & Error Handling (n8n)

- **Idempotency**:
  - Overdue reminders use deterministic keys: `overdue:${loanId}:${YYYY-MM-DD}`.
  - `GET /api/automation/overdue-loans` filters out loans that already have a `sent` event for today.
  - `POST /api/automation/reminder-status` checks `automationEvents.by_idempotencyKey`; duplicate retries return `200 { ok: true, deduplicated: true }` without creating duplicate rows or double-incrementing `reminderCount`.
  - Notification confirmations (`req:${loanId}:${action}:${ts}`) and error logs (`err:${executionId}`) are similarly deduplicated.
- **Retries with Backoff**:
  - Outbound Convex → n8n delivery (`convex/automation.ts`) schedules up to 3 attempts via `ctx.scheduler.runAfter` with exponential backoff (`2s`, `6s`), recording each state transition (`queued` → `sent` / `failed`) visibly on the loan.
  - All n8n Email and HTTP Request nodes enable `retryOnFail: true` (`maxTries: 3`, `waitBetweenTries: 3000`).
- **No Silent Failures**:
  - Both operational workflows are wired to **`LendLoop — Error Handler`** (`03-error-handler.json`), which sanitizes the failure payload (redacting any signatures), emails ops via Mailpit, and posts a signed alert to `POST /api/automation/error-log` so admins see failed automation runs directly in the app.

---

## Testing

Unit tests cover HMAC-SHA256 signing, signature tampering, method/path mismatch, replay-window expiration, constant-time comparison, ISO date validation, date-range overlap detection, and text sanitization:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

---

## What I Would Change for Production

1. **Secrets Management & Key Rotation**:
   - Store HMAC secrets, Clerk keys, and SMTP/API credentials in **AWS Secrets Manager** (or HashiCorp Vault) rather than `.env` files, and support dual-key HMAC verification (`v1` active + `v1` previous secret) for zero-downtime secret rotation.
   - Replace `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` with n8n's native External Secrets integration / custom Header Auth credentials so secrets are never exposed to the general Node environment.
2. **Hardened Self-Hosted n8n Deployment**:
   - Run n8n in **queue mode** on AWS ECS/Fargate behind an ALB with TLS (ACM), backed by **RDS PostgreSQL** (instead of SQLite) and **ElastiCache Redis**, with separate webhook and worker replicas for horizontal scaling and zero dropped webhooks during deploys.
   - Restrict n8n's editor UI (`/`) to an internal VPN/Zero-Trust boundary while exposing only `/webhook/*` publicly.
3. **Transactional Email & Deliverability**:
   - Replace local Mailpit with **AWS SES** or **Postmark/Resend** configured with SPF, DKIM, and DMARC, plus bounce/complaint webhooks to suppress undeliverable addresses.
4. **Observability, Alerting & Compliance Logging**:
   - Forward Next.js, Convex, and n8n structured logs and traces to **Datadog** and capture frontend/backend exceptions in **Sentry** (with PII scrubbing enabled).
   - Route n8n Error Workflow alerts to PagerDuty/Slack and add a dead-letter replay workflow for failed webhook deliveries.
   - Add an immutable audit log table (or stream to S3/CloudTrail-adjacent WORM storage) for all admin actions (`remove`, `setTrustedLender`).
5. **Rate Limiting, CSP & Abuse Prevention**:
   - Add edge rate limiting (e.g., AWS WAF / Cloudflare / Upstash) on public pages, auth endpoints, and n8n webhook endpoints, plus a strict nonce-based `Content-Security-Policy` header.
   - Require verified neighborhood membership (invite codes or address verification) and add automated Convex backend integration tests (`convex-test`) in CI covering every RBAC boundary.

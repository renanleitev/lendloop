# LendLoop n8n Workflows

This directory contains the exported, secret-free n8n workflow definitions for LendLoop:

1. [`01-request-notification.json`](./workflows/01-request-notification.json) — Receives HMAC-SHA256 signed borrow lifecycle webhooks from Convex (`loan.requested`, `loan.approved`, `loan.declined`, `loan.returned`), verifies signature & replay window, sends a minimal email via Mailpit/SMTP, and confirms delivery back to Convex idempotently.
2. [`02-overdue-reminders.json`](./workflows/02-overdue-reminders.json) — Runs daily at `09:00 UTC` (and supports manual testing), fetches overdue loans from Convex `GET /api/automation/overdue-loans` with an HMAC-SHA256 signature, emails each borrower, and writes reminder status back idempotently to `POST /api/automation/reminder-status`.
3. [`03-error-handler.json`](./workflows/03-error-handler.json) — Triggered automatically whenever Workflow 1 or Workflow 2 fails after retries. Sanitizes error context, emails ops (`ops@lendloop.local`), and writes an idempotent alert to Convex (`POST /api/automation/error-log`) so failures surface in the Admin panel.

## Import & Wire Up in Local n8n

1. Start n8n and Mailpit:
   ```bash
   docker compose up -d
   ```
2. Open n8n at [http://localhost:5678](http://localhost:5678) and complete initial owner setup.
3. Create the SMTP credential:
   - Go to **Credentials → Add Credential → SMTP**
   - Name: `LendLoop Local SMTP (Mailpit)`
   - Host: `mailpit`
   - Port: `1025`
   - SSL/TLS: `Off` (and **Disable STARTTLS**: `On`)
   - User / Password: leave blank
4. Import all three JSON files from `n8n/workflows/` (**Workflows → Import from File**):
   - First import `03-error-handler.json` and save it.
   - Import `01-request-notification.json` and `02-overdue-reminders.json`.
   - In both Workflow 1 and Workflow 2, open **Settings (⋯) → Error Workflow** and select **LendLoop — Error Handler**.
   - Select the `LendLoop Local SMTP (Mailpit)` credential on each **Send Email** node.
   - Toggle both Workflow 1 and Workflow 2 to **Active**.
5. View all sent emails in Mailpit at [http://localhost:8025](http://localhost:8025).

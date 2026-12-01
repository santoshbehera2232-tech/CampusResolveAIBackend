# CampusResolve AI — API Documentation

## Express Public & Auth APIs (`/api`)

### Health
- `GET /api/health` — Returns backend readiness, Supabase configuration status, and Google ADK service `/health` status.

### Authentication & Profile
- `GET /api/auth/status` — Returns `{ supabaseConfigured: boolean }`.
- `GET /api/auth/me` *(Bearer JWT)* — Returns authenticated Supabase user and `profiles` row.
- `PATCH /api/auth/profile` *(Bearer JWT)* — Updates `full_name`, `student_roll_number`, `department_or_hostel`, `phone`, `preferred_language` (`en|hi|or`), and `email_notifications_enabled`. Role escalation is blocked.
- `POST /api/auth/sync-profile` *(Bearer JWT)* — Idempotently ensures a `profiles` row exists.

### Complaints (Student & Admin, RLS-Enforced)
- `GET /api/complaints` *(Bearer JWT)* — Lists own complaints for students, or all complaints for admins. Supports `?status=` and `?category=`.
- `GET /api/complaints/stats` *(Bearer JWT)* — Returns `{ total, open, inProgress, resolved, duplicate }`.
- `GET /api/complaints/:id` *(Bearer JWT)* — Returns complaint details, `complaint_history` timeline, and short-lived `signedImageUrl` for private attachments.
- `POST /api/complaints` *(Bearer JWT, `multipart/form-data` or JSON)* — Validates fields, converts optional image (max 5MB JPEG/PNG/WebP) to WebP in private storage, persists complaint with `submission_idempotency_key`, enqueues `workflow_jobs`, sends `notify.complaint_submitted`, and starts Google ADK workflow asynchronously.
- `POST /api/complaints/:id/withdraw` *(Bearer JWT)* — Allows student to withdraw own `OPEN` or `PENDING APPROVAL` complaint.

### Admin Operations (Requires `role = 'admin'`)
- `GET /api/admin/overview` — Real-time metrics, department analytics, urgent complaints, and recent activity.
- `GET /api/admin/approvals?status=PENDING` — Lists AI approval proposals.
- `POST /api/admin/approvals/:id/decide` — Records `APPROVED | REJECTED | MODIFIED` decision, reason, and modifications, then resumes Google ADK post-approval graph workflow.
- `PATCH /api/admin/complaints/:id/status` — Updates ticket status, department assignment, and resolution notes, and triggers Brevo notification commands.
- `GET /api/admin/departments`, `POST /api/admin/departments`, `PATCH /api/admin/departments/:id` — Manage departments and availability.
- `GET /api/admin/agent-logs` — View Google ADK node execution telemetry.
- `GET /api/admin/notifications`, `POST /api/admin/notifications/:id/retry`, `POST /api/admin/notifications/retry-bulk` (`{ confirmed: true, notification_ids: [...] }`) — Brevo Notification Console & retry actions.

### Notifications & Webhooks
- `POST /api/notifications/internal/command` *(Requires `X-Internal-Secret`)* — Trusted command endpoint invoked by Google ADK tools.
- `POST /api/notifications/webhook/brevo` *(Requires `BREVO_WEBHOOK_SECRET` via Bearer or `X-Brevo-Webhook-Secret`)* — Updates notification status (`DELIVERED`, `DEFERRED`, `BOUNCED`, `BLOCKED`, `FAILED`).

## Google ADK Internal Service (`http://127.0.0.1:8001`)
All `/adk/*` endpoints require `X-Internal-Secret`.
- `GET /health` — Reports ADK runtime status, model, and compiled `Workflow` graph names.
- `POST /adk/workflows/start` — Starts `campus_complaint_pre_approval_graph` asynchronously.
- `POST /adk/workflows/resume` — Executes `campus_complaint_post_approval_graph` after verified admin decision.
- `GET /adk/workflows/{complaint_id}` — Returns workflow checkpoint state and `agent_logs`.

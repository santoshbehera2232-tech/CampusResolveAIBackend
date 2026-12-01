# CampusResolve AI — Testing & Verification Guide

## Automated Test Suites

### 1. Backend SSR, SEO, Security & Brevo Template Tests
```bash
npm run test:backend
```
Covers:
- HTML escaping & English/Hindi/Odia template rendering in Brevo service
- Express SSR HTML output (`<h1>`, canonical tags, JSON-LD `FAQPage`, `Organization`, `SoftwareApplication`)
- `noindex, nofollow` on `/login` and private portals
- `/sitemap.xml` exclusion of `/admin` and `/student`
- `/robots.txt` Googlebot asset allow rules & private disallow rules
- Direct 301 redirect (`/about-us` -> `/about`) without chains
- Custom HTTP 404 status and page rendering
- Authentication and `X-Internal-Secret` rejection on protected endpoints

### 2. Google ADK Graph Workflow & Schema Tests
```bash
adk_service\.venv\Scripts\python.exe -m pytest adk_service/tests -v
```
(Or run via `python -m unittest` / import verification if `pytest` is not installed.)

### 3. Live End-to-End Verification Checklist (With Configured `.env`)
1. Student registration, email login, session persistence, and password reset.
2. Admin login & RBAC verification (student token rejected on `/api/admin/*`).
3. Submit complaints in English, Hindi, and Odia with WebP/PNG/JPEG attachment.
4. Confirm Google ADK pre-approval graph executes `validate_and_normalize -> complaint_understanding -> investigation -> duplicate_decision_gate -> resolution_planning -> create_approval_gate` and pauses at `WAITING_APPROVAL`.
5. Submit duplicate complaint -> verify `duplicate_decision_gate` routes to `handle_duplicate_stop` without creating a new ticket.
6. Admin approves/modifies/rejects in `/admin/approvals` -> verify post-approval ADK graph assigns ticket transactionally and dispatches Brevo notification.
7. Verify Brevo API / SMTP send, `provider_message_id` persistence, retry backoff, and `/api/notifications/webhook/brevo` signature verification.
8. Run Lighthouse / PageSpeed Insights against `/` and public routes to verify LCP, INP, CLS, FCP, and TTFB.

# CampusResolve AI — Intelligent Campus Problem Solver

Production-grade Agentic AI college complaint resolution platform powered by **Google ADK (Python)**, **React + Vite SSR**, **Express.js**, **Supabase (PostgreSQL, Auth, RLS, Private Storage)**, and **Brevo Transactional Email (API + SMTP)**.

## Architecture Overview

1. **Frontend (`frontend/`)**: React 18, Vite, Tailwind CSS, Lucide React, React Router, and `react-helmet-async` with SSR (`entry-server.jsx`) and client hydration (`entry-client.jsx`).
2. **Backend & Notification Service (`backend/`)**: Node.js + Express.js serving:
   - Server-side rendered public SEO pages, `sitemap.xml`, `robots.txt`, direct 301 redirects, and custom HTTP 404 responses.
   - Authenticated REST APIs verified against Supabase Auth & Row Level Security.
   - Private image upload validation, WebP optimization (`sharp`), and signed URL access.
   - Command-triggered Brevo notification service supporting both **Brevo Transactional API** and **Brevo SMTP** (TLS-verified via Nodemailer), idempotency keys, exponential backoff retries, and verified Brevo webhook delivery tracking.
3. **Google ADK Orchestrator (`adk_service/`)**: Python `google-adk` graph-based `Workflow` runtime (explicit conditional edges, `RetryConfig`, timeouts, Pydantic `output_schema` boundaries):
   - **Agent 1 — Complaint Understanding** (English, Hindi, Odia)
   - **Agent 2 — Investigation** (real Supabase duplicate/related complaint search)
   - **Duplicate Decision Gate** (halts duplicate ticket creation)
   - **Agent 3 — Resolution Planning** (reads live `departments` availability & SLAs)
   - **Human Approval Gate** (persists `PENDING` in `approval_requests`, pauses durably)
   - **Agent 4 — Action & Follow-up** (transactional ticket assignment RPC, execution logs, Brevo notification command, scheduled follow-ups via `APScheduler`)
4. **Database (`supabase/migrations/`)**: Complete SQL migrations (`001_initial_schema.sql`, `002_seed_departments.sql`) with UUID primary keys, indexes, RLS policies, private storage bucket, and transactional assignment RPC.

## Local Setup

### 1. Environment Variables
Copy `.env.example` to `.env` and populate:
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- `GEMINI_API_KEY` (server-side only for Google ADK)
- `BREVO_API_KEY` and/or `SMTP_USER` + `SMTP_KEY`

### 2. Apply Supabase Migrations
Run the SQL files in Supabase SQL Editor (in order):
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_seed_departments.sql`

To promote a user to Administrator:
```sql
UPDATE public.profiles SET role = 'admin' WHERE email = 'admin@yourdomain.edu';
```

### 3. Install & Build
```bash
npm run install:all
npm run build
```

### 4. Run Localhost (Express SSR + Google ADK Service)
```bash
npm run dev
```
- **Web App & Express SSR + API**: `http://localhost:3000`
- **Google ADK Python Runtime**: `http://127.0.0.1:8001`

## Google Search Console & Technical SEO
- **HTML Tag Verification**: Set `GOOGLE_SITE_VERIFICATION` in `.env` to inject `<meta name="google-site-verification" ... />` on public pages.
- **HTML File Verification**: Set `GOOGLE_SITE_VERIFICATION=google<token>.html` to serve the verification file automatically at `/google<token>.html`.
- **DNS Verification**: Add a TXT record (`google-site-verification=<token>`) in your domain DNS settings.
- **Sitemap Submission**: Submit `${APP_BASE_URL}/sitemap.xml` in Google Search Console -> *Indexing -> Sitemaps*. Verify `robots.txt` at `/robots.txt` allows `/` and `/assets/` while excluding `/student`, `/admin`, `/login`, `/register`, and `/api/`.
- **URL Inspection**: Test `/`, `/features`, `/how-it-works`, `/technology`, `/faq`, and `/resources` in Search Console URL Inspection to confirm server-rendered HTML, canonical URLs, and valid JSON-LD (`FAQPage`, `BreadcrumbList`, `Article`, `Person`, `Organization`, `SoftwareApplication`).

## Brevo Deliverability & Webhook Setup
- Configure **SPF**, **DKIM**, and **DMARC** DNS records on your sending domain in the Brevo Sender & Domains dashboard before production launch.
- Register a Brevo Transactional Webhook pointing to `https://your-domain/api/notifications/webhook/brevo` with header `X-Brevo-Webhook-Secret: <BREVO_WEBHOOK_SECRET>` (or Bearer token).

## Deployment Notes
- **Live Render Google ADK Service (`ADK_SERVICE_URL`):** `https://campusresolveaibackend-1.onrender.com` (health check: `/health`)
- **Express Backend + SSR (`campusresolve-backend`):**
  - Build: `npm run install:all && npm run build`
  - Start: `NODE_ENV=production node backend/src/server.js`
  - Health check: `/api/health`
  - Set `ADK_SERVICE_URL=https://campusresolveaibackend-1.onrender.com` in the Express backend's Render environment variables.
- See [render.yaml](render.yaml) for the complete two-service Render Blueprint (`campusresolve-adk` + `campusresolve-backend`).

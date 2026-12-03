# CampusResolve AI — Frontend (React + Vite + Tailwind + SSR)

- **Live Vercel Deployment:** https://campus-resolve-ai-frontend-89nn-pxwl65l3q-the-titans1.vercel.app
- **Public Production URL:** https://campus-resolve-ai-frontend-89nn.vercel.app

Frontend application for **CampusResolve AI — Intelligent Campus Problem Solver**, featuring:
- Server-Side Rendered (SSR) public SEO pages (`/`, `/about`, `/features`, `/how-it-works`, `/technology`, `/faq`, `/resources`, `/press`, `/contact`, `/privacy`, `/terms`)
- Student Portal (`/login`, `/register`, `/student`, `/student/submit`, `/student/complaints/:id`, `/student/profile`)
- Separate Campus Administrator Portal (`/admin/login`, `/admin/dashboard`, `/admin/complaints`, `/admin/approvals`, `/admin/resolutions`, `/admin/departments`, `/admin/logs`, `/admin/notifications`, `/admin/reports`, `/admin/profile`)
- Supabase Auth & Realtime synchronization + In-App Notification Bell

## Setup
```bash
npm install
cp .env.example .env
npm run dev
```
Build client & SSR bundles:
```bash
npm run build
```

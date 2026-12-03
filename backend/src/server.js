import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { config, isSupabaseConfigured } from './config.js';
import { generalApiLimiter } from './middleware/rateLimit.js';
import authRoutes from './routes/auth.js';
import complaintRoutes from './routes/complaints.js';
import adminRoutes from './routes/admin.js';
import aiRoutes from './routes/ai.js';
import notificationRoutes from './routes/notifications.js';
import seoRoutes, { LEGACY_REDIRECTS_301, PUBLIC_ROUTES } from './routes/seo.js';
import { processDueNotificationRetries } from './services/brevo/commandService.js';
import { checkAdkHealth, resumeAdkComplaintWorkflow, startAdkComplaintWorkflow } from './services/adkClient.js';
import { getSupabaseAdmin } from './lib/supabase.js';

export async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Compression for sub-2s performance SEO
  app.use(compression());

  // Security headers (allow Vite HMR & Supabase in CSP)
  app.use(
    helmet({
      contentSecurityPolicy: false, // Configured per deployment reverse proxy; keeps inline JSON-LD & Vite dev clean
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  const corsOptions = {
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Idempotency-Key', 'X-Internal-Secret']
  };

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Direct 301 redirects (zero redirect chains)
  app.use((req, res, next) => {
    const cleanPath = req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path;
    if (cleanPath !== req.path && req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.redirect(301, cleanPath + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''));
    }
    const target = LEGACY_REDIRECTS_301[cleanPath];
    if (target) {
      return res.redirect(301, target);
    }
    return next();
  });

  // SEO endpoints (robots.txt, sitemap.xml, GSC verification)
  app.use('/', seoRoutes);

  // Health & Readiness
  app.get('/api/health', async (req, res) => {
    let adkStatus = { status: 'unreachable' };
    try {
      adkStatus = await checkAdkHealth();
    } catch (err) {
      adkStatus = { status: 'unreachable', error: err.message };
    }
    res.json({
      ok: true,
      service: 'campusresolve-backend',
      supabaseConfigured: isSupabaseConfigured(),
      adk: adkStatus,
      timestamp: new Date().toISOString()
    });
  });

  // API Routes (/api/auth is exempt from rate limiting so students can log in unlimited times)
  app.use('/api/auth', authRoutes);
  app.use('/api', generalApiLimiter);
  app.use('/api/complaints', complaintRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/notifications', notificationRoutes);

  // Explicit 404 for unknown API paths
  app.use('/api/*', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // SSR + Static Assets Integration
  const frontendRoot = path.join(config.rootDir, 'frontend');
  let vite = null;
  let prodTemplate = '';
  let prodRender = null;

  if (!config.isProd) {
    const viteEntry = pathToFileURL(path.join(frontendRoot, 'node_modules/vite/dist/node/index.js')).href;
    const { createServer: createViteServer } = await import(viteEntry);
    vite = await createViteServer({
      root: frontendRoot,
      server: { middlewareMode: true, hmr: { port: 24679 } },
      appType: 'custom'
    });
    app.locals.vite = vite;
    app.use(vite.middlewares);
  } else {
    const clientDist = path.join(frontendRoot, 'dist/client');
    const serverEntry = pathToFileURL(path.join(frontendRoot, 'dist/server/entry-server.js')).href;
    prodTemplate = fs.readFileSync(path.join(clientDist, 'index.html'), 'utf-8');
    prodRender = (await import(serverEntry)).render;
    app.use(
      '/assets',
      express.static(path.join(clientDist, 'assets'), {
        maxAge: '1y',
        immutable: true
      })
    );
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  }

  // Known route paths for accurate HTTP 200 vs 404 status codes
  const KNOWN_APP_ROUTES = new Set([
    ...PUBLIC_ROUTES.map((r) => r.path),
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
    '/student',
    '/student/submit',
    '/student/profile',
    '/admin',
    '/admin/login',
    '/admin/dashboard',
    '/admin/complaints',
    '/admin/approvals',
    '/admin/resolutions',
    '/admin/departments',
    '/admin/logs',
    '/admin/notifications',
    '/admin/reports',
    '/admin/analytics',
    '/admin/profile'
  ]);

  app.get('*', async (req, res, next) => {
    const url = req.originalUrl;
    const reqPath = req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path;

    try {
      let template;
      let render;
      if (!config.isProd) {
        template = fs.readFileSync(path.join(frontendRoot, 'index.html'), 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        const mod = await vite.ssrLoadModule('/src/entry-server.jsx');
        render = mod.render;
      } else {
        template = prodTemplate;
        render = prodRender;
      }

      const initialConfig = {
        appBaseUrl: config.appBaseUrl,
        supabaseUrl: config.supabaseUrl,
        supabaseAnonKey: config.supabaseAnonKey,
        googleSiteVerification: config.seo.googleSiteVerification
      };

      const { html: appHtml, headHtml, statusCode } = await render(url, initialConfig);
      const isKnown = KNOWN_APP_ROUTES.has(reqPath) || reqPath.startsWith('/student/complaints/');
      const finalStatus = statusCode || (isKnown ? 200 : 404);

      const envScript = `<script>window.__CAMPUS_CONFIG__=${JSON.stringify(initialConfig).replace(/</g, '\\u003c')};</script>`;
      const fullHtml = template
        .replace('<!--app-head-->', `${headHtml}\n${envScript}`)
        .replace('<!--app-html-->', appHtml);

      res.status(finalStatus).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(fullHtml);
    } catch (err) {
      if (!config.isProd && vite) {
        vite.ssrFixStacktrace(err);
      }
      return next(err);
    }
  });

  // Global error handler
  app.use((err, req, res, _next) => {
    const isUploadError =
      err.name === 'MulterError' ||
      (typeof err.message === 'string' && err.message.includes('images are permitted'));
    const status = err.statusCode || (isUploadError ? 400 : 500);
    const message = status >= 500 && config.isProd ? 'Internal server error.' : err.message || 'Unexpected error.';
    if (status >= 500) {
      console.error('[Server Error]', err);
    }
    res.status(status).json({ error: message });
  });

  return app;
}

// Durable recovery worker for pending workflow jobs & notification retries
async function runBackgroundMaintenance() {
  try {
    await processDueNotificationRetries();
    if (!isSupabaseConfigured()) return;

    const admin = getSupabaseAdmin();
    const { data: pendingJobs } = await admin
      .from('workflow_jobs')
      .select('*')
      .in('status', ['PENDING', 'FAILED'])
      .lte('scheduled_for', new Date().toISOString())
      .lt('attempts', 3)
      .limit(5);

    for (const job of pendingJobs || []) {
      const nextAttempts = (job.attempts || 0) + 1;
      await admin
        .from('workflow_jobs')
        .update({ status: 'PROCESSING', attempts: nextAttempts })
        .eq('id', job.id)
        .eq('status', job.status);

      try {
        if (job.job_type === 'START_WORKFLOW') {
          await startAdkComplaintWorkflow({
            complaintId: job.complaint_id,
            idempotencyKey: job.idempotency_key
          });
        } else if (job.job_type === 'RESUME_APPROVAL') {
          await resumeAdkComplaintWorkflow({
            complaintId: job.complaint_id,
            approvalRequestId: job.payload.approval_request_id,
            decision: job.payload.decision,
            adminId: job.payload.admin_id,
            reason: job.payload.reason,
            departmentId: job.payload.approved_department_id,
            priority: job.payload.approved_priority
          });
        }
        await admin.from('workflow_jobs').update({ status: 'COMPLETED', last_error: null }).eq('id', job.id);
      } catch (err) {
        const finalStatus = nextAttempts >= (job.max_attempts || 3) ? 'DEAD_LETTER' : 'FAILED';
        await admin
          .from('workflow_jobs')
          .update({
            status: finalStatus,
            last_error: String(err.message).slice(0, 300),
            scheduled_for: new Date(Date.now() + nextAttempts * 30000).toISOString()
          })
          .eq('id', job.id);
      }
    }
  } catch (err) {
    console.error('[Maintenance Loop]', err.message);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isDirectRun) {
  createServer().then((app) => {
    app.listen(config.port, () => {
      console.log(`[CampusResolve] Express + SSR server listening on ${config.appBaseUrl}`);
      setInterval(runBackgroundMaintenance, 30000);
    });
  });
}

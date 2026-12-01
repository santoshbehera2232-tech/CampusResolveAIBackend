import express from 'express';
import { config } from '../config.js';

const router = express.Router();

export const PUBLIC_ROUTES = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/about', changefreq: 'monthly', priority: '0.8' },
  { path: '/features', changefreq: 'monthly', priority: '0.9' },
  { path: '/how-it-works', changefreq: 'monthly', priority: '0.9' },
  { path: '/technology', changefreq: 'monthly', priority: '0.8' },
  { path: '/faq', changefreq: 'monthly', priority: '0.8' },
  { path: '/contact', changefreq: 'monthly', priority: '0.7' },
  { path: '/resources', changefreq: 'weekly', priority: '0.8' },
  { path: '/resources/agentic-triage-in-higher-education', changefreq: 'monthly', priority: '0.7' },
  { path: '/resources/multilingual-campus-support-english-hindi-odia', changefreq: 'monthly', priority: '0.7' },
  { path: '/resources/human-in-the-loop-governance-for-campus-operations', changefreq: 'monthly', priority: '0.7' },
  { path: '/press', changefreq: 'monthly', priority: '0.6' },
  { path: '/privacy', changefreq: 'yearly', priority: '0.4' },
  { path: '/terms', changefreq: 'yearly', priority: '0.4' }
];

// Direct 301 redirects for obsolete or alias URLs (eliminates redirect chains)
export const LEGACY_REDIRECTS_301 = {
  '/home': '/',
  '/index.html': '/',
  '/about-us': '/about',
  '/faq.html': '/faq',
  '/privacy-policy': '/privacy',
  '/terms-of-service': '/terms',
  '/terms-and-conditions': '/terms',
  '/blog': '/resources',
  '/articles': '/resources',
  '/contact-us': '/contact',
  '/agentic-ai': '/technology'
};

router.get('/robots.txt', (req, res) => {
  const baseUrl = config.appBaseUrl;
  const content = [
    '# CampusResolve AI — Search Engine Crawling Policy',
    'User-agent: *',
    'Allow: /',
    'Allow: /assets/',
    'Allow: /favicon.svg',
    '',
    '# Exclude private dashboards, auth portals, and API endpoints',
    'Disallow: /student',
    'Disallow: /student/',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /forgot-password',
    'Disallow: /reset-password',
    'Disallow: /api/',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`
  ].join('\n');

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.status(200).send(content);
});

router.get('/sitemap.xml', (req, res) => {
  const baseUrl = config.appBaseUrl;
  const lastmod = new Date().toISOString().split('T')[0];

  const urlsXml = PUBLIC_ROUTES.map(
    (route) => `  <url>
    <loc>${baseUrl}${route.path}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${route.changefreq}</changefreq>
    <priority>${route.priority}</priority>
  </url>`
  ).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>`;

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.status(200).send(xml);
});

// Optional Google Search Console HTML file verification support
router.get('/google:token.html', (req, res, next) => {
  const expected = config.seo.googleSiteVerification;
  if (!expected) return next();
  const token = req.params.token;
  if (`google${token}.html` === expected || token === expected) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(`google-site-verification: google${token}.html`);
  }
  return next();
});

export default router;

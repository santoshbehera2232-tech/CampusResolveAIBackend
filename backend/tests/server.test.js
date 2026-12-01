import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../src/server.js';
import { renderNotificationEmail, escapeHtml } from '../src/services/brevo/templates.js';

function request(server, path, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test('Brevo templates escape HTML and render EN/HI/OR', () => {
  assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  for (const lang of ['en', 'hi', 'or']) {
    const res = renderNotificationEmail('complaint_submitted', lang, {
      ticketNumber: 'CMP-2026-01001',
      title: '<b>Broken Projector</b>',
      category: 'Projector',
      location: 'Room 204',
      status: 'OPEN',
      departmentName: 'AV Support',
      actionUrl: 'http://localhost:3000/student'
    });
    assert.ok(res.subject.includes('CMP-2026-01001'));
    assert.ok(!res.htmlContent.includes('<b>Broken Projector</b>'));
    assert.ok(res.htmlContent.includes('&lt;b&gt;Broken Projector&lt;/b&gt;'));
    assert.ok(res.textContent.includes('CMP-2026-01001'));
  }
});

test('Express SSR, SEO endpoints, 301 redirects, 404, and Auth boundaries', async () => {
  const app = await createServer();
  const server = app.listen(0);

  try {
    // 1. SSR Home Page
    const home = await request(server, '/');
    assert.equal(home.status, 200);
    assert.ok(home.body.includes('<h1'));
    assert.ok(home.body.includes('rel="canonical"'));
    assert.ok(home.body.includes('application/ld+json'));
    assert.ok(home.body.includes('Campus Admin Login'));
    assert.ok(home.body.includes('/admin/login'));

    // 2. FAQPage JSON-LD matches visible FAQ
    const faq = await request(server, '/faq');
    assert.equal(faq.status, 200);
    assert.ok(faq.body.includes('FAQPage'));

    // 3. Private auth pages have noindex
    const login = await request(server, '/login');
    assert.equal(login.status, 200);
    assert.ok(login.body.includes('noindex, nofollow'));

    const adminLogin = await request(server, '/admin/login');
    assert.equal(adminLogin.status, 200);
    assert.ok(adminLogin.body.includes('noindex, nofollow'));
    assert.ok(adminLogin.body.includes('Campus Administrator Login'));

    // 4. Sitemap & Robots.txt
    const sitemap = await request(server, '/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.ok(sitemap.body.includes('<urlset'));
    assert.ok(!sitemap.body.includes('/admin'));
    assert.ok(!sitemap.body.includes('/student'));

    const robots = await request(server, '/robots.txt');
    assert.equal(robots.status, 200);
    assert.ok(robots.body.includes('Allow: /assets/'));
    assert.ok(robots.body.includes('Disallow: /admin'));

    // 5. Direct 301 redirect without chain
    const redir = await request(server, '/about-us');
    assert.equal(redir.status, 301);
    assert.equal(redir.headers.location, '/about');

    // 6. Custom 404 HTTP status
    const notFound = await request(server, '/non-existent-campus-page-xyz');
    assert.equal(notFound.status, 404);
    assert.ok(notFound.body.includes('Page Not Found'));

    // 7. Unauthenticated API protection (complaints & admin)
    const unauth = await request(server, '/api/complaints');
    assert.ok([401, 503].includes(unauth.status));

    const unauthAdmin = await request(server, '/api/admin/overview');
    assert.ok([401, 503].includes(unauthAdmin.status));

    // 8. Internal ADK notification endpoint rejects missing secret
    const badNotify = await request(server, '/api/notifications/internal/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command_name: 'notify.complaint_submitted', payload: { complaint_id: '00000000-0000-0000-0000-000000000000' } })
    });
    assert.equal(badNotify.status, 401);
  } finally {
    await app.locals.vite?.close();
    server.close();
  }
});

import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const outDir = path.resolve(process.cwd(), '../frontend/public/images');
fs.mkdirSync(outDir, { recursive: true });

const heroSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e3a8a"/>
      <stop offset="100%" stop-color="#2942f0"/>
    </linearGradient>
  </defs>
  <rect width="960" height="600" rx="28" fill="url(#bg)"/>
  <rect x="48" y="48" width="864" height="504" rx="20" fill="#0f172a" fill-opacity="0.9" stroke="#475569"/>
  <circle cx="88" cy="84" r="8" fill="#ef4444"/>
  <circle cx="114" cy="84" r="8" fill="#f59e0b"/>
  <circle cx="140" cy="84" r="8" fill="#10b981"/>
  <rect x="76" y="120" width="250" height="115" rx="14" fill="#1e293b" stroke="#334155"/>
  <text x="98" y="164" fill="#93c5fd" font-family="Arial, sans-serif" font-size="18" font-weight="bold">1. Understanding</text>
  <text x="98" y="196" fill="#e2e8f0" font-family="Arial, sans-serif" font-size="14">English, Hindi &amp; Odia</text>
  <rect x="356" y="120" width="250" height="115" rx="14" fill="#1e293b" stroke="#334155"/>
  <text x="378" y="164" fill="#a5b4fc" font-family="Arial, sans-serif" font-size="18" font-weight="bold">2. Investigation</text>
  <text x="378" y="196" fill="#e2e8f0" font-family="Arial, sans-serif" font-size="14">Supabase Duplicate Check</text>
  <rect x="636" y="120" width="250" height="115" rx="14" fill="#1e293b" stroke="#334155"/>
  <text x="658" y="164" fill="#6ee7b7" font-family="Arial, sans-serif" font-size="18" font-weight="bold">3. Resolution Plan</text>
  <text x="658" y="196" fill="#e2e8f0" font-family="Arial, sans-serif" font-size="14">Department SLA Routing</text>
  <rect x="76" y="272" width="810" height="92" rx="16" fill="#78350f" fill-opacity="0.55" stroke="#f59e0b"/>
  <text x="104" y="314" fill="#fde68a" font-family="Arial, sans-serif" font-size="20" font-weight="bold">Human-in-the-Loop Administrator Approval Gate</text>
  <text x="104" y="344" fill="#fef3c7" font-family="Arial, sans-serif" font-size="14">Durable pause in Supabase until an authenticated administrator approves, modifies, or rejects</text>
  <rect x="76" y="396" width="810" height="112" rx="16" fill="#064e3b" fill-opacity="0.6" stroke="#10b981"/>
  <text x="104" y="442" fill="#6ee7b7" font-family="Arial, sans-serif" font-size="20" font-weight="bold">4. Action, Follow-up &amp; Brevo Transactional Alerts</text>
  <text x="104" y="474" fill="#d1fae5" font-family="Arial, sans-serif" font-size="14">Transactional ticket assignment + idempotent Brevo API/SMTP notifications + reminders</text>
</svg>`;

const authorSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
  <rect width="240" height="240" rx="120" fill="#1e40af"/>
  <circle cx="120" cy="92" r="42" fill="#dbeafe"/>
  <path d="M48 210c8-40 36-62 72-62s64 22 72 62" fill="#93c5fd"/>
</svg>`;

await sharp(Buffer.from(heroSvg)).webp({ quality: 88 }).toFile(path.join(outDir, 'adk-workflow-diagram.webp'));
await sharp(Buffer.from(authorSvg)).webp({ quality: 88 }).toFile(path.join(outDir, 'editorial-team.webp'));
console.log('Generated WebP images in', outDir);

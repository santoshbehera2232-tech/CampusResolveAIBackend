import React from 'react';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { getRuntimeConfig } from '../../lib/config.js';

export function PressPage() {
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Press & Media Kit', item: `${baseUrl}/press` }
    ]
  };

  return (
    <PublicLayout breadcrumbs={[{ label: 'Media & Press Kit' }]}>
      <SeoHead
        title="Media & Press Kit — CampusResolve AI"
        description="Official press kit, product fact sheet, and editorial outreach template for journalists covering higher-education AI and civic-tech automation."
        canonicalPath="/press"
        jsonLd={jsonLd}
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        <header>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
            Media &amp; Press Kit
          </h1>
          <p className="mt-3 text-lg text-slate-600 dark:text-slate-300">
            Resources for education technology reporters, campus innovation editors, and enterprise AI publications (including outreach goals for tier-1 outlets such as Forbes Technology &amp; Education).
          </p>
        </header>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Product Fact Sheet</h2>
          <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 dark:text-slate-300">
            <li><strong>Product:</strong> CampusResolve AI — Intelligent Campus Problem Solver</li>
            <li><strong>Core Architecture:</strong> Python Google ADK graph-based Workflow with 4 specialist LlmAgents + Express SSR + Supabase PostgreSQL RLS + Brevo API/SMTP</li>
            <li><strong>Key Differentiator:</strong> Strict Human-in-the-Loop Administrator Approval Gate prevents autonomous misrouting while supporting English, Hindi, and Odia intake</li>
            <li><strong>Editorial Policy:</strong> We pursue earned editorial coverage only; no paid link placements or unverified publication claims.</li>
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Journalist &amp; Publication Outreach Template</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Story angle: How universities can deploy Agentic AI safely with deterministic workflows and mandatory human approval gates.
          </p>
          <pre className="p-4 rounded-xl bg-slate-100 dark:bg-slate-950 text-xs sm:text-sm overflow-x-auto text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
{`Subject: Story Pitch: Why Higher-Ed AI Needs Human Approval Gates (CampusResolve AI Case Study)

Hi [Journalist Name],

I've been following your coverage on [Recent Article / Higher-Ed Tech Beat] at [Publication, e.g., Forbes].

Most universities are hesitant to adopt autonomous AI for campus operations because a single hallucinated ticket routing can delay critical electrical, hostel, or safety repairs. We built CampusResolve AI to test a stricter architectural pattern: pairing Google ADK deterministic graph workflows with a mandatory human administrator approval gate before any work order is created.

Key highlights we can share for a technical briefing or demo:
- Multilingual intake across English, Hindi, and Odia without losing structured SLA metadata
- Real-time Supabase duplicate investigation that halts redundant tickets
- Auditable agent logs and idempotent Brevo notifications with zero self-approval

Happy to share live architecture notes, anonymized workflow benchmarks, or set up a walkthrough.

Best regards,
[Spokesperson Name]
CampusResolve AI Media Relations
press@campusresolve.local`}
          </pre>
        </section>
      </div>
    </PublicLayout>
  );
}

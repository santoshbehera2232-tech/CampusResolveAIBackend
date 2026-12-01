import React from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { getRuntimeConfig } from '../../lib/config.js';

const STEPS = [
  'Receive complaint event from Express backend.',
  'Validate and normalize request; reject invalid or unauthorized input.',
  'Agent 1 (Complaint Understanding): analyze English, Hindi, or Odia text into schema-validated JSON.',
  'Agent 2 (Investigation): search active Supabase complaints for duplicates and related issues.',
  'Duplicate Decision Gate: stop new ticket creation if exact duplicate exists and link to existing issue.',
  'Agent 3 (Resolution Planning): evaluate department SLAs and availability to propose assignment.',
  'Create PENDING approval request in Supabase and notify administrators.',
  'PAUSE workflow cleanly until an authenticated administrator approves, modifies, or rejects.',
  'On approval only: Agent 4 executes transactional ticket creation and department assignment.',
  'Persist complete execution trace in agent_logs and complaint_history.',
  'Invoke authenticated Brevo notification command for student and team alerts.',
  'Schedule periodic follow-up checks until the ticket is RESOLVED, WITHDRAWN, or closed.'
];

export function HowItWorksPage() {
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'How It Works', item: `${baseUrl}/how-it-works` }
    ]
  };

  return (
    <PublicLayout breadcrumbs={[{ label: 'How It Works' }]}>
      <SeoHead
        title="How It Works — 12-Step ADK Complaint Lifecycle"
        description="Step-by-step walkthrough of how CampusResolve AI processes complaints from student intake through Google ADK agents, human approval, and Brevo notifications."
        canonicalPath="/how-it-works"
        jsonLd={jsonLd}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
          How CampusResolve AI Works
        </h1>
        <p className="mt-4 text-lg text-slate-600 dark:text-slate-300">
          Every complaint follows a strict, deterministic 12-step lifecycle enforced by Google ADK graph edges and Supabase state transitions:
          <strong className="text-slate-900 dark:text-white"> OPEN → PENDING APPROVAL → ASSIGNED → IN PROGRESS → RESOLVED</strong>.
        </p>

        <ol className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-4">
          {STEPS.map((step, i) => (
            <li key={i} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex gap-4">
              <span className="w-8 h-8 rounded-full bg-brand-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
                {i + 1}
              </span>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{step}</p>
            </li>
          ))}
        </ol>

        <div className="mt-10 flex gap-4">
          <Link to="/technology" className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">
            Explore ADK Graph Architecture
          </Link>
          <Link to="/faq" className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">
            Read Frequently Asked Questions
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Database, FileSearch, Languages, Layers, ShieldAlert } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { getRuntimeConfig } from '../../lib/config.js';

const FEATURES = [
  {
    icon: Languages,
    title: 'Multilingual Complaint Understanding',
    detail: 'Accepts English, Hindi, and Odia complaints. Agent 1 extracts category, location, urgency, and missing fields without fabricating facts.'
  },
  {
    icon: FileSearch,
    title: 'Supabase-Backed Duplicate Investigation',
    detail: 'Agent 2 searches active campus tickets in PostgreSQL using category, location, and text similarity to stop redundant ticket creation.'
  },
  {
    icon: Layers,
    title: 'Capacity-Aware Resolution Planning',
    detail: 'Agent 3 inspects real department availability, SLA hours, and active ticket load, recommending alternative teams when a unit is unavailable.'
  },
  {
    icon: ShieldAlert,
    title: 'Durable Human Approval Gate',
    detail: 'Pauses the ADK workflow in Supabase without holding HTTP connections open. Only authenticated administrators can approve, modify, or reject.'
  },
  {
    icon: BellRing,
    title: 'Brevo API & SMTP Command Service',
    detail: 'Ten transactional notification events with localized templates, HTML escaping, idempotency keys, retry backoff, and webhook tracking.'
  },
  {
    icon: Database,
    title: 'Row Level Security & Private Evidence',
    detail: 'Students see only their own records; uploaded photos are converted to WebP and served via short-lived signed Storage URLs.'
  }
];

export function FeaturesPage() {
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Features', item: `${baseUrl}/features` }
    ]
  };

  return (
    <PublicLayout breadcrumbs={[{ label: 'Features' }]}>
      <SeoHead
        title="Platform Features — CampusResolve AI"
        description="Explore multilingual complaint intake, Google ADK duplicate detection, department SLA routing, human approval gates, and Brevo transactional alerts."
        canonicalPath="/features"
        jsonLd={jsonLd}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="max-w-3xl">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
            Features Built for Real Campus Operations
          </h1>
          <p className="mt-4 text-lg text-slate-600 dark:text-slate-300">
            Every workflow stage, database table, and notification command is designed for production accountability.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <section key={f.title} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <Icon className="w-6 h-6 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">{f.title}</h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{f.detail}</p>
              </section>
            );
          })}
        </div>

        <div className="mt-12 flex gap-4">
          <Link to="/technology" className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">
            Inspect Architecture
          </Link>
          <Link to="/register" className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">
            Create Student Account
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

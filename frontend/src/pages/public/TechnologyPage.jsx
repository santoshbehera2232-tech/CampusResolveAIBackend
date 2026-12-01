import React from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { getRuntimeConfig } from '../../lib/config.js';

export function TechnologyPage() {
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Agentic AI Technology', item: `${baseUrl}/technology` }
    ]
  };

  return (
    <PublicLayout breadcrumbs={[{ label: 'Agentic AI Technology' }]}>
      <SeoHead
        title="Agentic AI Technology — Google ADK, Supabase & Brevo"
        description="Deep dive into CampusResolve AI's Python Google ADK Workflow graph, Pydantic tool boundaries, Express SSR, Supabase PostgreSQL RLS, and Brevo transactional delivery."
        canonicalPath="/technology"
        jsonLd={jsonLd}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        <header>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
            Agentic AI Architecture &amp; Technical Stack
          </h1>
          <p className="mt-4 text-lg text-slate-600 dark:text-slate-300">
            Built with clean separation between deterministic orchestration, LLM reasoning, transactional storage, and server-side notification delivery.
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">1. Google ADK Graph Workflows</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              The Python ADK runtime defines explicit graph edges with conditional routing dictionaries, `RetryConfig` exponential backoff, per-node timeouts, and Pydantic `output_schema` enforcement across all four specialist agents.
            </p>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">2. Supabase PostgreSQL + RLS</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              All durable state—profiles, departments, complaints, approval requests, history, agent logs, notifications, and workflow recovery jobs—persists in Supabase PostgreSQL with Row Level Security and transactional RPC assignment.
            </p>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">3. Express + React SSR</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Public marketing, documentation, and resource pages render on the server via Express and Vite SSR with unique titles, canonical tags, JSON-LD structured data, dynamic XML sitemap, and HTTP 404 handling.
            </p>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">4. Brevo API &amp; SMTP Command Service</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              LLMs never connect directly to SMTP. Trusted backend commands validate caller roles, read verified recipients from Supabase, apply idempotency keys, send via Brevo API or TLS-verified SMTP, and reconcile webhooks.
            </p>
          </section>
        </div>

        <div className="flex gap-4">
          <Link to="/resources" className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">
            Read Engineering Articles
          </Link>
          <Link to="/contact" className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">
            Contact Engineering Team
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

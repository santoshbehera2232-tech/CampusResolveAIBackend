import React from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { EDITORIAL_AUTHOR } from '../../data/articles.js';
import { getRuntimeConfig } from '../../lib/config.js';

export function AboutPage() {
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
        { '@type': 'ListItem', position: 2, name: 'About CampusResolve AI', item: `${baseUrl}/about` }
      ]
    }
  ];

  return (
    <PublicLayout breadcrumbs={[{ label: 'About' }]}>
      <SeoHead
        title="About CampusResolve AI — Mission & Governance"
        description="Learn how CampusResolve AI combines Google ADK multi-agent orchestration, human-in-the-loop governance, and Supabase security for higher education institutions."
        canonicalPath="/about"
        jsonLd={jsonLd}
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        <header>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
            About CampusResolve AI
          </h1>
          <p className="mt-4 text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            CampusResolve AI was engineered to replace fragmented email inboxes and spreadsheet ticket trackers with an accountable, multilingual, AI-assisted resolution platform built specifically for universities and residential campuses.
          </p>
        </header>

        <section className="space-y-4">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Why Human-Governed Agentic AI Matters</h2>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            Students expect rapid acknowledgment and transparent progress when hostel water, classroom projectors, or campus Wi-Fi fail. Administrators, meanwhile, require verified department capacity checks, duplicate suppression, and strict audit trails before dispatching technicians.
          </p>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            By pairing Google Agent Development Kit (ADK) graph workflows with an explicit administrator approval gate, CampusResolve AI automates the repetitive triage work while keeping final operational decisions firmly in human hands.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row gap-5 items-start">
          <img
            src={EDITORIAL_AUTHOR.avatar}
            alt="CampusResolve Engineering and Editorial Desk emblem"
            width="96"
            height="96"
            loading="lazy"
            className="w-20 h-20 rounded-full shrink-0"
          />
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{EDITORIAL_AUTHOR.name}</h2>
            <p className="text-sm font-medium text-brand-600 dark:text-brand-400">{EDITORIAL_AUTHOR.role}</p>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{EDITORIAL_AUTHOR.responsibility}</p>
          </div>
        </section>

        <div className="flex flex-wrap gap-4 pt-2">
          <Link to="/how-it-works" className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
            See How It Works
          </Link>
          <Link to="/press" className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">
            View Press Kit
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

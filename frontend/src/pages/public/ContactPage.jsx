import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, MapPin, Shield } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { getRuntimeConfig } from '../../lib/config.js';

export function ContactPage() {
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Contact', item: `${baseUrl}/contact` }
    ]
  };

  return (
    <PublicLayout breadcrumbs={[{ label: 'Contact' }]}>
      <SeoHead
        title="Contact — CampusResolve AI"
        description="Reach the CampusResolve AI engineering, campus onboarding, and institutional support teams."
        canonicalPath="/contact"
        jsonLd={jsonLd}
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
          Contact CampusResolve AI
        </h1>
        <p className="text-lg text-slate-600 dark:text-slate-300">
          For campus onboarding, Google Search Console verification assistance, or institutional security reviews, reach out through our official channels.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <Mail className="w-6 h-6 text-brand-600" aria-hidden="true" />
            <h2 className="mt-3 font-bold text-slate-900 dark:text-white">Support Desk</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">support@campusresolve.local</p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <Shield className="w-6 h-6 text-brand-600" aria-hidden="true" />
            <h2 className="mt-3 font-bold text-slate-900 dark:text-white">Security &amp; Privacy</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">security@campusresolve.local</p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <MapPin className="w-6 h-6 text-brand-600" aria-hidden="true" />
            <h2 className="mt-3 font-bold text-slate-900 dark:text-white">Campus Operations</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Academic IT &amp; Estate Block</p>
          </div>
        </div>

        <div className="pt-4">
          <Link to="/login" className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">
            Sign In to Submit a Ticket
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

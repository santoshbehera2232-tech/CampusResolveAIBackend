import React from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';

export function NotFoundPage() {
  return (
    <PublicLayout breadcrumbs={[{ label: '404 Not Found' }]}>
      <SeoHead
        title="Page Not Found (404) — CampusResolve AI"
        description="The requested page could not be found on CampusResolve AI."
        canonicalPath="/404"
        noindex
      />
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <p className="text-sm font-bold uppercase tracking-widest text-brand-600 dark:text-brand-400">HTTP 404</p>
        <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
          Page Not Found
        </h1>
        <p className="mt-4 text-slate-600 dark:text-slate-300">
          The URL you requested does not exist or may have moved. Use the links below to navigate safely.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/" className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">
            Return Home
          </Link>
          <Link to="/features" className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">
            Explore Features
          </Link>
          <Link to="/faq" className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">
            View FAQ
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

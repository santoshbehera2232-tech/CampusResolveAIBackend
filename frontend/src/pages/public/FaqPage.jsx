import React from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { FAQS } from '../../data/faqs.js';
import { getRuntimeConfig } from '../../lib/config.js';

export function FaqPage() {
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
        { '@type': 'ListItem', position: 2, name: 'FAQ', item: `${baseUrl}/faq` }
      ]
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer
        }
      }))
    }
  ];

  return (
    <PublicLayout breadcrumbs={[{ label: 'FAQ' }]}>
      <SeoHead
        title="Frequently Asked Questions — CampusResolve AI"
        description="Answers to common questions about CampusResolve AI, Google ADK workflows, administrator approvals, Supabase RLS security, and Brevo notifications."
        canonicalPath="/faq"
        jsonLd={jsonLd}
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
          Frequently Asked Questions
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-300">
          Direct answers covering workflow execution, data protection, multilingual intake, and transactional alerts.
        </p>

        <div className="mt-8 space-y-4">
          {FAQS.map((item) => (
            <details
              key={item.question}
              open
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
            >
              <summary className="cursor-pointer font-semibold text-slate-900 dark:text-white text-base">
                {item.question}
              </summary>
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.answer}
              </p>
            </details>
          ))}
        </div>

        <div className="mt-10 flex gap-4">
          <Link to="/contact" className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">
            Still Have Questions? Contact Us
          </Link>
          <Link to="/how-it-works" className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">
            View Lifecycle Diagram
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

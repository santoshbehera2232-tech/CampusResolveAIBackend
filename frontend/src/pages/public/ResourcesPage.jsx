import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Calendar, Clock } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { ARTICLES, EDITORIAL_AUTHOR } from '../../data/articles.js';
import { getRuntimeConfig } from '../../lib/config.js';

export function ResourcesPage() {
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Resources', item: `${baseUrl}/resources` }
    ]
  };

  return (
    <PublicLayout breadcrumbs={[{ label: 'Resources' }]}>
      <SeoHead
        title="Resources & Engineering Guides — CampusResolve AI"
        description="In-depth engineering articles on deterministic Google ADK workflows, multilingual campus complaint systems, and human-in-the-loop governance."
        canonicalPath="/resources"
        jsonLd={jsonLd}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
          Resources &amp; Engineering Guides
        </h1>
        <p className="mt-3 text-lg text-slate-600 dark:text-slate-300">
          Original technical notes documenting how CampusResolve AI handles orchestration, security, and multilingual accessibility.
        </p>

        <div className="mt-10 grid grid-cols-1 gap-6">
          {ARTICLES.map((art) => (
            <article key={art.slug} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span className="px-2.5 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold">
                  {art.category}
                </span>
                <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" aria-hidden="true" /> {art.publishedAt}</span>
                <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" aria-hidden="true" /> {art.readingTime}</span>
              </div>
              <h2 className="mt-3 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                <Link to={`/resources/${art.slug}`} className="hover:text-brand-600 dark:hover:text-brand-400">
                  {art.title}
                </Link>
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{art.description}</p>
              <Link
                to={`/resources/${art.slug}`}
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 dark:text-brand-400 hover:underline"
              >
                Read full article <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
      </div>
    </PublicLayout>
  );
}

export function ArticlePage() {
  const { slug } = useParams();
  const article = ARTICLES.find((a) => a.slug === slug);
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';

  if (!article) {
    return (
      <PublicLayout breadcrumbs={[{ label: 'Resources', to: '/resources' }, { label: 'Not Found' }]}>
        <SeoHead title="Article Not Found" description="Requested resource article could not be found." canonicalPath={`/resources/${slug}`} noindex />
        <div className="max-w-3xl mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold">Article Not Found</h1>
          <Link to="/resources" className="mt-4 inline-block text-brand-600 font-semibold">Back to Resources</Link>
        </div>
      </PublicLayout>
    );
  }

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
        { '@type': 'ListItem', position: 2, name: 'Resources', item: `${baseUrl}/resources` },
        { '@type': 'ListItem', position: 3, name: article.title, item: `${baseUrl}/resources/${article.slug}` }
      ]
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: article.title,
      description: article.description,
      datePublished: article.publishedAt,
      author: {
        '@type': 'Person',
        name: EDITORIAL_AUTHOR.name,
        jobTitle: EDITORIAL_AUTHOR.role
      }
    }
  ];

  return (
    <PublicLayout breadcrumbs={[{ label: 'Resources', to: '/resources' }, { label: article.title }]}>
      <SeoHead
        title={article.title}
        description={article.description}
        canonicalPath={`/resources/${article.slug}`}
        ogType="article"
        jsonLd={jsonLd}
      />

      <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <Link to="/resources" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline mb-6">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> All Resources
        </Link>

        <header>
          <span className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
            {article.category} • {article.publishedAt} • {article.readingTime}
          </span>
          <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white leading-tight">
            {article.title}
          </h1>
          <p className="mt-4 text-lg text-slate-600 dark:text-slate-300">{article.description}</p>
        </header>

        <div className="mt-8 space-y-8">
          {article.sections.map((sec) => (
            <section key={sec.heading} className="space-y-3">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">{sec.heading}</h2>
              {sec.paragraphs.map((p, idx) => (
                <p key={idx} className="text-slate-700 dark:text-slate-300 leading-relaxed">{p}</p>
              ))}
            </section>
          ))}
        </div>

        {/* Author & Editorial Responsibility Bio */}
        <aside className="mt-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row gap-5 items-start">
          <img
            src={EDITORIAL_AUTHOR.avatar}
            alt="CampusResolve Engineering and Editorial Desk emblem"
            width="80"
            height="80"
            loading="lazy"
            className="w-16 h-16 rounded-full shrink-0"
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Author &amp; Editorial Responsibility</p>
            <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">{EDITORIAL_AUTHOR.name}</h3>
            <p className="text-xs text-brand-600 dark:text-brand-400 font-medium">{EDITORIAL_AUTHOR.role}</p>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{EDITORIAL_AUTHOR.experience} {EDITORIAL_AUTHOR.responsibility}</p>
          </div>
        </aside>
      </article>
    </PublicLayout>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  GitBranch,
  Globe2,
  Lock,
  MailCheck,
  ShieldCheck,
  Sparkles,
  Timer
} from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { getRuntimeConfig } from '../../lib/config.js';

const CATEGORIES = [
  'Electricity', 'Water', 'Wi-Fi', 'Computer', 'Projector',
  'Cleanliness', 'Hostel', 'Infrastructure', 'Other'
];

export function HomePage() {
  const baseUrl = getRuntimeConfig().appBaseUrl || 'http://localhost:3000';

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'CampusResolve AI',
      url: baseUrl,
      description: 'Agentic AI college complaint resolution platform powered by Google ADK, Supabase, and Brevo transactional notifications.'
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'CampusResolve AI — Intelligent Campus Problem Solver',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: baseUrl,
      featureList: [
        'Multilingual student complaint intake (English, Hindi, Odia)',
        'Google ADK graph-based multi-agent orchestration',
        'Human-in-the-loop administrator approval gate',
        'Supabase Row Level Security and private storage',
        'Brevo API and SMTP transactional email automation'
      ]
    }
  ];

  return (
    <PublicLayout>
      <SeoHead
        title="CampusResolve AI — Intelligent Campus Problem Solver"
        description="Production-grade Agentic AI campus complaint resolution platform powered by Google ADK graph workflows, human-in-the-loop administrator approvals, Supabase RLS, and Brevo email alerts."
        canonicalPath="/"
        jsonLd={jsonLd}
      />

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 lg:pt-20 lg:pb-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800 text-brand-700 dark:text-brand-300 text-xs font-semibold mb-5">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Powered by Google ADK Graph Workflows &amp; Human Governance
            </div>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
              Intelligent Campus Complaint Resolution, Built for Trust
            </h1>
            <p className="mt-5 text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              CampusResolve AI turns multilingual student reports into verified, trackable maintenance tickets. Four specialist Google ADK agents understand issues in English, Hindi, or Odia, detect duplicates, propose department routing, and pause for administrator approval before action.
            </p>
            <div className="mt-8 flex flex-wrap gap-3.5">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold shadow-sm transition-colors"
              >
                Student Registration
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to="/how-it-works"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-slate-800 dark:text-slate-100 transition-colors"
              >
                Explore 12-Step Workflow
              </Link>
            </div>
            <div className="mt-8 grid grid-cols-3 gap-4 pt-6 border-t border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white">3 Languages</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">English, Hindi, Odia</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white">4 ADK Agents</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Deterministic graph flow</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white">100% Gated</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Human admin approval</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-xl">
              <img
                src="/images/adk-workflow-diagram.webp"
                alt="CampusResolve AI architecture diagram showing Understanding, Investigation, Resolution Planning, Human Approval Gate, and Action with Brevo alerts"
                width="960"
                height="600"
                className="w-full h-auto rounded-xl object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="py-16 bg-white dark:bg-slate-900/40 border-y border-slate-200/80 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              End-to-End Agentic Automation Without Sacrificing Control
            </h2>
            <p className="mt-3 text-slate-600 dark:text-slate-300">
              Every stage combines deterministic state transitions in Supabase with schema-validated Google ADK agent reasoning.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: Globe2,
                title: 'Multilingual Complaint Intake',
                desc: 'Students submit campus issues in English, Hindi, or Odia with optional WebP-optimized photo evidence stored privately.'
              },
              {
                icon: GitBranch,
                title: 'Google ADK Graph Orchestration',
                desc: 'Deterministic Python Workflow nodes enforce exact ordering, conditional duplicate gates, retries, and durable checkpoints.'
              },
              {
                icon: ShieldCheck,
                title: 'Human Administrator Gate',
                desc: 'AI never self-approves. Proposals wait in Supabase until an authenticated administrator approves, modifies, or rejects.'
              },
              {
                icon: MailCheck,
                title: 'Brevo Transactional Notifications',
                desc: 'Command-triggered emails via Brevo API or SMTP with idempotency keys, localization, and verified webhook delivery logs.'
              },
              {
                icon: Lock,
                title: 'Supabase Row Level Security',
                desc: 'Students access only their own complaints and signed attachments; administrators oversee campus-wide SLAs and logs.'
              },
              {
                icon: Timer,
                title: 'Automated Follow-Up Reminders',
                desc: 'Action & Follow-up Agent checks unresolved tickets on schedule and halts reminders immediately upon resolution.'
              }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 p-6"
                >
                  <div className="w-10 h-10 rounded-xl bg-brand-600/10 text-brand-600 dark:text-brand-400 flex items-center justify-center">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">{item.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Supported Categories & Internal Navigation */}
      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Nine Campus Issue Categories With Dedicated SLA Routing
            </h2>
            <p className="mt-3 text-slate-600 dark:text-slate-300 leading-relaxed">
              Each category maps to live campus department availability in PostgreSQL, automatically recommending fallback teams when primary units are at capacity.
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              {CATEGORIES.map((cat) => (
                <span
                  key={cat}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-600" aria-hidden="true" />
                  {cat}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
            <div className="flex items-center gap-3 text-brand-600 dark:text-brand-400 font-semibold text-sm">
              <Bot className="w-5 h-5" aria-hidden="true" />
              Explore Deeper Documentation
            </div>
            <h3 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
              Ready to evaluate the architecture?
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Review our engineering guides, press kit, security guarantees, or sign in to submit and track live campus tickets.
            </p>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm font-medium">
              <Link to="/technology" className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-brand-500 flex items-center justify-between">
                Agentic AI Tech <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link to="/features" className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-brand-500 flex items-center justify-between">
                Platform Features <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link to="/resources" className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-brand-500 flex items-center justify-between">
                Technical Articles <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link to="/press" className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-brand-500 flex items-center justify-between">
                Press &amp; Media Kit <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

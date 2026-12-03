import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Workflow } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { fetchAdminWorkflowsDirect } from '../../lib/supabaseData.js';

export function AdminWorkflowsPage() {
  const [events, setEvents] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadWorkflows = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiWithFallback(
        () => apiRequest('/api/admin/workflows'),
        (sb) => fetchAdminWorkflowsDirect(sb)
      );
      setEvents(res?.events || []);
      setJobs(res?.jobs || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkflows();
  }, [loadWorkflows]);

  return (
    <DashboardLayout title="Event-Driven Workflow Automation">
      <SeoHead title="Workflow Automation — CampusResolve AI" description="Automated Email & SMS triggers." canonicalPath="/admin/workflows" noindex />

      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <p className="text-sm text-slate-500">
          Automatic triggers fire Email + SMS via Brevo/Twilio on status transitions (Pending → In Progress, and → Resolved) with idempotency safeguards.
        </p>
        <button
          type="button"
          onClick={loadWorkflows}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Configured Automation Rules */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-brand-600">
            <Workflow className="w-4 h-4" /> Workflow A — Active Processing Trigger
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">When status updates to IN PROGRESS</p>
          <p className="text-xs text-slate-500">
            Automatically retrieves student profile + department, sends personalized Email + SMS independently, records delivery status &amp; timeline entry.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-600">
            <Workflow className="w-4 h-4" /> Workflow B — Authorized Resolution Trigger
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">When authorized admin marks status RESOLVED</p>
          <p className="text-xs text-slate-500">
            Verifies admin role authorization, prevents duplicate dispatches on repeated updates, sends Resolution Email + SMS, and invites student feedback.
          </p>
        </div>
      </div>

      {/* Recent Workflow Events */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden mb-6">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">
          Status Transition Automation Events
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Event Type</th>
                <th className="px-4 py-3">Transition</th>
                <th className="px-4 py-3">Actor Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">Loading workflow events...</td></tr>
              ) : events.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">No workflow transition events recorded yet.</td></tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">{new Date(ev.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-brand-600">{ev.complaint?.ticket_number || '—'}</td>
                    <td className="px-4 py-3 font-semibold">{ev.event_type}</td>
                    <td className="px-4 py-3">{ev.previous_status || '—'} → <strong>{ev.new_status}</strong></td>
                    <td className="px-4 py-3 uppercase text-slate-500">{ev.actor_role}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Durable Queue Jobs */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">
          ADK &amp; Background Queue Jobs ({jobs.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Job Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Attempts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {jobs.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">No background workflow jobs queued yet.</td></tr>
              ) : (
                jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">{new Date(j.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-brand-600">{j.complaint?.ticket_number || '—'}</td>
                    <td className="px-4 py-3 font-semibold">{j.job_type}</td>
                    <td className="px-4 py-3">{j.status}</td>
                    <td className="px-4 py-3">{j.attempts}/{j.max_attempts}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}

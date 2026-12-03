import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock, Inbox, RefreshCw } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { getSupabaseClient } from '../../lib/supabase.js';
import { fetchAdminOverviewDirect } from '../../lib/supabaseData.js';

export function AdminOverviewPage() {
  const { addToast } = useToast();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const ov = await apiWithFallback(
        () => apiRequest('/api/admin/overview'),
        (sb) => fetchAdminOverviewDirect(sb)
      );
      setOverview(ov || null);
    } catch (err) {
      addToast(err.message || 'Failed to load admin overview.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 15000);
    const sb = getSupabaseClient();
    let channel = null;
    if (sb) {
      channel = sb
        .channel('admin-overview-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints' }, () => loadData())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'approval_requests' }, () => loadData())
        .subscribe();
    }
    return () => {
      clearInterval(timer);
      if (sb && channel) sb.removeChannel(channel);
    };
  }, [loadData]);

  const m = overview?.metrics || {};

  return (
    <DashboardLayout title="Campus Administrator Dashboard">
      <SeoHead title="Admin Dashboard — CampusResolve AI" description="CampusResolve AI Admin Console." canonicalPath="/admin/dashboard" noindex />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Real-time campus ticket metrics, SLA tracking, and Google ADK approval pipeline.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" onClick={loadData} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <Link to="/admin/complaints" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
            <Inbox className="w-4 h-4" /> Manage Complaints
          </Link>
          <Link to="/admin/approvals" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold">
            <ClipboardCheck className="w-4 h-4" /> Approval Queue ({m.pendingApprovals || 0})
          </Link>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-3">
        {[
          { label: 'Total', value: m.totalComplaints },
          { label: 'Pending', value: m.newPendingComplaints, highlight: true },
          { label: 'Approved', value: m.approvedCount },
          { label: 'Investigating', value: m.underInvestigation },
          { label: 'Assigned', value: m.assignedTickets },
          { label: 'In Progress', value: m.inProgressTickets },
          { label: 'Resolved', value: m.resolvedTickets },
          { label: 'Urgent', value: m.urgentCount, danger: true },
          { label: 'Avg Resolution', value: m.averageResolutionHours !== null && m.averageResolutionHours !== undefined ? `${m.averageResolutionHours}h` : '—', icon: Clock }
        ].map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl border p-4 ${
              card.highlight
                ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30'
                : card.danger
                  ? 'border-rose-200 bg-rose-50/60 dark:border-rose-900 dark:bg-rose-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
            }`}
          >
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
              {loading ? '—' : card.value ?? 0}
            </p>
          </div>
        ))}
      </div>

      {/* Urgent & Department Analytics */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-orange-500" />
              <h2 className="text-base font-bold">Critical &amp; Urgent Complaints</h2>
            </div>
            <Link to="/admin/complaints?urgency=HIGH" className="text-xs font-semibold text-brand-600 hover:underline">View all →</Link>
          </div>
          {(overview?.urgentComplaints || []).length === 0 ? (
            <p className="text-sm text-slate-500">No unresolved HIGH or CRITICAL complaints.</p>
          ) : (
            <ul className="space-y-3">
              {overview.urgentComplaints.map((u) => (
                <li key={u.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <Link to={`/admin/complaints?focus=${u.id}`} className="min-w-0 flex-1 hover:underline">
                    <p className="text-xs font-mono text-brand-600">{u.ticket_number}</p>
                    <p className="text-sm font-semibold truncate">{u.title}</p>
                  </Link>
                  <div className="flex items-center gap-2 shrink-0">
                    <UrgencyBadge urgency={u.urgency} />
                    <StatusBadge status={u.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold">Department-Wise Analytics</h2>
            <Link to="/admin/reports" className="text-xs font-semibold text-brand-600 hover:underline">Full Reports →</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2">Department</th>
                  <th className="py-2">Active</th>
                  <th className="py-2">Resolved</th>
                  <th className="py-2">Avg Time</th>
                  <th className="py-2">SLA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(overview?.departmentAnalytics || []).map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 font-medium">{d.name}</td>
                    <td className="py-2.5 font-semibold">{d.active}</td>
                    <td className="py-2.5 text-emerald-600 font-semibold">{d.resolved}</td>
                    <td className="py-2.5">{d.avgResolutionHours !== null ? `${d.avgResolutionHours}h` : '—'}</td>
                    <td className="py-2.5">{d.sla_hours}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Activities */}
      <div className="mt-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-base font-bold mb-4">Live Cross-Portal Activity Stream</h2>
        <ul className="space-y-2.5 text-sm">
          {(overview?.recentActivities || []).map((act) => (
            <li key={act.id} className="flex items-start gap-2.5 text-slate-600 dark:text-slate-300">
              <CheckCircle2 className="w-4 h-4 text-brand-600 mt-0.5 shrink-0" />
              <div>
                <span className="font-mono text-xs font-semibold">{act.complaint?.ticket_number || 'TICKET'}</span>{' '}
                <span className="font-medium text-slate-900 dark:text-white">{act.event_type}</span>
                {act.is_internal && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold">PRIVATE</span>
                )}{' '}
                — {act.note}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </DashboardLayout>
  );
}

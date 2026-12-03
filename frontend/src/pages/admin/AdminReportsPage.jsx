import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { fetchAdminReportsDirect } from '../../lib/supabaseData.js';

export function AdminReportsPage() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiWithFallback(
      () => apiRequest('/api/admin/reports'),
      (sb) => fetchAdminReportsDirect(sb)
    )
      .then((res) => setReport(res || null))
      .catch(() => setReport(null))
      .finally(() => setLoading(false));
  }, []);

  const exportCsv = () => {
    if (!report) return;
    const rows = [
      ['Department', 'Code', 'Total', 'Resolved', 'Overdue', 'AvgResolutionHours', 'SLAHours'],
      ...(report.byDepartment || []).map((d) => [d.name, d.code, d.total, d.resolved, d.overdue, d.avgResolutionHours ?? '', d.slaHours])
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campusresolve-report-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const s = report?.summary || {};

  return (
    <DashboardLayout title="Reports & Analytics">
      <SeoHead title="Reports & Analytics — CampusResolve AI" description="Campus analytics." canonicalPath="/admin/reports" noindex />

      <div className="flex justify-between items-center mb-6">
        <p className="text-sm text-slate-500">Live operational metrics derived from Supabase PostgreSQL records.</p>
        <button type="button" onClick={exportCsv} disabled={!report} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold">
          <Download className="w-4 h-4" /> Export Department CSV
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        {[
          { label: 'Total Tickets', value: s.total ?? 0 },
          { label: 'Resolved', value: s.resolved ?? 0 },
          { label: 'Overdue Escalations', value: s.overdue ?? 0 },
          { label: 'Avg Resolution Time', value: s.averageResolutionHours !== null && s.averageResolutionHours !== undefined ? `${s.averageResolutionHours}h` : '—' },
          { label: 'Student Confirmation Rate', value: s.confirmationRatePct !== null && s.confirmationRatePct !== undefined ? `${s.confirmationRatePct}%` : '—' }
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500">{kpi.label}</p>
            <p className="mt-1.5 text-2xl font-bold">{loading ? '—' : kpi.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-bold mb-4">By Category</h2>
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
              <tr><th className="py-2">Category</th><th className="py-2">Total</th><th className="py-2">Open</th><th className="py-2">Resolved</th><th className="py-2">Avg</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(report?.byCategory || []).map((c) => (
                <tr key={c.category}>
                  <td className="py-2.5 font-medium">{c.category}</td>
                  <td className="py-2.5">{c.total}</td>
                  <td className="py-2.5">{c.open}</td>
                  <td className="py-2.5 text-emerald-600 font-semibold">{c.resolved}</td>
                  <td className="py-2.5">{c.avgResolutionHours !== null ? `${c.avgResolutionHours}h` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-bold mb-4">Department SLA &amp; Overdue Performance</h2>
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
              <tr><th className="py-2">Department</th><th className="py-2">Total</th><th className="py-2">Resolved</th><th className="py-2">Overdue</th><th className="py-2">Avg / SLA</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(report?.byDepartment || []).map((d) => (
                <tr key={d.id}>
                  <td className="py-2.5 font-medium">{d.name}</td>
                  <td className="py-2.5">{d.total}</td>
                  <td className="py-2.5 text-emerald-600 font-semibold">{d.resolved}</td>
                  <td className="py-2.5 text-rose-600 font-semibold">{d.overdue}</td>
                  <td className="py-2.5">{d.avgResolutionHours !== null ? `${d.avgResolutionHours}h` : '—'} / {d.slaHours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}

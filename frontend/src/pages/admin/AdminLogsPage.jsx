import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { fetchAdminLogsDirect } from '../../lib/supabaseData.js';

export function AdminLogsPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiWithFallback(
        () => apiRequest('/api/admin/agent-logs'),
        (sb) => fetchAdminLogsDirect(sb)
      );
      setLogs(res?.logs || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <DashboardLayout title="Google ADK Agent Execution Timeline">
      <SeoHead title="Agent Execution Logs — CampusResolve AI" description="Inspect Google ADK node logs." canonicalPath="/admin/logs" noindex />

      <div className="flex justify-between items-center mb-6">
        <p className="text-sm text-slate-500">Node-level execution trace from Google ADK graph workflows (secrets redacted).</p>
        <button type="button" onClick={loadLogs} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Node / Agent</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Output Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500">Loading ADK execution logs...</td></tr>
              ) : logs.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500">No agent execution logs yet.</td></tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{new Date(l.started_at).toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-brand-600">{l.complaint?.ticket_number || '—'}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{l.node_name}</p>
                      <p className="text-slate-500">{l.agent_name}</p>
                    </td>
                    <td className="px-4 py-3 font-semibold">{l.status}</td>
                    <td className="px-4 py-3">{l.duration_ms !== null ? `${l.duration_ms}ms` : '—'}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 max-w-xs truncate">
                      {l.error_summary ? `ERR: ${l.error_summary}` : JSON.stringify(l.output_ref)}
                    </td>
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

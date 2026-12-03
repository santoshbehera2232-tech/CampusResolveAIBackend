import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Lightbulb, RefreshCw, Sparkles } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { fetchAdminCommandCenterDirect } from '../../lib/supabaseData.js';

export function AdminAICommandPage() {
  const { addToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshingAI, setRefreshingAI] = useState(false);

  const loadCenter = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshingAI(true);
    else setLoading(true);
    try {
      const res = await apiWithFallback(
        () => apiRequest(`/api/ai/admin/command-center${forceRefresh ? '?refresh=true' : ''}`),
        (sb) => fetchAdminCommandCenterDirect(sb)
      );
      setData(res);
      if (forceRefresh) addToast('Gemini AI insights refreshed from live complaints.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to load AI Command Center.', 'error');
    } finally {
      setLoading(false);
      setRefreshingAI(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadCenter(false);
  }, [loadCenter]);

  const p = data?.priorityBreakdown || {};

  return (
    <DashboardLayout title="Campus AI Command Center">
      <SeoHead title="Campus AI Command Center — CampusResolve AI" description="Gemini operations intelligence." canonicalPath="/admin/ai-command" noindex />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <p className="text-sm text-slate-500">
          Gemini strategic insights, campus problem hotspots, repeated-issue clustering, and pending complaint recommendations.
        </p>
        <div className="flex gap-2">
          <Link
            to="/admin/ai-recommendations"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <Lightbulb className="w-4 h-4 text-amber-500" /> AI Recommendations ({(data?.recommendations || []).length})
          </Link>
          <button
            type="button"
            disabled={refreshingAI}
            onClick={() => loadCenter(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold"
          >
            {refreshingAI ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {refreshingAI ? 'Running Gemini Analysis...' : 'Run Gemini Hotspot & Cluster Analysis'}
          </button>
        </div>
      </div>

      {/* Executive Summary Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-600 to-brand-700 text-white p-6 mb-6 shadow-sm">
        <p className="text-xs uppercase tracking-wider font-semibold text-indigo-100">Executive AI Summary</p>
        <p className="mt-2 text-base font-medium leading-relaxed">
          {loading ? 'Analyzing live campus records...' : data?.executiveSummary}
        </p>
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-white/15 px-3 py-2">Critical Unresolved: <strong>{p.CRITICAL ?? 0}</strong></div>
          <div className="rounded-xl bg-white/15 px-3 py-2">High Priority: <strong>{p.HIGH ?? 0}</strong></div>
          <div className="rounded-xl bg-white/15 px-3 py-2">Medium Priority: <strong>{p.MEDIUM ?? 0}</strong></div>
          <div className="rounded-xl bg-white/15 px-3 py-2">Repeated Clusters: <strong>{data?.repeatedClusters?.length ?? 0}</strong></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Hotspots */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center gap-2 mb-4">
            <Flame className="w-4 h-4 text-orange-500" />
            <h2 className="text-base font-bold">Campus Problem Hotspots</h2>
          </div>
          {(data?.hotspots || []).length === 0 ? (
            <p className="text-sm text-slate-500">No campus hotspot clusters detected yet.</p>
          ) : (
            <div className="space-y-3">
              {data.hotspots.map((h, i) => (
                <div key={i} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">{h.location}</p>
                    <p className="text-xs text-slate-500">{h.category} • Tickets: {h.ticketNumbers.join(', ')}</p>
                  </div>
                  <div className="text-right shrink-0 text-xs">
                    <span className="font-bold text-orange-600">{h.active} active</span>
                    <p className="text-slate-400">{h.total} total</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI Suggested Solutions */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold">AI Recommendations &amp; Suggested Solutions</h2>
            <Link to="/admin/ai-recommendations" className="text-xs font-semibold text-brand-600 hover:underline">
              Review Queue →
            </Link>
          </div>
          {(data?.suggestedSolutions || []).length > 0 ? (
            <div className="space-y-3">
              {data.suggestedSolutions.map((s, idx) => (
                <div key={idx} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-brand-600">{s.ticket_number}</span>
                    <span className="text-slate-500">{s.recommended_department}</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200">{s.suggested_action}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {(data?.recommendations || []).slice(0, 5).map((r) => (
                <div key={r.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{r.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{r.summary}</p>
                </div>
              ))}
              {(data?.recommendations || []).length === 0 && (
                <p className="text-xs text-slate-500">Click "Run Gemini Hotspot &amp; Cluster Analysis" to generate live AI recommendations.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

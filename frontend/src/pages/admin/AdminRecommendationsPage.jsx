import React, { useCallback, useEffect, useState } from 'react';
import { Check, Lightbulb, RefreshCw, X } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { decideAdminRecommendationDirect, fetchAdminCommandCenterDirect } from '../../lib/supabaseData.js';

export function AdminRecommendationsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [recs, setRecs] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadRecs = useCallback(async (refresh = false) => {
    setLoading(true);
    try {
      const res = await apiWithFallback(
        () => apiRequest(`/api/ai/admin/command-center${refresh ? '?refresh=true' : ''}`),
        (sb) => fetchAdminCommandCenterDirect(sb)
      );
      setRecs(res?.recommendations || []);
    } catch (err) {
      addToast(err.message || 'Failed to load AI recommendations.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadRecs(false);
  }, [loadRecs]);

  const handleDecision = async (rec, decision) => {
    if (rec.synthetic) {
      setRecs((prev) => prev.map((r) => (r.id === rec.id ? { ...r, status: decision } : r)));
      addToast(`Cluster advisory marked ${decision.toLowerCase()}.`, 'success');
      return;
    }
    try {
      await apiWithFallback(
        () =>
          apiRequest(`/api/ai/admin/recommendations/${rec.id}/decision`, {
            method: 'POST',
            body: { decision, apply_routing: decision === 'APPROVED' }
          }),
        (sb) => decideAdminRecommendationDirect(sb, user?.id, rec.id, { decision, apply_routing: decision === 'APPROVED' })
      );
      addToast(`Recommendation ${decision.toLowerCase()} by administrator.`, 'success');
      loadRecs(false);
    } catch (err) {
      addToast(err.message || 'Unable to save decision.', 'error');
    }
  };

  return (
    <DashboardLayout title="AI Recommendations & Cluster Advisories">
      <SeoHead title="AI Recommendations — CampusResolve AI" description="Review AI cluster and routing recommendations." canonicalPath="/admin/ai-recommendations" noindex />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <p className="text-sm text-slate-500">
          Every AI recommendation requires explicit administrator review before official campus actions take effect.
        </p>
        <button
          type="button"
          onClick={() => loadRecs(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh with Gemini
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">Loading AI recommendations...</div>
      ) : recs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500">
          No pending AI recommendations right now.
        </div>
      ) : (
        <div className="space-y-4">
          {recs.map((rec) => (
            <div key={rec.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Lightbulb className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300">
                        {rec.recommendation_type}
                      </span>
                      {rec.hotspot_location && (
                        <span className="text-xs text-slate-500">{rec.hotspot_location}</span>
                      )}
                      <span className="text-xs font-semibold text-slate-500">{rec.status}</span>
                    </div>
                    <h3 className="mt-1 font-bold text-base text-slate-900 dark:text-white">{rec.title}</h3>
                  </div>
                </div>
                {rec.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDecision(rec, 'APPROVED')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve Action
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(rec, 'DISMISSED')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      <X className="w-3.5 h-3.5" /> Dismiss
                    </button>
                  </div>
                )}
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">{rec.summary}</p>
            </div>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
}

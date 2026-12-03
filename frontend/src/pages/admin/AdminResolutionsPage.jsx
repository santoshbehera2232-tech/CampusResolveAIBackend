import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { fetchAdminComplaintsDirect, updateAdminComplaintDirect } from '../../lib/supabaseData.js';

export function AdminResolutionsPage() {
  const { addToast, confirmAction } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const { res1, res2 } = await apiWithFallback(
        async () => {
          const [r1, r2] = await Promise.all([
            apiRequest('/api/admin/complaints?status=RESOLVED'),
            apiRequest('/api/admin/complaints?status=REOPENED')
          ]);
          return { res1: r1, res2: r2 };
        },
        async (sb) => {
          const [r1, r2] = await Promise.all([
            fetchAdminComplaintsDirect(sb, { status: 'RESOLVED' }),
            fetchAdminComplaintsDirect(sb, { status: 'REOPENED' })
          ]);
          return { res1: r1, res2: r2 };
        }
      );
      setItems([...(res2?.complaints || []), ...(res1?.complaints || [])]);
    } catch (err) {
      addToast(err.message || 'Failed to load resolutions.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReopen = async (c) => {
    const ok = await confirmAction({
      title: `Reopen ${c.ticket_number}?`,
      message: 'Reopening returns this ticket to active investigation and notifies the student.',
      confirmLabel: 'Reopen Ticket'
    });
    if (!ok) return;
    try {
      await apiWithFallback(
        () =>
          apiRequest(`/api/admin/complaints/${c.id}/status`, {
            method: 'PATCH',
            body: { status: 'REOPENED', reason: 'Reopened by administrator during resolution review.' }
          }),
        (sb) => updateAdminComplaintDirect(sb, c.id, { status: 'REOPENED' })
      );
      addToast(`${c.ticket_number} reopened.`, 'success');
      loadData();
    } catch (err) {
      addToast(err.message || 'Failed to reopen.', 'error');
    }
  };

  return (
    <DashboardLayout title="Resolution Management">
      <SeoHead title="Resolution Management — CampusResolve AI" description="Review resolution reports." canonicalPath="/admin/resolutions" noindex />

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => <div key={n} className="h-28 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse-soft" />)}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500">
          No resolved or reopened complaints yet.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((c) => (
            <div key={c.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-brand-600">{c.ticket_number}</span>
                  <StatusBadge status={c.status} />
                  {c.student_confirmed_resolved === true && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Student Confirmed Fixed
                    </span>
                  )}
                  {c.student_confirmed_resolved === false && (
                    <span className="text-xs font-semibold text-orange-600">Student Requested Reopen</span>
                  )}
                </div>
                <h2 className="font-bold text-base">{c.title}</h2>
                <p className="text-xs text-slate-500">
                  {c.department?.name || 'Unassigned'} • {c.resolution_notes || c.resolution_report?.actions_taken || 'No summary notes'}
                </p>
                {c.student_feedback && (
                  <p className="text-xs text-slate-600 dark:text-slate-300"><strong>Student Feedback:</strong> {c.student_feedback}</p>
                )}
              </div>
              <div className="flex gap-2 shrink-0">
                <Link to={`/admin/complaints?focus=${c.id}`} className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
                  Inspect Report
                </Link>
                {c.status === 'RESOLVED' && (
                  <button type="button" onClick={() => handleReopen(c)} className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-orange-300 text-orange-600 text-xs font-semibold">
                    <RotateCcw className="w-3.5 h-3.5" /> Reopen
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Bot, Building2, CheckCircle2, Clock, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { BeforeAfterComparison } from '../../components/BeforeAfterComparison.jsx';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, adkRequest, apiWithAdkOrFallback, apiWithFallback } from '../../lib/api.js';
import { getSupabaseClient } from '../../lib/supabase.js';
import { fetchStudentComplaintDetailDirect, withdrawComplaintDirect } from '../../lib/supabaseData.js';

const LIFECYCLE_STAGES = ['OPEN', 'PENDING APPROVAL', 'ASSIGNED', 'IN PROGRESS', 'RESOLVED'];

export function ComplaintDetailPage() {
  const { id } = useParams();
  const { addToast, confirmAction } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [confirming, setConfirming] = useState(false);

  const loadDetail = useCallback(async () => {
    try {
      const res = await apiWithFallback(
        () => apiRequest(`/api/complaints/${id}`),
        (sb) => fetchStudentComplaintDetailDirect(sb, id)
      );
      setData(res);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load complaint.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
    const timer = setInterval(loadDetail, 12000);
    const sb = getSupabaseClient();
    let channel = null;
    if (sb && id) {
      channel = sb
        .channel(`complaint-detail-${id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints', filter: `id=eq.${id}` }, () => loadDetail())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'complaint_history', filter: `complaint_id=eq.${id}` }, () => loadDetail())
        .subscribe();
    }
    return () => {
      clearInterval(timer);
      if (sb && channel) sb.removeChannel(channel);
    };
  }, [loadDetail, id]);

  const handleWithdraw = async () => {
    const ok = await confirmAction({
      title: 'Withdraw Complaint?',
      message: 'This will close the ticket and stop any pending AI approvals or follow-up reminders.',
      confirmLabel: 'Withdraw Complaint',
      danger: true
    });
    if (!ok) return;
    try {
      await apiWithFallback(
        () => apiRequest(`/api/complaints/${id}/withdraw`, { method: 'POST' }),
        (sb) => withdrawComplaintDirect(sb, id)
      );
      addToast('Complaint withdrawn.', 'success');
      loadDetail();
    } catch (err) {
      addToast(err.message || 'Withdraw failed.', 'error');
    }
  };

  const handleResolutionDecision = async (confirmed) => {
    if (!confirmed && !feedback.trim()) {
      addToast('Please briefly explain what is still unresolved before reopening.', 'error');
      return;
    }
    setConfirming(true);
    try {
      await apiWithAdkOrFallback(
        () =>
          apiRequest(`/api/complaints/${id}/confirm-resolution`, {
            method: 'POST',
            body: { confirmed, feedback: feedback.trim() }
          }),
        () =>
          adkRequest(`/ai/complaints/${id}/confirm-resolution`, {
            method: 'POST',
            body: { confirmed, feedback: feedback.trim() }
          })
      );
      addToast(
        confirmed ? 'Thank you! Resolution confirmed.' : 'Complaint reopened and administrators notified.',
        confirmed ? 'success' : 'info'
      );
      setFeedback('');
      loadDetail();
    } catch (err) {
      addToast(err.message || 'Action failed.', 'error');
    } finally {
      setConfirming(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Complaint Tracking">
        <div className="space-y-4">
          <div className="h-32 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse-soft" />
          <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse-soft" />
        </div>
      </DashboardLayout>
    );
  }

  if (error || !data?.complaint) {
    return (
      <DashboardLayout title="Complaint Tracking">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-6 text-rose-700 dark:text-rose-200">
          {error || 'Complaint not found.'}
        </div>
      </DashboardLayout>
    );
  }

  const { complaint: c, history, signedImageUrl, signedAfterImageUrl } = data;
  const activeIdx = LIFECYCLE_STAGES.indexOf(c.status);

  return (
    <DashboardLayout title={`Ticket ${c.ticket_number}`}>
      <SeoHead title={`Ticket ${c.ticket_number} — CampusResolve AI`} description="Live complaint timeline." canonicalPath={`/student/complaints/${id}`} noindex />

      <div className="mb-4 flex items-center justify-between">
        <Link to="/student" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>
        <button type="button" onClick={loadDetail} className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Live Status
        </button>
      </div>

      {/* Header Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300">
                {c.ticket_number}
              </span>
              <StatusBadge status={c.status} />
              <UrgencyBadge urgency={c.urgency} />
              <span className="text-xs text-slate-500">ADK State: {c.workflow_status}</span>
            </div>
            <h2 className="mt-3 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">{c.title}</h2>
            <p className="mt-1 text-sm text-slate-500">{c.category} • {c.location} • Language: {c.language.toUpperCase()}</p>
          </div>

          {['OPEN', 'PENDING APPROVAL'].includes(c.status) && (
            <button
              type="button"
              onClick={handleWithdraw}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-300 text-rose-600 hover:bg-rose-50 text-xs font-semibold"
            >
              <XCircle className="w-4 h-4" /> Withdraw
            </button>
          )}
        </div>

        {/* Lifecycle Progress Bar */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="grid grid-cols-5 gap-2">
            {LIFECYCLE_STAGES.map((stage, idx) => {
              const reached = activeIdx >= idx;
              return (
                <div key={stage} className="text-center">
                  <div className={`h-2 rounded-full ${reached ? 'bg-brand-600' : 'bg-slate-200 dark:bg-slate-800'}`} />
                  <p className={`mt-1.5 text-[11px] font-semibold ${reached ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400'}`}>
                    {stage}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Student Description</h3>
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">{c.description}</p>

            {(c.resolution_notes || c.resolution_report) && (
              <div className="mt-4 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2">
                <p className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300">Final Resolution Report</p>
                {c.resolution_notes && <p className="text-sm text-emerald-900 dark:text-emerald-100">{c.resolution_notes}</p>}
                {c.resolution_report?.root_cause && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-200">
                    <strong>Root Cause:</strong> {c.resolution_report.root_cause}
                  </p>
                )}
                {c.resolution_report?.actions_taken && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-200">
                    <strong>Actions Taken:</strong> {c.resolution_report.actions_taken}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-4">
            {c.ai_summary && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs font-semibold text-brand-600 dark:text-brand-400">
                  <Bot className="w-4 h-4" /> Google ADK Summary
                </div>
                <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">{c.ai_summary}</p>
              </div>
            )}

            {c.department && (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
                <Building2 className="w-5 h-5 text-brand-600 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Assigned Department</p>
                  <p className="text-sm font-semibold">{c.department.name} ({c.department.code})</p>
                  {c.assigned_staff_name && (
                    <p className="text-xs text-slate-500">Staff: {c.assigned_staff_name}</p>
                  )}
                </div>
              </div>
            )}

            {signedImageUrl && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Private Attachment</p>
                <img src={signedImageUrl} alt="Complaint attachment" className="max-h-56 rounded-xl border border-slate-200 dark:border-slate-700" />
              </div>
            )}
          </div>
        </div>

        {(signedImageUrl || signedAfterImageUrl || c.before_after_verification || c.ai_image_analysis?.suggested_outcome_note || c.status === 'RESOLVED') && (
          <BeforeAfterComparison
            beforeUrl={signedImageUrl}
            afterUrl={signedAfterImageUrl}
            resolutionDate={c.resolved_at || c.after_image_uploaded_at}
            resolutionDescription={c.resolution_notes || c.resolution_report?.actions_taken}
            departmentName={c.department?.name}
            verification={c.before_after_verification}
            suggestedOutcomeNote={c.ai_image_analysis?.suggested_outcome_note}
          />
        )}

        {/* Step 12: Student Confirmation / Reopen Card */}
        {c.status === 'RESOLVED' && (
          <div className="p-5 rounded-2xl border border-brand-200 dark:border-brand-800 bg-brand-50/50 dark:bg-brand-950/30 space-y-3">
            {c.student_confirmed_resolved === true ? (
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-5 h-5" />
                You confirmed this issue is resolved ({c.student_confirmed_at ? new Date(c.student_confirmed_at).toLocaleString() : 'Confirmed'}).
              </div>
            ) : (
              <>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Confirm Resolution</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Has the campus team fully resolved this issue? Confirm closure or reopen the ticket if the problem persists.
                </p>
                <textarea
                  rows={2}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Optional feedback (required if reopening)..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => handleResolutionDecision(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Yes, Issue Is Fixed
                  </button>
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => handleResolutionDecision(false)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-orange-400 text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/40 text-xs font-semibold"
                  >
                    <RotateCcw className="w-4 h-4" /> No, Reopen Ticket
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Live Timeline */}
      <div className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4">Audit &amp; Resolution Timeline</h3>
        {history.length === 0 ? (
          <p className="text-sm text-slate-500">No history events recorded yet.</p>
        ) : (
          <ol className="space-y-4 border-l-2 border-slate-200 dark:border-slate-800 ml-2 pl-5">
            {history.map((item) => (
              <li key={item.id} className="relative">
                <span className="w-3 h-3 rounded-full bg-brand-600 absolute -left-[27px] top-1.5 ring-4 ring-white dark:ring-slate-900" />
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{item.event_type}</span>
                  <span>•</span>
                  <span>{item.actor_role}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {new Date(item.created_at).toLocaleString()}</span>
                </div>
                {item.note && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{item.note}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </DashboardLayout>
  );
}

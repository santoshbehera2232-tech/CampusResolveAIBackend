import React, { useCallback, useEffect, useState } from 'react';
import { Check, Edit3, X } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import {
  decideAdminApprovalDirect,
  fetchAdminApprovalsDirect,
  fetchDepartmentsDirect
} from '../../lib/supabaseData.js';

export function AdminApprovalsPage() {
  const { user } = useAuth();
  const { addToast, confirmAction } = useToast();
  const [approvals, setApprovals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [filter, setFilter] = useState('PENDING');
  const [loading, setLoading] = useState(true);
  const [modifyTarget, setModifyTarget] = useState(null);
  const [modifyForm, setModifyForm] = useState({ departmentId: '', priority: 'MEDIUM', reason: '' });

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    try {
      const { arRes, deptRes } = await apiWithFallback(
        async () => {
          const [a, d] = await Promise.all([
            apiRequest(`/api/admin/approvals?status=${filter}`),
            apiRequest('/api/admin/departments')
          ]);
          return { arRes: a, deptRes: d };
        },
        async (sb) => {
          const [a, d] = await Promise.all([
            fetchAdminApprovalsDirect(sb, filter),
            fetchDepartmentsDirect(sb)
          ]);
          return { arRes: a, deptRes: d };
        }
      );
      setApprovals(arRes?.approvals || []);
      setDepartments(deptRes?.departments || []);
    } catch (err) {
      addToast(err.message || 'Failed to load approvals.', 'error');
    } finally {
      setLoading(false);
    }
  }, [filter, addToast]);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  const submitDecision = async (approvalId, decision, extra = {}) => {
    try {
      await apiWithFallback(
        () =>
          apiRequest(`/api/admin/approvals/${approvalId}/decide`, {
            method: 'POST',
            body: { decision, ...extra }
          }),
        (sb) => decideAdminApprovalDirect(sb, user?.id, approvalId, { decision, ...extra })
      );
      addToast(`Proposal ${decision.toLowerCase()} updated.`, 'success');
      loadApprovals();
    } catch (err) {
      addToast(err.message || 'Decision failed.', 'error');
    }
  };

  const handleReject = async (ar) => {
    const ok = await confirmAction({
      title: `Reject Proposal for ${ar.complaint?.ticket_number}?`,
      message: 'Rejecting stops all assignment actions and notifies the student.',
      confirmLabel: 'Reject Assignment',
      danger: true
    });
    if (!ok) return;
    await submitDecision(ar.id, 'REJECTED', { reason: 'Rejected during administrator review.' });
  };

  const openModify = (ar) => {
    setModifyTarget(ar);
    setModifyForm({
      departmentId: ar.proposed_department_id || '',
      priority: ar.proposed_priority || 'MEDIUM',
      reason: ''
    });
  };

  const handleModifySubmit = async (e) => {
    e.preventDefault();
    await submitDecision(modifyTarget.id, 'MODIFIED', {
      approved_department_id: modifyForm.departmentId,
      approved_priority: modifyForm.priority,
      reason: modifyForm.reason || 'Modified by administrator.'
    });
    setModifyTarget(null);
  };

  return (
    <DashboardLayout title="Human Approval Gate Queue">
      <SeoHead title="Approval Queue — CampusResolve AI" description="Review AI proposals." canonicalPath="/admin/approvals" noindex />

      <div className="flex items-center justify-between mb-6">
        <p className="text-sm text-slate-500">
          ADK workflows pause here until an administrator approves, modifies, or rejects the proposed assignment.
        </p>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="PENDING">PENDING</option>
          <option value="APPROVED">APPROVED</option>
          <option value="MODIFIED">MODIFIED</option>
          <option value="REJECTED">REJECTED</option>
          <option value="ALL">ALL</option>
        </select>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => <div key={n} className="h-40 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse-soft" />)}
        </div>
      ) : approvals.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500">
          No approval requests in status {filter}.
        </div>
      ) : (
        <div className="space-y-5">
          {approvals.map((ar) => (
            <div key={ar.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-bold text-brand-600">{ar.complaint?.ticket_number}</span>
                    <StatusBadge status={ar.status} />
                    <UrgencyBadge urgency={ar.proposed_priority} />
                    {ar.ai_confidence !== null && (
                      <span className="text-xs text-slate-500">Confidence: {(Number(ar.ai_confidence) * 100).toFixed(0)}%</span>
                    )}
                  </div>
                  <h2 className="mt-2 text-lg font-bold">{ar.complaint?.title}</h2>
                  <p className="text-xs text-slate-500">{ar.complaint?.category} • {ar.complaint?.location}</p>
                </div>

                {ar.status === 'PENDING' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => submitDecision(ar.id, 'APPROVED')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <Check className="w-4 h-4" /> Approve &amp; Assign
                    </button>
                    <button
                      type="button"
                      onClick={() => openModify(ar)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
                    >
                      <Edit3 className="w-4 h-4" /> Modify
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(ar)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-300 text-rose-600 hover:bg-rose-50 text-xs font-semibold"
                    >
                      <X className="w-4 h-4" /> Reject
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">AI Summary</p>
                  <p className="mt-1 text-slate-700 dark:text-slate-200">{ar.complaint?.ai_summary || ar.complaint?.description}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">Investigation Rationale</p>
                  <p className="mt-1 text-slate-700 dark:text-slate-200">
                    {ar.investigation_summary?.similarity_rationale || 'No duplicate conflicts.'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">Proposed Department &amp; Steps</p>
                  <p className="mt-1 font-semibold text-brand-600 dark:text-brand-400">
                    {ar.proposed_department?.name || 'Central Helpdesk'}
                  </p>
                  <ul className="mt-1 list-disc pl-4 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                    {(ar.proposed_steps || []).map((s, idx) => <li key={idx}>{s}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modifyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form onSubmit={handleModifySubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold">Modify Proposal ({modifyTarget.complaint?.ticket_number})</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Approved Department</label>
              <select
                value={modifyForm.departmentId}
                onChange={(e) => setModifyForm({ ...modifyForm, departmentId: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.is_available ? 'Available' : 'Unavailable'})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={modifyForm.priority}
                onChange={(e) => setModifyForm({ ...modifyForm, priority: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Modification Reason</label>
              <input
                type="text"
                value={modifyForm.reason}
                onChange={(e) => setModifyForm({ ...modifyForm, reason: e.target.value })}
                placeholder="Re-routed to available team..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModifyTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold">Approve Modified</button>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}

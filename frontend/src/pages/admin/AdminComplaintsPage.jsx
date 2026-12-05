import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bot, CheckCircle2, ImagePlus, Lock, MessageSquarePlus, RefreshCw, Search, ShieldAlert, Sparkles, UserCheck, X } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { BeforeAfterComparison } from '../../components/BeforeAfterComparison.jsx';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, adkRequest, apiWithAdkOrFallback, apiWithFallback, fileToBase64 } from '../../lib/api.js';
import { getSupabaseClient } from '../../lib/supabase.js';
import {
  addAdminComplaintNoteDirect,
  fetchAdminComplaintDetailDirect,
  fetchAdminComplaintsDirect,
  fetchDepartmentsDirect,
  updateAdminComplaintDirect
} from '../../lib/supabaseData.js';

const STATUS_OPTIONS = [
  'OPEN', 'PENDING APPROVAL', 'UNDER INVESTIGATION', 'ASSIGNED',
  'IN PROGRESS', 'INFO_REQUESTED', 'RESOLVED', 'REOPENED', 'DUPLICATE', 'REJECTED'
];
const CATEGORIES = ['Electricity', 'Water', 'Wi-Fi', 'Computer', 'Projector', 'Cleanliness', 'Hostel', 'Infrastructure', 'Other'];

export function AdminComplaintsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get('focus');

  const [complaints, setComplaints] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    search: '',
    status: searchParams.get('status') || 'ALL',
    category: 'ALL',
    urgency: searchParams.get('urgency') || 'ALL'
  });

  const [detail, setDetail] = useState(null);
  const [statusForm, setStatusForm] = useState({
    status: 'IN PROGRESS',
    urgency: 'MEDIUM',
    assigned_department_id: '',
    assigned_staff_name: '',
    assigned_staff_email: '',
    duplicate_of_id: '',
    reason: '',
    resolution_notes: '',
    root_cause: '',
    actions_taken: '',
    preventive_measures: ''
  });
  const [updateForm, setUpdateForm] = useState({ note: '', mode: 'public' });
  const [saving, setSaving] = useState(false);
  const [afterFile, setAfterFile] = useState(null);
  const [afterDesc, setAfterDesc] = useState('');
  const [markResolvedOnVerify, setMarkResolvedOnVerify] = useState(false);
  const [verifyingAfter, setVerifyingAfter] = useState(false);
  const [draftingReport, setDraftingReport] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (filters.status !== 'ALL') qs.set('status', filters.status);
      if (filters.category !== 'ALL') qs.set('category', filters.category);
      if (filters.urgency !== 'ALL') qs.set('urgency', filters.urgency);
      if (filters.search.trim()) qs.set('search', filters.search.trim());

      const { cRes, dRes } = await apiWithFallback(
        async () => {
          const [c, d] = await Promise.all([
            apiRequest(`/api/admin/complaints?${qs.toString()}`),
            apiRequest('/api/admin/departments')
          ]);
          return { cRes: c, dRes: d };
        },
        async (sb) => {
          const [c, d] = await Promise.all([
            fetchAdminComplaintsDirect(sb, filters),
            fetchDepartmentsDirect(sb)
          ]);
          return { cRes: c, dRes: d };
        }
      );
      setComplaints(cRes?.complaints || []);
      setDepartments(dRes?.departments || []);
    } catch (err) {
      addToast(err.message || 'Failed to load complaints.', 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, addToast]);

  const openInspector = useCallback(async (id) => {
    try {
      const res = await apiWithFallback(
        () => apiRequest(`/api/admin/complaints/${id}`),
        (sb) => fetchAdminComplaintDetailDirect(sb, id)
      );
      setDetail(res);
      const c = res.complaint;
      setStatusForm({
        status: c.status,
        urgency: c.urgency || 'MEDIUM',
        assigned_department_id: c.assigned_department_id || '',
        assigned_staff_name: c.assigned_staff_name || '',
        assigned_staff_email: c.assigned_staff_email || '',
        duplicate_of_id: c.duplicate_of_id || '',
        reason: '',
        resolution_notes: c.resolution_notes || '',
        root_cause: c.resolution_report?.root_cause || '',
        actions_taken: c.resolution_report?.actions_taken || '',
        preventive_measures: c.resolution_report?.preventive_measures || ''
      });
    } catch (err) {
      addToast(err.message || 'Unable to load complaint details.', 'error');
    }
  }, [addToast]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (focusId) openInspector(focusId);
  }, [focusId, openInspector]);

  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;
    const channel = sb
      .channel('admin-complaints-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints' }, () => {
        loadList();
        if (detail?.complaint?.id) openInspector(detail.complaint.id);
      })
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [loadList, openInspector, detail?.complaint?.id]);

  const handleSaveTicket = async (e) => {
    e.preventDefault();
    if (!detail?.complaint) return;
    setSaving(true);
    try {
      const body = {
        status: statusForm.status,
        urgency: statusForm.urgency,
        assigned_department_id: statusForm.assigned_department_id || null,
        assigned_staff_name: statusForm.assigned_staff_name || null,
        assigned_staff_email: statusForm.assigned_staff_email || null,
        duplicate_of_id: statusForm.duplicate_of_id || null,
        reason: statusForm.reason || undefined,
        resolution_notes: statusForm.resolution_notes || undefined
      };
      if (statusForm.status === 'RESOLVED' || statusForm.root_cause || statusForm.actions_taken) {
        body.resolution_report = {
          root_cause: statusForm.root_cause,
          actions_taken: statusForm.actions_taken,
          preventive_measures: statusForm.preventive_measures
        };
      }
      await apiWithFallback(
        () =>
          apiRequest(`/api/admin/complaints/${detail.complaint.id}/status`, {
            method: 'PATCH',
            body
          }),
        (sb) => updateAdminComplaintDirect(sb, detail.complaint.id, body)
      );
      addToast(`Updated ${detail.complaint.ticket_number}.`, 'success');
      await Promise.all([loadList(), openInspector(detail.complaint.id)]);
    } catch (err) {
      addToast(err.message || 'Failed to update complaint.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePostUpdate = async (e) => {
    e.preventDefault();
    if (!detail?.complaint || !updateForm.note.trim()) return;
    setSaving(true);
    try {
      const payload = {
        note: updateForm.note.trim(),
        is_internal: updateForm.mode === 'internal',
        request_info: updateForm.mode === 'info'
      };
      await apiWithFallback(
        () =>
          apiRequest(`/api/admin/complaints/${detail.complaint.id}/updates`, {
            method: 'POST',
            body: payload
          }),
        (sb) => addAdminComplaintNoteDirect(sb, user?.id, detail.complaint.id, payload)
      );
      addToast(
        updateForm.mode === 'internal'
          ? 'Private internal admin note saved.'
          : updateForm.mode === 'info'
            ? 'Information request sent to student.'
            : 'Public progress update sent to student.',
        'success'
      );
      setUpdateForm({ note: '', mode: 'public' });
      await Promise.all([loadList(), openInspector(detail.complaint.id)]);
    } catch (err) {
      addToast(err.message || 'Failed to post update.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAfterAndVerify = async (e) => {
    e.preventDefault();
    if (!detail?.complaint || !afterFile) {
      addToast('Select a completion (After) photograph first.', 'error');
      return;
    }
    setVerifyingAfter(true);
    try {
      const fd = new FormData();
      fd.append('after_image', afterFile);
      fd.append('resolution_description', afterDesc.trim());
      fd.append('mark_resolved', markResolvedOnVerify ? 'true' : 'false');
      const res = await apiWithAdkOrFallback(
        () =>
          apiRequest(`/api/ai/admin/complaints/${detail.complaint.id}/resolution-verify`, {
            method: 'POST',
            body: fd,
            isFormData: true
          }),
        async () => {
          const imageBase64 = await fileToBase64(afterFile);
          return adkRequest(`/ai/admin/complaints/${detail.complaint.id}/resolution-verify`, {
            method: 'POST',
            body: {
              imageBase64,
              mimeType: afterFile.type || 'image/jpeg',
              resolution_description: afterDesc.trim(),
              mark_resolved: markResolvedOnVerify
            }
          });
        }
      );
      addToast(
        res.verification
          ? `After-image uploaded. AI Check: ${res.verification.outcome}`
          : 'After-image uploaded successfully.',
        'success'
      );
      setAfterFile(null);
      setAfterDesc('');
      setMarkResolvedOnVerify(false);
      await Promise.all([loadList(), openInspector(detail.complaint.id)]);
    } catch (err) {
      addToast(err.message || 'After-image verification failed.', 'error');
    } finally {
      setVerifyingAfter(false);
    }
  };

  const handleDraftResolutionReport = async () => {
    if (!detail?.complaint) return;
    setDraftingReport(true);
    try {
      const res = await apiWithAdkOrFallback(
        () =>
          apiRequest(`/api/ai/admin/complaints/${detail.complaint.id}/resolution-report`, {
            method: 'POST',
            body: { resolution_notes: statusForm.resolution_notes || afterDesc }
          }),
        () =>
          adkRequest(`/ai/admin/complaints/${detail.complaint.id}/resolution-report`, {
            method: 'POST',
            body: { resolution_notes: statusForm.resolution_notes || afterDesc }
          })
      );
      if (res?.draft) {
        setStatusForm((prev) => ({
          ...prev,
          root_cause: res.draft.root_cause || prev.root_cause,
          actions_taken: res.draft.actions_taken || prev.actions_taken,
          preventive_measures: res.draft.preventive_measures || prev.preventive_measures,
          resolution_notes: res.draft.resolution_summary || prev.resolution_notes
        }));
        addToast('Gemini drafted the resolution report below for your review.', 'success');
      }
    } catch (err) {
      addToast(err.message || 'Unable to generate AI resolution report.', 'error');
    } finally {
      setDraftingReport(false);
    }
  };

  return (
    <DashboardLayout title="All Student Complaints">
      <SeoHead title="All Student Complaints — CampusResolve AI" description="Admin complaint management." canonicalPath="/admin/complaints" noindex />

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 mb-6 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            placeholder="Search ticket #, title, location, student name or email..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
        </div>
        <select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium"
        >
          <option value="ALL">All Statuses</option>
          {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select
          value={filters.category}
          onChange={(e) => setFilters({ ...filters, category: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium"
        >
          <option value="ALL">All Categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select
          value={filters.urgency}
          onChange={(e) => setFilters({ ...filters, urgency: e.target.value })}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium"
        >
          <option value="ALL">All Priorities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>
        <button type="button" onClick={loadList} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Issue &amp; Location</th>
                <th className="px-4 py-3">Department / Staff</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={7} className="p-8 text-center text-slate-500">Loading student complaints...</td></tr>
              ) : complaints.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-slate-500">No complaints match your filters.</td></tr>
              ) : (
                complaints.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-brand-600">{c.ticket_number}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-xs">{c.student?.full_name || 'Student'}</p>
                      <p className="text-[11px] text-slate-500">{c.student?.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{c.title}</p>
                      <p className="text-xs text-slate-500">{c.category} • {c.location}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p>{c.department?.name || 'Unassigned'}</p>
                      {c.assigned_staff_name && <p className="text-slate-500">{c.assigned_staff_name}</p>}
                    </td>
                    <td className="px-4 py-3"><UrgencyBadge urgency={c.urgency} /></td>
                    <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openInspector(c.id)}
                        className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700"
                      >
                        Inspect &amp; Act
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full Complaint Management Drawer/Modal */}
      {detail?.complaint && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex justify-end">
          <div className="bg-white dark:bg-slate-900 w-full max-w-4xl h-full overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300">
                    {detail.complaint.ticket_number}
                  </span>
                  <StatusBadge status={detail.complaint.status} />
                  <UrgencyBadge urgency={detail.complaint.urgency} />
                  {detail.complaint.overdue_escalated && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-xs font-bold">
                      <ShieldAlert className="w-3.5 h-3.5" /> OVERDUE
                    </span>
                  )}
                </div>
                <h2 className="mt-2 text-xl font-bold">{detail.complaint.title}</h2>
                <p className="text-xs text-slate-500">
                  {detail.complaint.category} • {detail.complaint.location} • Language: {detail.complaint.language?.toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDetail(null);
                  if (focusId) setSearchParams({});
                }}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Student Details + AI Analysis */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-500">
                  <UserCheck className="w-3.5 h-3.5" /> Student Details
                </div>
                <p className="font-semibold">{detail.complaint.student?.full_name}</p>
                <p className="text-xs text-slate-500">{detail.complaint.student?.email}</p>
                <p className="text-xs text-slate-500">
                  Roll: {detail.complaint.student?.student_roll_number || '—'} • Hostel/Dept: {detail.complaint.student?.department_or_hostel || '—'}
                </p>
                <p className="mt-2 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{detail.complaint.description}</p>
                {detail.signedImageUrl && (
                  <img src={detail.signedImageUrl} alt="Student evidence" className="mt-3 max-h-44 rounded-lg border border-slate-200 dark:border-slate-800" />
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-brand-600">
                  <Bot className="w-3.5 h-3.5" /> Google ADK Investigation &amp; Summary
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200">
                  <strong>AI Summary:</strong> {detail.complaint.ai_summary || 'Pending ADK analysis'}
                </p>
                {detail.complaint.ai_investigation && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Duplicates:</strong> {detail.complaint.ai_investigation.duplicate_recommendation} — {detail.complaint.ai_investigation.similarity_rationale}
                  </p>
                )}
                {detail.complaint.ai_priority_assessment && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Priority Assessment:</strong> {detail.complaint.ai_priority_assessment.recommended_priority} ({detail.complaint.ai_priority_assessment.justification})
                  </p>
                )}
                {detail.complaint.ai_image_analysis && (
                  <div className="mt-2 p-3 rounded-lg bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200 dark:border-brand-800 space-y-1 text-xs">
                    <p className="font-bold text-brand-700 dark:text-brand-300">
                      AI Recommendation &amp; Vision Check ({detail.complaint.ai_image_analysis.validation_status})
                    </p>
                    <p><strong>Suggested Dept:</strong> {detail.complaint.ai_image_analysis.recommended_department}</p>
                    <p>{detail.complaint.ai_image_analysis.ai_observation}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Before & After Comparison + Staff Completion Upload & Gemini Visual Verification */}
            <div className="space-y-4">
              <BeforeAfterComparison
                beforeUrl={detail.signedImageUrl}
                afterUrl={detail.signedAfterImageUrl}
                resolutionDate={detail.complaint.resolved_at || detail.complaint.after_image_uploaded_at}
                resolutionDescription={detail.complaint.resolution_notes || detail.complaint.resolution_report?.actions_taken}
                departmentName={detail.complaint.department?.name}
                verification={detail.complaint.before_after_verification}
                suggestedOutcomeNote={detail.complaint.ai_image_analysis?.suggested_outcome_note}
              />

              <form onSubmit={handleUploadAfterAndVerify} className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300">
                  <ImagePlus className="w-4 h-4" /> Upload Completion Photo (After) &amp; Run Gemini Resolution Verification
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setAfterFile(e.target.files?.[0] || null)}
                    className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-600 file:text-white file:font-semibold"
                  />
                  <input
                    type="text"
                    placeholder="Completion summary (e.g., Replaced broken valve)"
                    value={afterDesc}
                    onChange={(e) => setAfterDesc(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={markResolvedOnVerify}
                      onChange={(e) => setMarkResolvedOnVerify(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span>Admin Authorization: Mark complaint <strong>RESOLVED</strong> immediately &amp; trigger Email/SMS</span>
                  </label>
                  <button
                    type="submit"
                    disabled={verifyingAfter || !afterFile}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {verifyingAfter ? 'Uploading & Verifying...' : 'Upload After-Image & Verify'}
                  </button>
                </div>
              </form>
            </div>

            {/* Admin Actions: Status, Priority, Department, Staff, Resolution Report */}
            <form onSubmit={handleSaveTicket} className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="text-sm font-bold">Manage Assignment, Priority, Status &amp; Resolution Report</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <select value={statusForm.status} onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Priority</label>
                  <select value={statusForm.urgency} onChange={(e) => setStatusForm({ ...statusForm, urgency: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Assigned Department</label>
                  <select value={statusForm.assigned_department_id} onChange={(e) => setStatusForm({ ...statusForm, assigned_department_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    <option value="">— Unassigned —</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Assigned Staff Name (e.g., R. Sharma)"
                  value={statusForm.assigned_staff_name}
                  onChange={(e) => setStatusForm({ ...statusForm, assigned_staff_name: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="email"
                  placeholder="Assigned Staff Email"
                  value={statusForm.assigned_staff_email}
                  onChange={(e) => setStatusForm({ ...statusForm, assigned_staff_email: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Action Reason (e.g., rejection/reopen reason)"
                  value={statusForm.reason}
                  onChange={(e) => setStatusForm({ ...statusForm, reason: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="text"
                  placeholder="Duplicate Of Complaint UUID (optional)"
                  value={statusForm.duplicate_of_id}
                  onChange={(e) => setStatusForm({ ...statusForm, duplicate_of_id: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              {/* Resolution Report Fields */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-500">Final Resolution Report (for RESOLVED status)</p>
                  <button
                    type="button"
                    disabled={draftingReport}
                    onClick={handleDraftResolutionReport}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold border border-indigo-200 dark:border-indigo-800"
                  >
                    <Sparkles className="w-3 h-3" /> {draftingReport ? 'Drafting...' : 'Draft Resolution Report with Gemini AI'}
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Root Cause"
                  value={statusForm.root_cause}
                  onChange={(e) => setStatusForm({ ...statusForm, root_cause: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="text"
                  placeholder="Actions Taken by Department / Staff"
                  value={statusForm.actions_taken}
                  onChange={(e) => setStatusForm({ ...statusForm, actions_taken: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <textarea
                  rows={2}
                  placeholder="Student-visible Resolution Notes..."
                  value={statusForm.resolution_notes}
                  onChange={(e) => setStatusForm({ ...statusForm, resolution_notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div className="flex justify-end">
                <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold">
                  {saving ? 'Saving...' : 'Save Changes & Sync Student'}
                </button>
              </div>
            </form>

            {/* Progress Update / Request Info / Private Internal Note */}
            <form onSubmit={handlePostUpdate} className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <MessageSquarePlus className="w-4 h-4 text-brand-600" /> Post Progress Update, Info Request, or Private Note
              </h3>
              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  { id: 'public', label: 'Public Progress Update (Student Visible + Email)' },
                  { id: 'info', label: 'Request Additional Info (Sets INFO_REQUESTED)' },
                  { id: 'internal', label: 'Private Internal Admin Note (Hidden from Student)' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setUpdateForm({ ...updateForm, mode: opt.id })}
                    className={`px-3 py-1.5 rounded-lg border font-medium ${
                      updateForm.mode === opt.id
                        ? 'bg-brand-600 text-white border-brand-600'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                required
                value={updateForm.note}
                onChange={(e) => setUpdateForm({ ...updateForm, note: e.target.value })}
                placeholder={updateForm.mode === 'internal' ? 'Private internal staff note...' : 'Student-visible message...'}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold">
                Post {updateForm.mode === 'internal' ? 'Private Note' : updateForm.mode === 'info' ? 'Info Request' : 'Progress Update'}
              </button>
            </form>

            {/* Timeline */}
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold mb-3">Complete Activity &amp; Audit History</h3>
              <ul className="space-y-2.5 text-xs">
                {(detail.history || []).map((h) => (
                  <li key={h.id} className={`p-3 rounded-xl border ${h.is_internal ? 'border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/30' : 'border-slate-200 dark:border-slate-800'}`}>
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="flex items-center gap-1.5">
                        {h.is_internal && <Lock className="w-3.5 h-3.5 text-amber-600" />}
                        {h.event_type} ({h.actor_role})
                      </span>
                      <span className="text-slate-400 font-normal">{new Date(h.created_at).toLocaleString()}</span>
                    </div>
                    {h.note && <p className="mt-1 text-slate-600 dark:text-slate-300">{h.note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

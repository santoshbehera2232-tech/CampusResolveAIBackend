import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileCheck2,
  ImagePlus,
  Loader2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Wrench
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest } from '../../lib/api.js';

const CATEGORIES = [
  'Electricity', 'Water', 'Wi-Fi', 'Computer',
  'Projector', 'Cleanliness', 'Hostel', 'Infrastructure', 'Other'
];

const VALIDATION_BADGES = {
  'Valid Issue Evidence': 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  'Needs Manual Verification': 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  'Unclear Image': 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  'Irrelevant Image': 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
};

export function CampusAIPage() {
  const { profile } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const [form, setForm] = useState({
    description: '',
    location: '',
    category: 'Water'
  });

  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState(null);

  // Review & Confirm drawer state before complaint submission
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [draftComplaint, setDraftComplaint] = useState({
    title: '',
    description: '',
    location: '',
    category: 'Water',
    recommended_priority: 'Medium',
    recommended_department: ''
  });
  const [submitting, setSubmitting] = useState(false);

  const handleSelectedFile = (file) => {
    if (!file) return;
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type.toLowerCase())) {
      addToast('Only JPG, JPEG, PNG, and WebP images are supported.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      addToast('Image must be 5 MB or smaller.', 'error');
      return;
    }
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setResult(null);
  };

  const clearImage = () => {
    setImageFile(null);
    setPreviewUrl('');
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!imageFile) {
      addToast('Please upload or capture a campus problem photograph first.', 'error');
      return;
    }
    setAnalyzing(true);
    try {
      const fd = new FormData();
      fd.append('image', imageFile);
      fd.append('description', form.description);
      fd.append('location', form.location);
      fd.append('category', form.category);

      const res = await apiRequest('/api/ai/analyze-image', {
        method: 'POST',
        body: fd,
        isFormData: true
      });
      setResult(res);
      addToast('Campus AI visual analysis completed.', 'success');
    } catch (err) {
      addToast(err.message || 'Unable to analyze image right now.', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const openConfirmModal = () => {
    const a = result?.analysis;
    if (!a) return;
    setDraftComplaint({
      title: a.issue_title || `${a.category} Issue Report`,
      description:
        form.description.trim().length >= 10
          ? `${form.description.trim()}\n\nAI Visual Observation: ${a.ai_observation}`
          : `${a.ai_observation}\n\nRecommended Permanent Solution: ${(a.permanent_solution || []).join('; ')}`,
      location: form.location.trim() || 'Campus Grounds (specify exact block/room)',
      category: CATEGORIES.includes(a.category) ? a.category : form.category,
      recommended_priority: a.priority || 'Medium',
      recommended_department: a.recommended_department || ''
    });
    setConfirmOpen(true);
  };

  const handleCreateConfirmedComplaint = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/ai/complaints/from-analysis', {
        method: 'POST',
        body: {
          confirmed: true,
          title: draftComplaint.title,
          description: draftComplaint.description,
          location: draftComplaint.location,
          category: draftComplaint.category,
          language: profile?.preferred_language || 'en',
          recommended_priority: draftComplaint.recommended_priority,
          recommended_department: draftComplaint.recommended_department,
          image_path: result?.imagePath || null,
          analysis_id: result?.analysisId || null,
          ai_analysis: result?.analysis || {}
        }
      });
      addToast(`Complaint ${res.complaint?.ticket_number || ''} created and sent for admin review.`, 'success');
      navigate(`/student/complaints/${res.complaint.id}`);
    } catch (err) {
      addToast(err.message || 'Failed to create complaint.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const a = result?.analysis;

  return (
    <DashboardLayout title="Campus AI — Intelligent Campus Problem Solver">
      <SeoHead
        title="Campus AI Problem Solver — CampusResolve AI"
        description="Upload a campus issue photo for Gemini multimodal analysis and automated resolution planning."
        canonicalPath="/student/campus-ai"
        noindex
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Upload & Problem Details */}
        <form
          onSubmit={handleAnalyze}
          className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-sm h-fit"
        >
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-brand-600/10 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Upload Campus Issue Photo</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Gemini Vision analyzes visible evidence, validates relevance, recommends the campus department, and drafts a solution plan.
              </p>
            </div>
          </div>

          {/* Drag & Drop + Camera Capture */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleSelectedFile(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
              dragActive
                ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/30'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60'
            }`}
          >
            {previewUrl ? (
              <div className="space-y-3">
                <img
                  src={previewUrl}
                  alt="Selected campus problem"
                  className="max-h-60 mx-auto rounded-xl border border-slate-200 dark:border-slate-700 object-contain"
                />
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    <Upload className="w-3.5 h-3.5" /> Replace
                  </button>
                  <button
                    type="button"
                    onClick={clearImage}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 text-rose-600 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 py-3">
                <ImagePlus className="w-10 h-10 text-brand-500 mx-auto" />
                <div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Drag &amp; drop a photograph here
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">JPG, JPEG, PNG, or WEBP • Max 5 MB</p>
                </div>
                <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
                  >
                    <Upload className="w-3.5 h-3.5" /> Choose Image
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    <Camera className="w-3.5 h-3.5" /> Take Photo
                  </button>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleSelectedFile(e.target.files?.[0])}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="hidden"
              onChange={(e) => handleSelectedFile(e.target.files?.[0])}
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Campus Location</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder="e.g., Hostel Block B, 2nd Floor Washroom"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Department / Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Problem Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Briefly describe what happened, safety risks, or how long it has persisted..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={analyzing || !imageFile}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold text-sm shadow-sm"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {analyzing ? 'Analyzing with Gemini Vision...' : 'Analyze with Campus AI'}
          </button>
        </form>

        {/* Right: Structured AI Analysis Report */}
        <div className="xl:col-span-7 space-y-5">
          {!a ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-3">
              <Sparkles className="w-10 h-10 text-brand-500 mx-auto" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">AI Visual Assessment Ready</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Upload a photo on the left and click <strong>Analyze with Campus AI</strong> to inspect issue severity, validation status, immediate safety precautions, and permanent resolution steps.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                    Campus AI Structured Diagnostic
                  </p>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white mt-1">{a.issue_title}</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Category: <strong>{a.category}</strong> • Severity: <strong>{a.severity}</strong> • Priority: <strong>{a.priority}</strong>
                  </p>
                </div>
                <span className={`px-3 py-1 rounded-full border text-xs font-semibold ${VALIDATION_BADGES[a.validation_status] || VALIDATION_BADGES['Needs Manual Verification']}`}>
                  {a.validation_status}
                </span>
              </div>

              {/* AI Observation */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">AI Visual Observation</p>
                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{a.ai_observation}</p>
                <p className="text-xs text-slate-500">
                  <strong>Validation Note:</strong> {a.validation_reason}
                </p>
              </div>

              {/* Recommended Dept & Indicative Timeline */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-semibold uppercase text-slate-500">Recommended Department</p>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{a.recommended_department}</p>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-semibold uppercase text-slate-500">Estimated Resolution Time</p>
                  <p className="mt-1 text-xs text-slate-700 dark:text-slate-200">{a.estimated_resolution_time}</p>
                </div>
              </div>

              {/* Immediate Actions & Permanent Solution */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <p className="text-xs font-bold uppercase text-amber-800 dark:text-amber-200 flex items-center gap-1.5 mb-2">
                    <AlertTriangle className="w-3.5 h-3.5" /> Immediate Safety Actions
                  </p>
                  <ul className="space-y-1.5 text-xs text-amber-900 dark:text-amber-100 list-disc pl-4">
                    {(a.immediate_actions || []).map((step, i) => <li key={i}>{step}</li>)}
                  </ul>
                </div>

                <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <p className="text-xs font-bold uppercase text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5 mb-2">
                    <Wrench className="w-3.5 h-3.5" /> Recommended Permanent Solution
                  </p>
                  <ul className="space-y-1.5 text-xs text-emerald-900 dark:text-emerald-100 list-disc pl-4">
                    {(a.permanent_solution || []).map((step, i) => <li key={i}>{step}</li>)}
                  </ul>
                </div>
              </div>

              {(a.required_materials || []).length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Suggested Materials / Tools</p>
                  <div className="flex flex-wrap gap-2">
                    {a.required_materials.map((m, i) => (
                      <span key={i} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium">
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Confidence / Uncertainty + Non-Rejection Safeguard */}
              <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-brand-600 shrink-0" /> AI Confidence &amp; Evidence Safeguards
                </p>
                <p>{a.confidence_label}</p>
                <p>{a.safeguard_notice}</p>
                {a.suggested_outcome_note && <p className="italic">{a.suggested_outcome_note}</p>}
              </div>

              {/* Create Complaint from AI Analysis CTA (always allowed even for Unclear/Manual Verification) */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  You will review and confirm every field before the official ticket is created.
                </span>
                <button
                  type="button"
                  onClick={openConfirmModal}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-sm"
                >
                  <FileCheck2 className="w-4 h-4" /> Create Complaint from AI Analysis
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Review & Confirm Modal (Module 3 Rule: student reviews & confirms before creation) */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateConfirmedComplaint}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center gap-2 text-brand-600">
              <CheckCircle2 className="w-5 h-5" />
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Review &amp; Confirm Complaint</h3>
            </div>
            <p className="text-xs text-slate-500">
              Verify the AI-generated complaint fields below. Your ticket enters the official administrator review pipeline upon confirmation.
            </p>

            <div>
              <label className="block text-xs font-semibold mb-1">Complaint Title *</label>
              <input
                type="text"
                required
                minLength={5}
                value={draftComplaint.title}
                onChange={(e) => setDraftComplaint({ ...draftComplaint, title: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Category *</label>
                <select
                  value={draftComplaint.category}
                  onChange={(e) => setDraftComplaint({ ...draftComplaint, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Suggested Priority</label>
                <input
                  type="text"
                  readOnly
                  value={draftComplaint.recommended_priority}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Campus Location *</label>
              <input
                type="text"
                required
                minLength={2}
                value={draftComplaint.location}
                onChange={(e) => setDraftComplaint({ ...draftComplaint, location: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Description *</label>
              <textarea
                rows={4}
                required
                minLength={10}
                value={draftComplaint.description}
                onChange={(e) => setDraftComplaint({ ...draftComplaint, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {submitting ? 'Submitting...' : 'Confirm & Create Complaint'}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}

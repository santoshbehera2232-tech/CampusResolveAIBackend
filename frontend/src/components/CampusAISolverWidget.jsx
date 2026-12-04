import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  Copy,
  FileCheck2,
  ImagePlus,
  Loader2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Wrench
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../lib/api.js';
import { getRuntimeConfig } from '../lib/config.js';
import { getSupabaseClient } from '../lib/supabase.js';
import { submitComplaintDirect } from '../lib/supabaseData.js';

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

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });
}

function buildFallbackTextGuide(a) {
  if (!a) return '';
  if (a.text_solution_guide) return a.text_solution_guide;
  const lines = [
    `ISSUE DIAGNOSIS: ${a.issue_title || 'Campus Issue'}`,
    `Category: ${a.category} | Severity: ${a.severity} | Priority: ${a.priority}`,
    `Validation: ${a.validation_status}`,
    `Recommended Department: ${a.recommended_department}`,
    '',
    'WHAT AI SEES IN THE IMAGE:',
    a.ai_observation || '',
    '',
    'IMMEDIATE SAFETY & FIRST-AID ACTIONS:',
    ...(a.immediate_actions || []).map((s, i) => `${i + 1}. ${s}`),
    '',
    'STEP-BY-STEP SOLVING IDEAS (RECOMMENDED SOLUTION):',
    ...(a.permanent_solution || []).map((s, i) => `${i + 1}. ${s}`)
  ];
  if (a.required_materials?.length) {
    lines.push('', `MATERIALS / RESOURCES NEEDED: ${a.required_materials.join(', ')}`);
  }
  return lines.join('\n');
}

export function CampusAISolverWidget({ compact = false, onComplaintCreated = null }) {
  const { user, profile } = useAuth();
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

  const analyzeViaAdkService = async () => {
    const sb = getSupabaseClient();
    const token = sb ? (await sb.auth.getSession()).data?.session?.access_token : '';
    if (!token) throw new Error('Please sign in first to run AI image analysis.');

    const { adkBaseUrl } = getRuntimeConfig();
    if (!adkBaseUrl) throw new Error('ADK Vision service URL is not configured.');

    const imageBase64 = await fileToBase64(imageFile);
    const resp = await fetch(`${adkBaseUrl}/ai/analyze-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        imageBase64,
        mimeType: imageFile.type || 'image/jpeg',
        description: form.description,
        location: form.location,
        category: form.category
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || `AI analysis failed (${resp.status})`);
    }
    return data;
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

      let res;
      try {
        res = await apiRequest('/api/ai/analyze-image', {
          method: 'POST',
          body: fd,
          isFormData: true
        });
      } catch (apiErr) {
        if (apiErr?.isBackendUnavailable || [404, 502, 503, 504].includes(apiErr?.status)) {
          res = await analyzeViaAdkService();
        } else {
          throw apiErr;
        }
      }
      setResult(res);
      addToast('AI analyzed the image and generated solving ideas.', 'success');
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
          : `${a.ai_observation}\n\nRecommended Solution: ${(a.permanent_solution || []).join('; ')}`,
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
      const res = await apiWithFallback(
        () =>
          apiRequest('/api/ai/complaints/from-analysis', {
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
          }),
        (sb) =>
          submitComplaintDirect(
            sb,
            user?.id,
            {
              ...draftComplaint,
              language: profile?.preferred_language || 'en',
              image_path: result?.imagePath || null,
              ai_analysis: result?.analysis || null
            },
            imageFile
          )
      );
      addToast(`Complaint ${res.complaint?.ticket_number || ''} created cleanly.`, 'success');
      setConfirmOpen(false);
      if (onComplaintCreated) onComplaintCreated();
      navigate(`/student/complaints/${res.complaint.id}`);
    } catch (err) {
      addToast(err.message || 'Failed to create complaint.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const a = result?.analysis;
  const textGuide = buildFallbackTextGuide(a);

  const copyGuide = async () => {
    if (!textGuide) return;
    await navigator.clipboard?.writeText(textGuide).catch(() => null);
    addToast('AI solving ideas copied to clipboard.', 'success');
  };

  return (
    <div id="campus-ai-solver" className="space-y-5">
      <div className={`grid grid-cols-1 ${compact ? 'lg:grid-cols-12' : 'xl:grid-cols-12'} gap-6`}>
        {/* Upload & Input Card */}
        <form
          onSubmit={handleAnalyze}
          className={`${compact ? 'lg:col-span-5' : 'xl:col-span-5'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-sm h-fit`}
        >
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-brand-600/10 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                AI Issue Photo Analyzer &amp; Solver Agent
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Upload a photo of any campus problem to get instant Gemini AI image diagnosis and step-by-step solving ideas in text format.
              </p>
            </div>
          </div>

          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleSelectedFile(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-2xl border-2 border-dashed p-4 text-center transition-colors ${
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
                  className="max-h-52 mx-auto rounded-xl border border-slate-200 dark:border-slate-700 object-contain"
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
              <div className="space-y-2.5 py-2">
                <ImagePlus className="w-9 h-9 text-brand-500 mx-auto" />
                <div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Drag &amp; drop issue photo here
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">JPG, JPEG, PNG, or WEBP • Max 5 MB</p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
                  >
                    <Upload className="w-3.5 h-3.5" /> Upload Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    <Camera className="w-3.5 h-3.5" /> Use Camera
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Campus Location</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g., Block B 2nd Floor"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Describe the Issue or Question for AI</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="e.g., Water leaking from ceiling pipe, what should we do safely right now?"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={analyzing || !imageFile}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold text-sm shadow-sm"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {analyzing ? 'AI Agent Analyzing Image...' : 'Analyze Image & Get Solving Ideas'}
          </button>
        </form>

        {/* Result Panel: Plain-Text Solving Guide + Structured Cards */}
        <div className={`${compact ? 'lg:col-span-7' : 'xl:col-span-7'} space-y-4`}>
          {!a ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-3 h-full flex flex-col items-center justify-center">
              <Sparkles className="w-9 h-9 text-brand-500 mx-auto" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                AI Solving Ideas Appear Here
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Upload a photo of a campus maintenance, IT, hostel, Wi-Fi, electrical, or sanitation issue and click <strong>Analyze Image &amp; Get Solving Ideas</strong>. Gemini Vision will inspect the image and write out actionable text instructions.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                    Gemini Vision AI Analysis ({a.model_used})
                  </p>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{a.issue_title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Category: <strong>{a.category}</strong> • Severity: <strong>{a.severity}</strong> • Priority: <strong>{a.priority}</strong> • Dept: <strong>{a.recommended_department}</strong>
                  </p>
                </div>
                <span className={`px-3 py-1 rounded-full border text-xs font-semibold ${VALIDATION_BADGES[a.validation_status] || VALIDATION_BADGES['Needs Manual Verification']}`}>
                  {a.validation_status}
                </span>
              </div>

              {/* Plain-Text AI Response Box (exact text format requested) */}
              <div className="rounded-xl border border-brand-200 dark:border-brand-800/70 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">
                    AI Solving Guide (Text Format)
                  </span>
                  <button
                    type="button"
                    onClick={copyGuide}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold"
                  >
                    <Copy className="w-3 h-3" /> Copy Text
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                  {textGuide}
                </pre>
              </div>

              {/* Action Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <p className="text-xs font-bold uppercase text-amber-800 dark:text-amber-200 flex items-center gap-1.5 mb-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Immediate Safety Steps
                  </p>
                  <ul className="space-y-1 text-xs text-amber-900 dark:text-amber-100 list-disc pl-4">
                    {(a.immediate_actions || []).map((step, i) => <li key={i}>{step}</li>)}
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <p className="text-xs font-bold uppercase text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5 mb-1.5">
                    <Wrench className="w-3.5 h-3.5" /> Permanent Repair Plan
                  </p>
                  <ul className="space-y-1 text-xs text-emerald-900 dark:text-emerald-100 list-disc pl-4">
                    {(a.permanent_solution || []).map((step, i) => <li key={i}>{step}</li>)}
                  </ul>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-brand-600 shrink-0" /> Validation &amp; Confidence Notice
                </p>
                <p>{a.validation_reason}</p>
                <p>{a.estimated_resolution_time} • {a.confidence_label}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-500">
                  Want our campus team to fix it? Review &amp; submit an official ticket with this image.
                </span>
                <button
                  type="button"
                  onClick={openConfirmModal}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-semibold shadow-sm"
                >
                  <FileCheck2 className="w-4 h-4" /> Create Complaint from AI Analysis
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Review & Confirm Modal before Official Complaint Submission */}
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
              Confirm the pre-filled complaint details below to submit this issue to campus administrators.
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
    </div>
  );
}

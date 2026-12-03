import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImagePlus, Send } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { submitComplaintDirect } from '../../lib/supabaseData.js';

const CATEGORIES = [
  'Electricity', 'Water', 'Wi-Fi', 'Computer',
  'Projector', 'Cleanliness', 'Hostel', 'Infrastructure', 'Other'
];

export function SubmitComplaintPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const idempotencyKey = useMemo(() => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return `sub-${crypto.randomUUID()}`;
    return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }, []);

  const [form, setForm] = useState({
    title: '',
    description: '',
    location: '',
    category: 'Electricity',
    language: 'en'
  });
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      setImageFile(null);
      setPreviewUrl('');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      addToast('Only JPEG, PNG, or WebP images are allowed.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      addToast('Image must be 5 MB or smaller.', 'error');
      return;
    }
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title);
      fd.append('description', form.description);
      fd.append('location', form.location);
      fd.append('category', form.category);
      fd.append('language', form.language);
      fd.append('idempotency_key', idempotencyKey);
      if (imageFile) fd.append('image', imageFile);

      const res = await apiWithFallback(
        () =>
          apiRequest('/api/complaints', {
            method: 'POST',
            body: fd,
            isFormData: true
          }),
        (sb) => submitComplaintDirect(sb, user?.id, { ...form, idempotency_key: idempotencyKey }, imageFile)
      );

      addToast(
        res.directSupabase
          ? `Complaint ${res.complaint.ticket_number || ''} saved to Supabase.`
          : `Complaint ${res.complaint.ticket_number} submitted to Google ADK workflow.`,
        'success'
      );
      navigate(`/student/complaints/${res.complaint.id}`);
    } catch (err) {
      addToast(err.message || 'Submission failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout title="Submit Campus Complaint">
      <SeoHead title="Submit Complaint — CampusResolve AI" description="Submit a campus issue." canonicalPath="/student/submit" noindex />

      <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">New Complaint Report</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Submit in English, Hindi, or Odia. Google ADK agents will analyze, check duplicates, and prepare an admin-gated routing proposal.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label className="block text-sm font-medium mb-1">Complaint Title *</label>
            <input
              type="text"
              required
              minLength={5}
              maxLength={160}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Hostel Block B 3rd Floor Power Outage"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Category *</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Language *</label>
              <select
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="or">Odia (ଓଡ଼ିଆ)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Exact Campus Location *</label>
            <input
              type="text"
              required
              minLength={2}
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder="Building / Hostel / Floor / Room Number"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Detailed Description *</label>
            <textarea
              required
              minLength={15}
              rows={5}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Describe what happened, when it started, and any safety hazards..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Optional Photo Evidence (JPEG/PNG/WebP, max 5MB)</label>
            <label className="mt-1 flex items-center justify-center gap-2 px-4 py-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:border-brand-500 text-sm text-slate-600 dark:text-slate-300">
              <ImagePlus className="w-5 h-5 text-brand-600" />
              <span>{imageFile ? imageFile.name : 'Choose an image to attach privately'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileChange} />
            </label>
            {previewUrl && (
              <img src={previewUrl} alt="Selected upload preview" className="mt-3 max-h-48 rounded-xl border border-slate-200 dark:border-slate-700 object-contain" />
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold text-sm shadow-sm"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Submitting & Triggering Google ADK...' : 'Submit Complaint'}
          </button>
        </form>
      </div>
    </DashboardLayout>
  );
}

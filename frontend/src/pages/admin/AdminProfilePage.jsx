import React, { useEffect, useState } from 'react';
import { Save, ShieldCheck } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { updateOwnProfileDirect } from '../../lib/supabaseData.js';

export function AdminProfilePage() {
  const { user, profile, refreshProfile } = useAuth();
  const { addToast } = useToast();
  const [form, setForm] = useState({ full_name: '', phone: '', preferred_language: 'en', email_notifications_enabled: true });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setForm({
        full_name: profile.full_name || '',
        phone: profile.phone || '',
        preferred_language: profile.preferred_language || 'en',
        email_notifications_enabled: profile.email_notifications_enabled ?? true
      });
    }
  }, [profile]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiWithFallback(
        () => apiRequest('/api/auth/profile', { method: 'PATCH', body: form }),
        (sb) => updateOwnProfileDirect(sb, user?.id, form)
      );
      await refreshProfile();
      addToast('Administrator profile updated.', 'success');
    } catch (err) {
      addToast(err.message || 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout title="Administrator Profile">
      <SeoHead title="Admin Profile — CampusResolve AI" description="Manage administrator profile." canonicalPath="/admin/profile" noindex />
      <div className="max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3 p-3.5 rounded-xl bg-brand-50 dark:bg-brand-950/40 border border-brand-200 dark:border-brand-800">
          <ShieldCheck className="w-5 h-5 text-brand-600" />
          <div>
            <p className="text-xs font-bold uppercase text-brand-700 dark:text-brand-300">Role: {profile?.role?.toUpperCase()}</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">{profile?.email}</p>
          </div>
        </div>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Full Name</label>
            <input type="text" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Contact Phone</label>
            <input type="text" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Preferred Notification Language</label>
            <select value={form.preferred_language} onChange={(e) => setForm({ ...form, preferred_language: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="or">Odia (ଓଡ଼ିଆ)</option>
            </select>
          </div>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Admin Profile'}
          </button>
        </form>
      </div>
    </DashboardLayout>
  );
}

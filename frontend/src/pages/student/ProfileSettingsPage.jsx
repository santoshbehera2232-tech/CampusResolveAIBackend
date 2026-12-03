import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { updateOwnProfileDirect } from '../../lib/supabaseData.js';

export function ProfileSettingsPage() {
  const { user, profile, refreshProfile } = useAuth();
  const { addToast } = useToast();
  const [form, setForm] = useState({
    full_name: '',
    student_roll_number: '',
    department_or_hostel: '',
    phone: '',
    preferred_language: 'en',
    email_notifications_enabled: true
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setForm({
        full_name: profile.full_name || '',
        student_roll_number: profile.student_roll_number || '',
        department_or_hostel: profile.department_or_hostel || '',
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
      addToast('Profile settings saved.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout title="Profile & Notification Preferences">
      <SeoHead title="Profile Settings — CampusResolve AI" description="Manage your CampusResolve AI profile." canonicalPath="/student/profile" noindex />
      <div className="max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Full Name</label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Roll / Staff ID</label>
              <input
                type="text"
                value={form.student_roll_number}
                onChange={(e) => setForm({ ...form, student_roll_number: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Department / Hostel</label>
            <input
              type="text"
              value={form.department_or_hostel}
              onChange={(e) => setForm({ ...form, department_or_hostel: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Preferred Notification Language</label>
            <select
              value={form.preferred_language}
              onChange={(e) => setForm({ ...form, preferred_language: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="or">Odia (ଓଡ଼ିଆ)</option>
            </select>
          </div>

          <label className="flex items-center gap-3 pt-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.email_notifications_enabled}
              onChange={(e) => setForm({ ...form, email_notifications_enabled: e.target.checked })}
              className="w-4 h-4 rounded text-brand-600"
            />
            <span className="text-sm text-slate-700 dark:text-slate-300">
              Receive non-mandatory progress &amp; follow-up Brevo email updates (mandatory ticket alerts always apply)
            </span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>
    </DashboardLayout>
  );
}

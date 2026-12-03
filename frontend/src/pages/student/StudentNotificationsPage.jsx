import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, Mail, MessageSquare, RefreshCw } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import {
  fetchStudentNotificationHistoryDirect,
  markAllNotificationsReadDirect
} from '../../lib/supabaseData.js';

export function StudentNotificationsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const res = await apiWithFallback(
        () => apiRequest('/api/notifications/history'),
        (sb) => fetchStudentNotificationHistoryDirect(sb, user.id)
      );
      setItems(res?.notifications || []);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const markAllRead = async () => {
    await apiWithFallback(
      () => apiRequest('/api/notifications/in-app/read-all', { method: 'POST' }),
      (sb) => markAllNotificationsReadDirect(sb, user?.id)
    );
    loadHistory();
  };

  const filtered = items.filter((n) => channelFilter === 'ALL' || (n.channel || 'email') === channelFilter);

  return (
    <DashboardLayout title="Notifications & Delivery History">
      <SeoHead title="Notifications — CampusResolve AI" description="Your email, SMS, and in-app updates." canonicalPath="/student/notifications" noindex />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex gap-2">
          {['ALL', 'in_app', 'email', 'sms'].map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setChannelFilter(ch)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                channelFilter === ch
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {ch === 'ALL' ? 'All Channels' : ch === 'in_app' ? 'In-App' : ch.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <Check className="w-3.5 h-3.5" /> Mark In-App Read
          </button>
          <button
            type="button"
            onClick={loadHistory}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading notification history...</div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500">
            No notifications recorded yet.
          </div>
        ) : (
          filtered.map((n) => (
            <div key={n.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                  {n.channel === 'sms' ? (
                    <MessageSquare className="w-4 h-4 text-emerald-600" />
                  ) : n.channel === 'email' ? (
                    <Mail className="w-4 h-4 text-brand-600" />
                  ) : (
                    <Bell className="w-4 h-4 text-amber-600" />
                  )}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                      {n.channel || 'email'}
                    </span>
                    <span className="text-xs font-semibold text-brand-600">{n.complaint?.ticket_number || ''}</span>
                    <span className="text-[11px] font-semibold text-slate-500">{n.status}</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{n.subject}</p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{n.message}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {new Date(n.created_at).toLocaleString()} {n.recipient_phone ? `• To: ${n.recipient_phone}` : n.recipient_email ? `• To: ${n.recipient_email}` : ''}
                  </p>
                </div>
              </div>
              {n.complaint_id && (
                <Link
                  to={`/student/complaints/${n.complaint_id}`}
                  className="text-xs font-semibold text-brand-600 hover:underline shrink-0"
                >
                  Open Ticket →
                </Link>
              )}
            </div>
          ))
        )}
      </div>
    </DashboardLayout>
  );
}

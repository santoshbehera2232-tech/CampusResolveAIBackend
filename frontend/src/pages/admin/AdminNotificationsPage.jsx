import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { fetchAdminNotificationsDirect } from '../../lib/supabaseData.js';

export function AdminNotificationsPage() {
  const { addToast, confirmAction } = useToast();
  const [notifications, setNotifications] = useState([]);
  const [selected, setSelected] = useState([]);
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const qs = channelFilter !== 'ALL' ? `?channel=${channelFilter}` : '';
      const res = await apiWithFallback(
        () => apiRequest(`/api/admin/notifications${qs}`),
        (sb) => fetchAdminNotificationsDirect(sb)
      );
      const list = res?.notifications || [];
      setNotifications(
        channelFilter === 'ALL'
          ? list
          : list.filter((n) => (n.channel || 'email') === channelFilter)
      );
    } catch (err) {
      addToast(err.message || 'Failed to load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast, channelFilter]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleRetryOne = async (id) => {
    try {
      await apiRequest(`/api/admin/notifications/${id}/retry`, { method: 'POST' });
      addToast('Retry executed.', 'success');
      loadNotifications();
    } catch (err) {
      addToast(err.message || 'Retry failed.', 'error');
    }
  };

  const handleBulkRetry = async () => {
    if (selected.length === 0) return;
    const ok = await confirmAction({
      title: `Bulk Retry ${selected.length} Failed Notifications?`,
      message: 'This will re-attempt delivery through the configured Brevo provider for all selected eligible messages.',
      confirmLabel: 'Confirm Bulk Retry'
    });
    if (!ok) return;
    try {
      await apiRequest('/api/admin/notifications/retry-bulk', {
        method: 'POST',
        body: { confirmed: true, notification_ids: selected }
      });
      addToast('Bulk retry processed.', 'success');
      setSelected([]);
      loadNotifications();
    } catch (err) {
      addToast(err.message || 'Bulk retry failed.', 'error');
    }
  };

  const toggleSelect = (id) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <DashboardLayout title="Notification History (Email, SMS & In-App)">
      <SeoHead title="Notification History — CampusResolve AI" description="Inspect Email, SMS, and In-App notification delivery logs." canonicalPath="/admin/notifications" noindex />

      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div className="flex flex-wrap items-center gap-2">
          {['ALL', 'email', 'sms', 'in_app'].map((ch) => (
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
          {selected.length > 0 && (
            <button
              type="button"
              onClick={handleBulkRetry}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Retry Selected ({selected.length})
            </button>
          )}
          <button type="button" onClick={loadNotifications} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 uppercase text-slate-500">
              <tr>
                <th className="px-3 py-3">Sel</th>
                <th className="px-4 py-3">Channel &amp; Event</th>
                <th className="px-4 py-3">Recipient (Email / Phone)</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Message / ID / Error</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Loading notification records...</td></tr>
              ) : notifications.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">No transactional notifications recorded yet.</td></tr>
              ) : (
                notifications.map((n) => {
                  const retryable = ['FAILED', 'DEFERRED', 'DEAD_LETTER', 'BOUNCED'].includes(n.status);
                  return (
                    <tr key={n.id}>
                      <td className="px-3 py-3">
                        {retryable && (
                          <input
                            type="checkbox"
                            checked={selected.includes(n.id)}
                            onChange={() => toggleSelect(n.id)}
                          />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold uppercase text-[10px]">{n.channel || 'email'}</span>
                          <span className="font-semibold">{n.event_type || n.command_name}</span>
                        </div>
                        <p className="font-mono text-brand-600">{n.complaint?.ticket_number || '—'}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p>{n.recipient_phone || n.recipient_email}</p>
                        {n.sent_at && <p className="text-[10px] text-slate-400">Sent: {new Date(n.sent_at).toLocaleString()}</p>}
                      </td>
                      <td className="px-4 py-3 font-mono">{n.provider}</td>
                      <td className="px-4 py-3 font-semibold">{n.status} ({n.attempt_count || 0})</td>
                      <td className="px-4 py-3 max-w-xs truncate font-mono text-[11px]" title={n.message || n.error_message || n.last_error || ''}>
                        {n.error_message || n.last_error || n.provider_message_id || n.message || '—'}
                      </td>
                      <td className="px-4 py-3">
                        {retryable && (
                          <button
                            type="button"
                            onClick={() => handleRetryOne(n.id)}
                            className="text-brand-600 font-semibold hover:underline"
                          >
                            Retry
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}

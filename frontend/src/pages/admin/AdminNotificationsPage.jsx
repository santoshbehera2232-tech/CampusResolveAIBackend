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
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiWithFallback(
        () => apiRequest('/api/admin/notifications'),
        (sb) => fetchAdminNotificationsDirect(sb)
      );
      setNotifications(res?.notifications || []);
    } catch (err) {
      addToast(err.message || 'Failed to load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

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
    <DashboardLayout title="Brevo Transactional Notification Console">
      <SeoHead title="Notification Console — CampusResolve AI" description="Inspect Brevo delivery status." canonicalPath="/admin/notifications" noindex />

      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <p className="text-sm text-slate-500">Command audit log, Brevo API/SMTP message IDs, webhook states, and retry controls.</p>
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
                <th className="px-4 py-3">Command &amp; Ticket</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Message ID / Error</th>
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
                        <p className="font-semibold">{n.command_name}</p>
                        <p className="font-mono text-brand-600">{n.complaint?.ticket_number || '—'}</p>
                      </td>
                      <td className="px-4 py-3">{n.recipient_email}</td>
                      <td className="px-4 py-3 font-mono">{n.provider}</td>
                      <td className="px-4 py-3 font-semibold">{n.status} ({n.attempt_count})</td>
                      <td className="px-4 py-3 max-w-xs truncate font-mono text-[11px]">
                        {n.last_error || n.provider_message_id || '—'}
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

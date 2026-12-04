import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, FilePlus2, FolderCheck, Inbox, RefreshCw, Search, Sparkles } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { CampusAISolverWidget } from '../../components/CampusAISolverWidget.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import { getSupabaseClient } from '../../lib/supabase.js';
import { fetchStudentDashboardDirect } from '../../lib/supabaseData.js';

export function StudentDashboardPage() {
  const { profile, schemaMissing: authSchemaMissing } = useAuth();
  const [stats, setStats] = useState({ total: 0, open: 0, inProgress: 0, resolved: 0 });
  const [complaints, setComplaints] = useState([]);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const fetchData = useCallback(async () => {
    setError('');
    try {
      const { statsRes, listRes } = await apiWithFallback(
        async () => {
          const [sRes, cRes] = await Promise.all([
            apiRequest('/api/complaints/stats'),
            apiRequest('/api/complaints')
          ]);
          return { statsRes: sRes, listRes: cRes };
        },
        async (sb) => {
          const direct = await fetchStudentDashboardDirect(sb);
          return {
            statsRes: { stats: direct.stats, schemaMissing: direct.schemaMissing },
            listRes: { complaints: direct.complaints, schemaMissing: direct.schemaMissing }
          };
        }
      );
      setStats({ total: 0, open: 0, inProgress: 0, resolved: 0, ...(statsRes?.stats || {}) });
      setComplaints(listRes?.complaints || []);
      setSchemaMissing(Boolean(statsRes?.schemaMissing || listRes?.schemaMissing));
    } catch (err) {
      setError(err.message || 'Failed to load complaints.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 15000);
    const sb = getSupabaseClient();
    let channel = null;
    if (sb && profile?.id) {
      channel = sb
        .channel(`student-complaints-${profile.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'complaints', filter: `student_id=eq.${profile.id}` },
          () => fetchData()
        )
        .subscribe();
    }
    return () => {
      clearInterval(timer);
      if (sb && channel) sb.removeChannel(channel);
    };
  }, [fetchData, profile?.id]);

  const filtered = complaints.filter((c) => {
    const matchStatus = statusFilter === 'ALL' || c.status === statusFilter;
    const q = search.toLowerCase();
    const matchText =
      !q ||
      c.title?.toLowerCase().includes(q) ||
      c.ticket_number?.toLowerCase().includes(q) ||
      c.location?.toLowerCase().includes(q) ||
      c.category?.toLowerCase().includes(q);
    return matchStatus && matchText;
  });

  return (
    <DashboardLayout title="Student Dashboard">
      <SeoHead title="Student Dashboard — CampusResolve AI" description="Track your campus complaints." canonicalPath="/student" noindex />

      {/* Welcome Banner */}
      {(schemaMissing || authSchemaMissing) && (
        <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-4 text-sm text-amber-900 dark:text-amber-100">
          <strong>Database Setup Needed:</strong> Run <code>supabase/SETUP_ALL_IN_ONE.sql</code> (or <code>001_initial_schema.sql</code> + <code>002_seed_departments.sql</code>) in your Supabase SQL Editor to enable saving and tracking complaints.
        </div>
      )}
      <div className="rounded-2xl bg-gradient-to-r from-brand-600 to-indigo-700 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div>
          <p className="text-xs uppercase tracking-wider font-semibold text-brand-100">Welcome back</p>
          <h2 className="mt-1 text-2xl font-bold">{profile?.full_name || 'Student'}</h2>
          <p className="mt-1 text-sm text-brand-100">
            {profile?.department_or_hostel || 'Campus Resident'} • Language: {profile?.preferred_language?.toUpperCase() || 'EN'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={fetchData}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-sm font-medium transition-colors"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
          <a
            href="#campus-ai-solver"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-500/40 hover:bg-indigo-500/60 border border-white/25 text-sm font-semibold transition-colors"
          >
            <Sparkles className="w-4 h-4" /> Ask AI With Photo
          </a>
          <Link
            to="/student/submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-brand-700 hover:bg-brand-50 text-sm font-semibold shadow-sm"
          >
            <FilePlus2 className="w-4 h-4" /> Submit Complaint
          </Link>
        </div>
      </div>

      {/* Live Stats Cards */}
      <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Complaints', value: stats.total, icon: Inbox, color: 'text-slate-700 dark:text-slate-200' },
          { label: 'Open / Pending', value: stats.open, icon: Clock, color: 'text-amber-600 dark:text-amber-400' },
          { label: 'In Progress', value: stats.inProgress, icon: RefreshCw, color: 'text-indigo-600 dark:text-indigo-400' },
          { label: 'Resolved', value: stats.resolved, icon: FolderCheck, color: 'text-emerald-600 dark:text-emerald-400' }
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</span>
                <Icon className={`w-4 h-4 ${card.color}`} />
              </div>
              <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
                {loading ? '—' : card.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Integrated Gemini Vision AI Issue Analyzer & Solver Agent */}
      <div className="mt-6">
        <CampusAISolverWidget compact onComplaintCreated={fetchData} />
      </div>

      {/* Complaint History Table */}
      <div className="mt-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Recent Complaint History &amp; Live Tracking</h3>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ticket or title..."
                className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option value="ALL">All Statuses</option>
              <option value="OPEN">OPEN</option>
              <option value="PENDING APPROVAL">PENDING APPROVAL</option>
              <option value="ASSIGNED">ASSIGNED</option>
              <option value="IN PROGRESS">IN PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="DUPLICATE">DUPLICATE</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-6 text-sm text-rose-600 bg-rose-50 dark:bg-rose-950/30">{error}</div>
        )}

        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse-soft" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Inbox className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">No complaints found</p>
            <p className="mt-1 text-xs text-slate-500">Submit a campus issue to start the Google ADK resolution workflow.</p>
            <Link to="/student/submit" className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold">
              <FilePlus2 className="w-4 h-4" /> New Complaint
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Ticket</th>
                  <th className="px-5 py-3">Title &amp; Location</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Urgency</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">ADK Pipeline</th>
                  <th className="px-5 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-brand-600 dark:text-brand-400">
                      {c.ticket_number}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900 dark:text-white">{c.title}</p>
                      <p className="text-xs text-slate-500">{c.location}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{c.category}</td>
                    <td className="px-5 py-3.5"><UrgencyBadge urgency={c.urgency} /></td>
                    <td className="px-5 py-3.5"><StatusBadge status={c.status} /></td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">{c.workflow_status}</td>
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/student/complaints/${c.id}`}
                        className="text-brand-600 dark:text-brand-400 font-semibold text-xs hover:underline"
                      >
                        Track Timeline →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

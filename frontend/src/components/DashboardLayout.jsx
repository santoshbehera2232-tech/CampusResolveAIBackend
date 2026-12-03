import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FilePlus2,
  Inbox,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  Moon,
  Shield,
  Sparkles,
  Sun,
  UserCircle2,
  Users,
  Workflow,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { apiRequest, apiWithFallback } from '../lib/api.js';
import { getSupabaseClient } from '../lib/supabase.js';
import {
  fetchInAppNotificationsDirect,
  markAllNotificationsReadDirect,
  markNotificationReadDirect
} from '../lib/supabaseData.js';

export function DashboardLayout({ children, title }) {
  const { user, profile, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [inAppAlerts, setInAppAlerts] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const isAdmin = ['admin', 'super_admin'].includes(profile?.role);

  const loadAlerts = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiWithFallback(
        () => apiRequest('/api/notifications/in-app'),
        (sb) => fetchInAppNotificationsDirect(sb, user.id)
      );
      setInAppAlerts(res?.notifications || []);
      setUnreadCount(res?.unreadCount || 0);
    } catch {
      // ignore transiently
    }
  }, [user]);

  useEffect(() => {
    loadAlerts();
    const timer = setInterval(loadAlerts, 20000);
    const sb = getSupabaseClient();
    let channel = null;
    if (sb && user?.id) {
      channel = sb
        .channel(`in-app-alerts-${user.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications', filter: `recipient_profile_id=eq.${user.id}` },
          () => loadAlerts()
        )
        .subscribe();
    }
    return () => {
      clearInterval(timer);
      if (sb && channel) sb.removeChannel(channel);
    };
  }, [loadAlerts, user]);

  const markRead = async (alert) => {
    try {
      if (!alert.is_read) {
        await apiWithFallback(
          () => apiRequest(`/api/notifications/in-app/${alert.id}/read`, { method: 'PATCH' }),
          (sb) => markNotificationReadDirect(sb, alert.id)
        );
        loadAlerts();
      }
      setBellOpen(false);
      if (alert.action_url) navigate(alert.action_url);
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await apiWithFallback(
        () => apiRequest('/api/notifications/in-app/read-all', { method: 'POST' }),
        (sb) => markAllNotificationsReadDirect(sb, user?.id)
      );
      loadAlerts();
    } catch {
      // ignore
    }
  };

  const navItems = isAdmin
    ? [
        { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/admin/complaints', label: 'All Complaints', icon: Inbox },
        { to: '/admin/departments', label: 'Departments', icon: Building2 },
        { to: '/admin/staff', label: 'Staff Management', icon: Users },
        { to: '/admin/ai-command', label: 'Campus AI Command Center', icon: Sparkles },
        { to: '/admin/ai-recommendations', label: 'AI Recommendations', icon: Lightbulb },
        { to: '/admin/workflows', label: 'Workflow Automation', icon: Workflow },
        { to: '/admin/approvals', label: 'Approval Queue', icon: ClipboardCheck },
        { to: '/admin/resolutions', label: 'Resolution Mgmt', icon: FileCheck2 },
        { to: '/admin/notifications', label: 'Notification History', icon: Bell },
        { to: '/admin/logs', label: 'AI Agent Logs', icon: Activity },
        { to: '/admin/reports', label: 'Analytics', icon: BarChart3 },
        { to: '/admin/profile', label: 'Settings', icon: UserCircle2 }
      ]
    : [
        { to: '/student', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/student/complaints', label: 'My Complaints', icon: Inbox },
        { to: '/student/submit', label: 'Submit Complaint', icon: FilePlus2 },
        { to: '/student/campus-ai', label: 'Campus AI', icon: Sparkles },
        { to: '/student/notifications', label: 'Notifications', icon: Bell },
        { to: '/student/profile', label: 'Profile', icon: UserCircle2 }
      ];

  const handleLogout = async () => {
    const target = isAdmin ? '/admin/login' : '/login';
    await signOut();
    navigate(target);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800">
          <Link to="/" className="flex items-center gap-2 font-bold text-base text-slate-900 dark:text-white">
            <span className="w-7 h-7 rounded-lg bg-brand-600 text-white flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </span>
            CampusResolve AI
          </Link>
        </div>

        <div className="p-4 flex-1 flex flex-col justify-between overflow-y-auto">
          <div className="space-y-1">
            <div className="px-3 py-2 mb-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/70">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                <Shield className="w-3.5 h-3.5" />
                {profile?.role === 'super_admin' ? 'Super Admin' : isAdmin ? 'Administrator' : 'Student Portal'}
              </div>
              <p className="mt-1 text-sm font-semibold truncate">{profile?.full_name || 'Campus User'}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{profile?.email}</p>
            </div>

            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-72 max-w-full bg-white dark:bg-slate-900 p-5 flex flex-col justify-between z-10 overflow-y-auto">
            <div>
              <div className="flex items-center justify-between mb-6">
                <span className="font-bold text-base">CampusResolve AI</span>
                <button type="button" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                          isActive ? 'bg-brand-600 text-white' : 'text-slate-700 dark:text-slate-200'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </NavLink>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-6 flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-600"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">{title}</h1>
          </div>

          <div className="flex items-center gap-4 relative">
            {/* In-App Notification Bell */}
            <button
              type="button"
              onClick={() => setBellOpen((v) => !v)}
              aria-label="Notifications"
              className="relative p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">In-App Notifications</span>
                  {unreadCount > 0 && (
                    <button type="button" onClick={markAllRead} className="text-xs font-semibold text-brand-600 hover:underline">
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {inAppAlerts.length === 0 ? (
                    <p className="p-6 text-center text-xs text-slate-500">No notifications yet.</p>
                  ) : (
                    inAppAlerts.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => markRead(a)}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                          !a.is_read ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{a.subject}</p>
                          {!a.is_read && <span className="w-2 h-2 rounded-full bg-brand-600 shrink-0" />}
                        </div>
                        {a.message && <p className="mt-1 text-xs text-slate-500 line-clamp-2">{a.message}</p>}
                        <p className="mt-1 text-[10px] text-slate-400">{new Date(a.created_at).toLocaleString()}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <Link to="/" className="text-xs font-medium text-slate-500 hover:text-brand-600 dark:text-slate-400">
              Public Site
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

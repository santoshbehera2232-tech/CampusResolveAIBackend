import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export function ProtectedRoute({ children, allowedRoles = null, loginPath = '/login' }) {
  const { user, profile, loading, configured } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-4 border-brand-600 border-t-transparent animate-spin" />
          <p className="text-sm text-slate-500">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!configured) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <div className="max-w-md w-full rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/50 dark:border-amber-800 p-6 text-center">
          <h1 className="text-lg font-bold text-amber-900 dark:text-amber-100">Supabase Configuration Required</h1>
          <p className="mt-2 text-sm text-amber-800 dark:text-amber-200">
            Configure <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code>, and <code>SUPABASE_SERVICE_ROLE_KEY</code> in <code>.env</code> to enable authentication and dashboards.
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={loginPath} state={{ from: location }} replace />;
  }

  if (allowedRoles && profile && !allowedRoles.includes(profile.role)) {
    const isAdminUser = ['admin', 'super_admin'].includes(profile.role);
    return <Navigate to={isAdminUser ? '/admin/dashboard' : '/student'} replace />;
  }

  return children;
}

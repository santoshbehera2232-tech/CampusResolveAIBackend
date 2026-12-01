import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, Lock, Mail, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

export function AdminLoginPage() {
  const { user, profile, signIn, signOut, configured } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isAdminSession = user && profile && ['admin', 'super_admin'].includes(profile.role);

  useEffect(() => {
    if (isAdminSession) {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [isAdminSession, navigate]);

  if (isAdminSession) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { profile: signedProfile } = await signIn(email, password);
      if (!signedProfile || !['admin', 'super_admin'].includes(signedProfile.role)) {
        await signOut();
        setError('Access denied: Only authorized Campus Administrator accounts can log in here.');
        return;
      }
      addToast('Administrator session verified.', 'success');
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Administrator sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <SeoHead
        title="Campus Administrator Login — CampusResolve AI"
        description="Dedicated login portal for authorized CampusResolve AI administrators."
        canonicalPath="/admin/login"
        noindex
      />
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 text-xs font-semibold mb-4">
            <ShieldCheck className="w-4 h-4" /> Campus Administrator Portal
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Campus Administrator Login</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Authorized campus administrators only. Public admin registration is disabled.
          </p>

          {user && profile?.role === 'student' && (
            <div className="mt-4 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 space-y-2">
              <p>You are currently signed in as a student ({profile.email}). Sign out to log in as a Campus Administrator.</p>
              <button
                type="button"
                onClick={() => signOut()}
                className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-semibold"
              >
                Sign Out Student Session
              </button>
            </div>
          )}

          {!configured && (
            <div className="mt-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Supabase credentials are not configured.</span>
            </div>
          )}

          {error && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Administrator Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@campus.edu"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !configured}
              className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
            >
              {submitting ? 'Verifying Admin Role...' : 'Sign In to Admin Dashboard'}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-500">
            Student portal?{' '}
            <Link to="/login" className="text-brand-600 font-semibold hover:underline">
              Student Login
            </Link>
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}

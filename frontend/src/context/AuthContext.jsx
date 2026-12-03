import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getSupabaseClient } from '../lib/supabase.js';
import { apiRequest } from '../lib/api.js';
import { getRuntimeConfig, isSupabaseClientConfigured, setRuntimeSupabaseFallback } from '../lib/config.js';
import { fetchOwnProfileDirect } from '../lib/supabaseData.js';

const AuthContext = createContext({
  user: null,
  profile: null,
  schemaMissing: false,
  loading: true,
  configured: false,
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
  requestPasswordReset: async () => {},
  updatePassword: async () => {},
  refreshProfile: async () => {}
});

function buildFallbackProfile(sbUser) {
  const meta = sbUser?.user_metadata || {};
  return {
    id: sbUser.id,
    email: sbUser.email,
    full_name: meta.full_name || sbUser.email?.split('@')[0] || 'Student',
    role: 'student',
    student_roll_number: meta.student_roll_number || null,
    department_or_hostel: meta.department_or_hostel || null,
    preferred_language: ['en', 'hi', 'or'].includes(meta.preferred_language) ? meta.preferred_language : 'en',
    email_notifications_enabled: true
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(() => isSupabaseClientConfigured());

  const loadProfile = useCallback(async (sbUser) => {
    if (!sbUser) {
      setProfile(null);
      setSchemaMissing(false);
      return null;
    }
    try {
      const data = await apiRequest('/api/auth/me');
      if (data?.profile) {
        setProfile(data.profile);
        setSchemaMissing(Boolean(data.schemaMissing));
        return data.profile;
      }
    } catch {
      // Backend unreachable or static deployment; fall through to direct Supabase profile query
    }

    const sb = getSupabaseClient();
    const direct = await fetchOwnProfileDirect(sb, sbUser.id);
    if (direct.profile) {
      setProfile(direct.profile);
      setSchemaMissing(Boolean(direct.schemaMissing));
      return direct.profile;
    }

    try {
      const synced = await apiRequest('/api/auth/sync-profile', { method: 'POST' });
      if (synced?.profile) {
        setProfile(synced.profile);
        setSchemaMissing(Boolean(synced.schemaMissing));
        return synced.profile;
      }
    } catch {
      // Fall through to metadata-based profile
    }

    const fallback = buildFallbackProfile(sbUser);
    setProfile(fallback);
    setSchemaMissing(Boolean(direct.schemaMissing));
    return fallback;
  }, []);

  useEffect(() => {
    let mounted = true;
    let subscription = null;

    async function initAuth() {
      let sb = getSupabaseClient();

      // If VITE_SUPABASE_* wasn't baked in at build time, fall back to backend's public /api/auth/status
      if (!sb) {
        try {
          const { apiBaseUrl } = getRuntimeConfig();
          const url = apiBaseUrl ? `${apiBaseUrl}/api/auth/status` : '/api/auth/status';
          const resp = await fetch(url);
          if (resp.ok) {
            const status = await resp.json();
            if (status.supabaseConfigured && status.supabaseUrl && status.supabaseAnonKey) {
              setRuntimeSupabaseFallback({
                supabaseUrl: status.supabaseUrl,
                supabaseAnonKey: status.supabaseAnonKey
              });
              if (mounted) setConfigured(true);
              sb = getSupabaseClient();
            }
          }
        } catch {
          // Backend unreachable; keep configured=false banner visible
        }
      }

      if (!sb) {
        if (mounted) setLoading(false);
        return;
      }

      const { data } = await sb.auth.getSession();
      if (!mounted) return;
      const sessionUser = data?.session?.user || null;
      setUser(sessionUser);
      if (sessionUser) {
        await loadProfile(sessionUser);
      }
      if (mounted) setLoading(false);

      const { data: sub } = sb.auth.onAuthStateChange(async (_event, session) => {
        if (!mounted) return;
        const nextUser = session?.user || null;
        setUser(nextUser);
        if (nextUser) {
          await loadProfile(nextUser);
        } else {
          setProfile(null);
          setSchemaMissing(false);
        }
        setLoading(false);
      });
      subscription = sub?.subscription || null;
    }

    initAuth();

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = async (email, password) => {
    const sb = getSupabaseClient();
    if (!sb) throw new Error('Supabase Auth is not configured.');
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    const prof = await loadProfile(data.user);
    return { user: data.user, profile: prof };
  };

  // Server-backed registration bypasses Supabase's 2-email/hr confirmation rate limit
  const signUp = async ({ email, password, fullName, rollNumber, departmentOrHostel, preferredLanguage }) => {
    const sb = getSupabaseClient();
    if (!sb) throw new Error('Supabase Auth is not configured.');

    try {
      await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          email,
          password,
          fullName,
          rollNumber,
          departmentOrHostel,
          preferredLanguage: preferredLanguage || 'en'
        }
      });
    } catch (regErr) {
      if (!regErr?.isBackendUnavailable) throw regErr;
      const { data: suData, error: suErr } = await sb.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            student_roll_number: rollNumber || null,
            department_or_hostel: departmentOrHostel || null,
            preferred_language: preferredLanguage || 'en'
          }
        }
      });
      if (suErr) throw suErr;
      const prof = suData.user ? await loadProfile(suData.user) : null;
      return { user: suData.user, session: suData.session, profile: prof };
    }

    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    const prof = await loadProfile(data.user);
    return { user: data.user, session: data.session, profile: prof };
  };

  const signOut = async () => {
    const sb = getSupabaseClient();
    if (sb) await sb.auth.signOut();
    setUser(null);
    setProfile(null);
    setSchemaMissing(false);
  };

  const requestPasswordReset = async (email) => {
    const sb = getSupabaseClient();
    if (!sb) throw new Error('Supabase Auth is not configured.');
    const redirectTo = `${window.location.origin}/reset-password`;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  };

  const updatePassword = async (newPassword) => {
    const sb = getSupabaseClient();
    if (!sb) throw new Error('Supabase Auth is not configured.');
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) throw error;
  };

  const refreshProfile = async () => {
    if (user) return loadProfile(user);
    return null;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        schemaMissing,
        loading,
        configured,
        signIn,
        signUp,
        signOut,
        requestPasswordReset,
        updatePassword,
        refreshProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

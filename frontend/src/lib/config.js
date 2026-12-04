let _fallbackSupabase = null;

export function setRuntimeSupabaseFallback({ supabaseUrl, supabaseAnonKey }) {
  if (supabaseUrl && supabaseAnonKey) {
    _fallbackSupabase = {
      supabaseUrl: String(supabaseUrl).trim(),
      supabaseAnonKey: String(supabaseAnonKey).trim()
    };
  }
}

export function getRuntimeConfig() {
  const apiBaseUrl = (import.meta.env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const isLocalHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const adkBaseUrl = (
    import.meta.env?.VITE_ADK_SERVICE_URL ||
    (isLocalHost ? 'http://127.0.0.1:8001' : 'https://campusresolveaibackend-1.onrender.com')
  )
    .trim()
    .replace(/\/+$/, '');

  const base =
    typeof window !== 'undefined' && window.__CAMPUS_CONFIG__
      ? { apiBaseUrl, adkBaseUrl, ...window.__CAMPUS_CONFIG__ }
      : {
          apiBaseUrl,
          adkBaseUrl,
          appBaseUrl: (import.meta.env?.VITE_APP_BASE_URL || 'http://localhost:3000').trim(),
          supabaseUrl: (import.meta.env?.VITE_SUPABASE_URL || '').trim(),
          supabaseAnonKey: (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim(),
          googleSiteVerification: (import.meta.env?.VITE_GOOGLE_SITE_VERIFICATION || '').trim()
        };

  if (_fallbackSupabase && (!base.supabaseUrl || !base.supabaseAnonKey)) {
    return {
      ...base,
      supabaseUrl: _fallbackSupabase.supabaseUrl,
      supabaseAnonKey: _fallbackSupabase.supabaseAnonKey
    };
  }
  return base;
}

export function isSupabaseClientConfigured() {
  const cfg = getRuntimeConfig();
  return Boolean(
    cfg.supabaseUrl &&
    cfg.supabaseAnonKey &&
    !cfg.supabaseUrl.includes('your-project-ref') &&
    !cfg.supabaseAnonKey.includes('your-supabase')
  );
}

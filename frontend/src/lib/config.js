export function getRuntimeConfig() {
  const apiBaseUrl = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.__CAMPUS_CONFIG__) {
    return {
      apiBaseUrl,
      ...window.__CAMPUS_CONFIG__
    };
  }
  return {
    apiBaseUrl,
    appBaseUrl: import.meta.env?.VITE_APP_BASE_URL || 'http://localhost:3000',
    supabaseUrl: import.meta.env?.VITE_SUPABASE_URL || '',
    supabaseAnonKey: import.meta.env?.VITE_SUPABASE_ANON_KEY || '',
    googleSiteVerification: import.meta.env?.VITE_GOOGLE_SITE_VERIFICATION || ''
  };
}

export function isSupabaseClientConfigured() {
  const cfg = getRuntimeConfig();
  return Boolean(
    cfg.supabaseUrl &&
    cfg.supabaseAnonKey &&
    !cfg.supabaseUrl.includes('your-project-ref')
  );
}

export function getRuntimeConfig() {
  if (typeof window !== 'undefined' && window.__CAMPUS_CONFIG__) {
    return window.__CAMPUS_CONFIG__;
  }
  return {
    appBaseUrl: import.meta.env?.VITE_APP_BASE_URL || 'http://localhost:3000',
    supabaseUrl: import.meta.env?.VITE_SUPABASE_URL || '',
    supabaseAnonKey: import.meta.env?.VITE_SUPABASE_ANON_KEY || '',
    googleSiteVerification: ''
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

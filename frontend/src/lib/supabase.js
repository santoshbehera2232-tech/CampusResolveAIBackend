import { createClient } from '@supabase/supabase-js';
import { getRuntimeConfig, isSupabaseClientConfigured } from './config.js';

let _client = null;

export function getSupabaseClient() {
  if (typeof window === 'undefined') return null;
  if (!isSupabaseClientConfigured()) return null;
  if (!_client) {
    const cfg = getRuntimeConfig();
    _client = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  }
  return _client;
}

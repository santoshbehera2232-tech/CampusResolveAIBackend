import { createClient } from '@supabase/supabase-js';
import { config, isSupabaseConfigured } from '../config.js';

let _adminClient = null;

export function getSupabaseAdmin() {
  if (!isSupabaseConfigured()) {
    const err = new Error('Supabase is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in .env.');
    err.statusCode = 503;
    err.code = 'SUPABASE_NOT_CONFIGURED';
    throw err;
  }
  if (!_adminClient) {
    _adminClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });
  }
  return _adminClient;
}

export function createSupabaseUserClient(accessToken) {
  if (!isSupabaseConfigured()) {
    const err = new Error('Supabase is not configured.');
    err.statusCode = 503;
    err.code = 'SUPABASE_NOT_CONFIGURED';
    throw err;
  }
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

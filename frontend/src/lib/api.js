import { getRuntimeConfig } from './config.js';
import { getSupabaseClient } from './supabase.js';

async function getAuthHeader() {
  const sb = getSupabaseClient();
  if (!sb) return {};
  const { data } = await sb.auth.getSession();
  const token = data?.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiRequest(path, { method = 'GET', body = null, isFormData = false } = {}) {
  const authHeader = await getAuthHeader();
  const headers = { ...authHeader };
  if (!isFormData && body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const { apiBaseUrl } = getRuntimeConfig();
  const targetUrl =
    apiBaseUrl && path.startsWith('/') ? `${apiBaseUrl}${path}` : path;

  const res = await fetch(targetUrl, {
    method,
    headers,
    body: body === null ? undefined : isFormData ? body : JSON.stringify(body)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

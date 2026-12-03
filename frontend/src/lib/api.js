import { getRuntimeConfig } from './config.js';
import { getSupabaseClient } from './supabase.js';

async function getAuthHeader() {
  const sb = getSupabaseClient();
  if (!sb) return {};
  const { data } = await sb.auth.getSession();
  const token = data?.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function makeBackendUnavailableError(message) {
  const err = new Error(message || 'Backend API server is not connected.');
  err.isBackendUnavailable = true;
  return err;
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

  let res;
  try {
    res = await fetch(targetUrl, {
      method,
      headers,
      body: body === null ? undefined : isFormData ? body : JSON.stringify(body)
    });
  } catch (networkErr) {
    throw makeBackendUnavailableError(networkErr?.message || 'Unable to reach backend API server.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw makeBackendUnavailableError(
      `Backend API returned non-JSON (${res.status}). Configure VITE_API_BASE_URL for full server features.`
    );
  }

  const data = await res.json().catch(() => null);
  if (!data || typeof data !== 'object') {
    throw makeBackendUnavailableError('Invalid JSON response from backend API.');
  }

  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    if ([404, 502, 503, 504].includes(res.status)) {
      err.isBackendUnavailable = true;
    }
    throw err;
  }
  return data;
}

/**
 * Calls the Express API and falls back to direct RLS-protected Supabase queries
 * whenever the Express API server is not connected (e.g. static Vercel frontend).
 */
export async function apiWithFallback(apiFn, fallbackFn) {
  try {
    return await apiFn();
  } catch (err) {
    const sb = getSupabaseClient();
    if (sb && fallbackFn && (err?.isBackendUnavailable || [404, 502, 503, 504].includes(err?.status))) {
      return await fallbackFn(sb);
    }
    throw err;
  }
}

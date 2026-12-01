import crypto from 'crypto';
import { config, isSupabaseConfigured } from '../config.js';
import { createSupabaseUserClient, getSupabaseAdmin } from '../lib/supabase.js';

export function timingSafeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function requireAuth(req, res, next) {
  try {
    if (!isSupabaseConfigured()) {
      return res.status(503).json({
        error: 'Database/Auth service not configured. Please configure Supabase credentials in .env.'
      });
    }

    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing or invalid Authorization Bearer token.' });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ error: 'Empty access token.' });
    }

    const admin = getSupabaseAdmin();
    const { data: userData, error: authError } = await admin.auth.getUser(token);
    if (authError || !userData?.user) {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }

    const user = userData.user;
    const userClient = createSupabaseUserClient(token);
    const meta = user.user_metadata || {};
    const fallbackProfile = {
      id: user.id,
      email: user.email,
      full_name: meta.full_name || user.email?.split('@')[0] || 'Student',
      role: 'student',
      student_roll_number: meta.student_roll_number || null,
      department_or_hostel: meta.department_or_hostel || null,
      preferred_language: ['en', 'hi', 'or'].includes(meta.preferred_language) ? meta.preferred_language : 'en',
      email_notifications_enabled: true
    };

    let { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError && (profileError.code === 'PGRST205' || String(profileError.message).includes('schema cache'))) {
      req.user = user;
      req.profile = fallbackProfile;
      req.schemaMissing = true;
      req.accessToken = token;
      req.supabaseUser = userClient;
      return next();
    }

    if (!profile) {
      const { data: inserted, error: insertErr } = await admin
        .from('profiles')
        .upsert(fallbackProfile, { onConflict: 'id' })
        .select()
        .maybeSingle();

      if (insertErr && (insertErr.code === 'PGRST205' || String(insertErr.message).includes('schema cache'))) {
        req.schemaMissing = true;
        profile = fallbackProfile;
      } else if (inserted) {
        profile = inserted;
      }
    }

    req.user = user;
    req.profile = profile || fallbackProfile;
    req.accessToken = token;
    req.supabaseUser = userClient;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAdmin(req, res, next) {
  if (!req.profile || !['admin', 'super_admin'].includes(req.profile.role)) {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  return next();
}

export function requireStudentOnly(req, res, next) {
  if (!req.profile || req.profile.role !== 'student') {
    return res.status(403).json({ error: 'This endpoint is restricted to student accounts. Administrators must use the Admin Portal.' });
  }
  return next();
}

export function requireInternalAdkSecret(req, res, next) {
  const secret = req.headers['x-internal-secret'];
  if (!secret || typeof secret !== 'string' || !timingSafeCompare(secret, config.adkInternalSecret)) {
    return res.status(401).json({ error: 'Unauthorized internal service call.' });
  }
  return next();
}

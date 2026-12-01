import express from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import { config, isSupabaseConfigured } from '../config.js';

const router = express.Router();

const registerSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  rollNumber: z.string().trim().max(40).optional().default(''),
  departmentOrHostel: z.string().trim().max(120).optional().default(''),
  preferredLanguage: z.enum(['en', 'hi', 'or']).default('en')
});

const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2).max(120).optional(),
  student_roll_number: z.string().trim().max(40).nullable().optional(),
  department_or_hostel: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(24).nullable().optional(),
  preferred_language: z.enum(['en', 'hi', 'or']).optional(),
  email_notifications_enabled: z.boolean().optional()
});

// Public health check for auth/supabase readiness (exposes public anon config only; NEVER service_role)
router.get('/status', (req, res) => {
  const ready = isSupabaseConfigured();
  res.json({
    supabaseConfigured: ready,
    supabaseUrl: ready ? config.supabaseUrl : '',
    supabaseAnonKey: ready ? config.supabaseAnonKey : ''
  });
});

// Unlimited Student Registration via Supabase Admin API (bypasses Supabase's 2-email/hr confirmation cap)
router.post('/register', async (req, res, next) => {
  try {
    if (!isSupabaseConfigured()) {
      return res.status(503).json({ error: 'Supabase is not configured.' });
    }

    const parsed = registerSchema.parse(req.body);
    const admin = getSupabaseAdmin();

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: parsed.email,
      password: parsed.password,
      email_confirm: true,
      user_metadata: {
        full_name: parsed.fullName,
        student_roll_number: parsed.rollNumber || null,
        department_or_hostel: parsed.departmentOrHostel || null,
        preferred_language: parsed.preferredLanguage
      }
    });

    if (createErr) {
      const msg = createErr.message || 'Registration failed.';
      if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('exists')) {
        return res.status(409).json({
          error: 'An account with this email already exists. Please sign in.'
        });
      }
      return res.status(400).json({ error: msg });
    }

    const user = created.user;
    let schemaMissing = false;
    let profile = {
      id: user.id,
      email: user.email,
      full_name: parsed.fullName,
      role: 'student',
      student_roll_number: parsed.rollNumber || null,
      department_or_hostel: parsed.departmentOrHostel || null,
      preferred_language: parsed.preferredLanguage
    };

    const { data: dbProfile, error: profErr } = await admin
      .from('profiles')
      .upsert(profile, { onConflict: 'id' })
      .select()
      .maybeSingle();

    if (profErr) {
      if (profErr.code === 'PGRST205' || String(profErr.message).includes('schema cache')) {
        schemaMissing = true;
      }
    } else if (dbProfile) {
      profile = dbProfile;
    }

    return res.status(201).json({
      user: { id: user.id, email: user.email },
      profile,
      schemaMissing
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid registration data.' });
    }
    return next(err);
  }
});

// Get authenticated user's profile (unlimited)
router.get('/me', requireAuth, async (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      email: req.user.email
    },
    profile: req.profile,
    schemaMissing: Boolean(req.schemaMissing)
  });
});

// Update authenticated user's own profile (role cannot be changed here)
router.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const parsed = updateProfileSchema.parse(req.body);
    const { data, error } = await req.supabaseUser
      .from('profiles')
      .update(parsed)
      .eq('id', req.user.id)
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST205' || String(error.message).includes('schema cache')) {
        return res.status(503).json({
          error: 'Database migrations have not been applied yet. Run supabase/migrations/001_initial_schema.sql in Supabase SQL Editor.'
        });
      }
      throw error;
    }
    res.json({ profile: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid profile update data.', details: err.errors });
    }
    return next(err);
  }
});

// Ensure profile exists after signup/login (idempotent sync)
router.post('/sync-profile', async (req, res, next) => {
  try {
    if (!isSupabaseConfigured()) {
      return res.status(503).json({ error: 'Supabase not configured.' });
    }
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing Bearer token.' });
    }
    const token = authHeader.slice(7).trim();
    const admin = getSupabaseAdmin();
    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userData?.user) {
      return res.status(401).json({ error: 'Invalid token.' });
    }

    const user = userData.user;
    const meta = user.user_metadata || {};
    const fallbackProfile = {
      id: user.id,
      email: user.email,
      full_name: meta.full_name || user.email?.split('@')[0] || 'Student',
      role: 'student',
      student_roll_number: meta.student_roll_number || null,
      department_or_hostel: meta.department_or_hostel || null,
      preferred_language: ['en', 'hi', 'or'].includes(meta.preferred_language) ? meta.preferred_language : 'en'
    };

    const { data: existing, error: selErr } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (selErr && (selErr.code === 'PGRST205' || String(selErr.message).includes('schema cache'))) {
      return res.json({ profile: fallbackProfile, schemaMissing: true });
    }

    if (existing) {
      return res.json({ profile: existing, schemaMissing: false });
    }

    const { data: created, error: createErr } = await admin
      .from('profiles')
      .insert(fallbackProfile)
      .select()
      .single();

    if (createErr) throw createErr;
    return res.status(201).json({ profile: created, schemaMissing: false });
  } catch (err) {
    return next(err);
  }
});

export default router;

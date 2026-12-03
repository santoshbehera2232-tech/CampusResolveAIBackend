import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import crypto from 'crypto';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth, requireStudentOnly } from '../middleware/auth.js';
import { complaintSubmitLimiter } from '../middleware/rateLimit.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import { startAdkComplaintWorkflow } from '../services/adkClient.js';
import { dispatchNotificationCommand } from '../services/brevo/commandService.js';

const router = express.Router();

const CATEGORIES = [
  'Electricity',
  'Water',
  'Wi-Fi',
  'Computer',
  'Projector',
  'Cleanliness',
  'Hostel',
  'Infrastructure',
  'Other'
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
    files: 1
  },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('Only JPEG, PNG, and WebP images are permitted.'));
    }
    return cb(null, true);
  }
});

const createComplaintSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(160),
  description: z.string().trim().min(15, 'Description must be at least 15 characters').max(4000),
  location: z.string().trim().min(2, 'Location is required').max(180),
  category: z.enum(CATEGORIES),
  language: z.enum(['en', 'hi', 'or']).default('en'),
  idempotency_key: z.string().trim().min(8).max(120).optional()
});

function sanitizeText(input) {
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

async function ensureComplaintImagesBucket(admin) {
  const { data: buckets } = await admin.storage.listBuckets();
  const exists = (buckets || []).some((b) => b.name === 'complaint-images');
  if (!exists) {
    const { error } = await admin.storage.createBucket('complaint-images', {
      public: false,
      fileSizeLimit: 5242880,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp']
    });
    if (error && !String(error.message).toLowerCase().includes('already')) {
      throw error;
    }
  }
}

// List complaints (RLS ensures students see only their own; admins see all)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { status, category, limit = '50' } = req.query;
    let query = req.supabaseUser
      .from('complaints')
      .select('*, department:departments(id, code, name, sla_hours)')
      .order('created_at', { ascending: false })
      .limit(Math.min(100, Math.max(1, Number(limit) || 50)));

    if (status && typeof status === 'string') {
      query = query.eq('status', status);
    }
    if (category && typeof category === 'string') {
      query = query.eq('category', category);
    }

    const { data, error } = await query;
    if (error) {
      if (error.code === 'PGRST205' || String(error.message).includes('schema cache')) {
        return res.json({ complaints: [], schemaMissing: true });
      }
      throw error;
    }

    return res.json({ complaints: data || [], schemaMissing: Boolean(req.schemaMissing) });
  } catch (err) {
    return next(err);
  }
});

// Get complaint statistics for student dashboard
router.get('/stats', requireAuth, requireStudentOnly, async (req, res, next) => {
  try {
    const { data, error } = await req.supabaseUser
      .from('complaints')
      .select('id, status');

    if (error) {
      if (error.code === 'PGRST205' || String(error.message).includes('schema cache')) {
        return res.json({
          stats: { total: 0, open: 0, inProgress: 0, resolved: 0, duplicate: 0 },
          schemaMissing: true
        });
      }
      throw error;
    }
    const rows = data || [];
    const stats = {
      total: rows.length,
      open: rows.filter((r) => ['OPEN', 'PENDING APPROVAL'].includes(r.status)).length,
      inProgress: rows.filter((r) => ['ASSIGNED', 'IN PROGRESS'].includes(r.status)).length,
      resolved: rows.filter((r) => r.status === 'RESOLVED').length,
      duplicate: rows.filter((r) => r.status === 'DUPLICATE').length
    };
    return res.json({ stats });
  } catch (err) {
    return next(err);
  }
});

// Get single complaint with timeline and signed image URL
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const complaintId = req.params.id;
    if (!z.string().uuid().safeParse(complaintId).success) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }

    const { data: complaint, error } = await req.supabaseUser
      .from('complaints')
      .select('*, department:departments(id, code, name, contact_email, sla_hours)')
      .eq('id', complaintId)
      .single();

    if (error || !complaint) {
      return res.status(404).json({ error: 'Complaint not found or access denied.' });
    }

    const { data: history } = await req.supabaseUser
      .from('complaint_history')
      .select('*')
      .eq('complaint_id', complaintId)
      .order('created_at', { ascending: true });

    // Defense-in-depth: never expose private internal admin notes to students
    const visibleHistory =
      req.profile.role === 'student'
        ? (history || []).filter((h) => !h.is_internal)
        : history || [];

    let signedImageUrl = null;
    let signedAfterImageUrl = null;
    const admin = getSupabaseAdmin();
    if (complaint.image_path) {
      const { data: signed } = await admin.storage
        .from('complaint-images')
        .createSignedUrl(complaint.image_path, 3600);
      signedImageUrl = signed?.signedUrl || null;
    }
    const afterPath = complaint.after_image_path || complaint.resolution_report?.after_image_path || null;
    if (afterPath) {
      const { data: signedAfter } = await admin.storage
        .from('resolution-images')
        .createSignedUrl(afterPath, 3600);
      signedAfterImageUrl = signedAfter?.signedUrl || null;
    }
    if (!complaint.before_after_verification && complaint.resolution_report?.before_after_verification) {
      complaint.before_after_verification = complaint.resolution_report.before_after_verification;
    }
    if (!complaint.ai_image_analysis && complaint.ai_understanding?.vision_analysis) {
      complaint.ai_image_analysis = complaint.ai_understanding.vision_analysis;
    }

    let approval = null;
    if (['admin', 'super_admin'].includes(req.profile.role)) {
      const { data: ar } = await req.supabaseUser
        .from('approval_requests')
        .select('*')
        .eq('complaint_id', complaintId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      approval = ar;
    }

    return res.json({
      complaint,
      history: visibleHistory,
      signedImageUrl,
      signedAfterImageUrl,
      approval
    });
  } catch (err) {
    return next(err);
  }
});

// Submit a new complaint + optional image -> triggers Google ADK workflow + Brevo command
router.post('/', complaintSubmitLimiter, requireAuth, requireStudentOnly, upload.single('image'), async (req, res, next) => {
  try {
    const rawBody = {
      title: sanitizeText(req.body.title || ''),
      description: sanitizeText(req.body.description || ''),
      location: sanitizeText(req.body.location || ''),
      category: req.body.category,
      language: req.body.language || req.profile.preferred_language || 'en',
      idempotency_key: req.body.idempotency_key || req.headers['x-idempotency-key']
    };

    const parsed = createComplaintSchema.parse(rawBody);
    const admin = getSupabaseAdmin();

    // Deterministic submission idempotency key prevents accidental double submits
    const submissionHash = crypto
      .createHash('sha256')
      .update(`${req.user.id}|${parsed.title}|${parsed.location}|${parsed.category}|${Math.floor(Date.now() / 60000)}`)
      .digest('hex');
    const idempotencyKey = parsed.idempotency_key || `submit:${submissionHash}`;

    const { data: existingDup, error: dupErr } = await admin
      .from('complaints')
      .select('*, department:departments(id, code, name)')
      .eq('submission_idempotency_key', idempotencyKey)
      .maybeSingle();

    if (dupErr && (dupErr.code === 'PGRST205' || String(dupErr.message).includes('schema cache'))) {
      return res.status(503).json({
        error: 'Database tables are not created yet. Run supabase/SETUP_ALL_IN_ONE.sql in your Supabase SQL Editor first.'
      });
    }

    if (existingDup) {
      return res.status(200).json({
        complaint: existingDup,
        deduplicatedSubmission: true
      });
    }

    // Validate and convert optional uploaded image to WebP in private storage
    let imagePath = null;
    if (req.file) {
      let webpBuffer;
      try {
        webpBuffer = await sharp(req.file.buffer)
          .rotate()
          .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
      } catch {
        return res.status(400).json({ error: 'Uploaded file is not a valid image.' });
      }

      await ensureComplaintImagesBucket(admin);
      imagePath = `${req.user.id}/${uuidv4()}.webp`;
      const { error: uploadErr } = await admin.storage
        .from('complaint-images')
        .upload(imagePath, webpBuffer, {
          contentType: 'image/webp',
          upsert: false
        });

      if (uploadErr) {
        throw uploadErr;
      }
    }

    // Insert complaint using user-scoped client (enforces RLS)
    const { data: created, error: insertErr } = await req.supabaseUser
      .from('complaints')
      .insert({
        student_id: req.user.id,
        title: parsed.title,
        description: parsed.description,
        location: parsed.location,
        category: parsed.category,
        language: parsed.language,
        image_path: imagePath,
        status: 'OPEN',
        workflow_status: 'QUEUED',
        submission_idempotency_key: idempotencyKey
      })
      .select()
      .single();

    if (insertErr) throw insertErr;

    // Write initial complaint_history entry
    await admin.from('complaint_history').insert({
      complaint_id: created.id,
      actor_id: req.user.id,
      actor_role: 'student',
      event_type: 'COMPLAINT_SUBMITTED',
      from_status: null,
      to_status: 'OPEN',
      note: 'Complaint submitted by student and queued for Google ADK orchestration.'
    });

    // Enqueue durable workflow job in Supabase
    const jobKey = `start:${created.id}`;
    await admin.from('workflow_jobs').insert({
      complaint_id: created.id,
      job_type: 'START_WORKFLOW',
      status: 'PENDING',
      idempotency_key: jobKey,
      payload: { complaint_id: created.id, submitted_by: req.user.id }
    });

    // Trigger notification command asynchronously (non-blocking for response)
    dispatchNotificationCommand({
      commandName: 'notify.complaint_submitted',
      payload: { complaint_id: created.id },
      callerRole: 'system',
      callerId: req.user.id,
      idempotencyKey: `notify.complaint_submitted:${created.id}`
    }).catch((err) => {
      console.error('[Brevo] Failed complaint_submitted notification:', err.message);
    });

    // Trigger Google ADK graph workflow asynchronously (never hold HTTP request for approval)
    startAdkComplaintWorkflow({
      complaintId: created.id,
      idempotencyKey: jobKey
    }).catch((err) => {
      console.error('[ADK] Failed to start workflow immediately (durable job remains queued):', err.message);
    });

    return res.status(201).json({ complaint: created });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Validation failed.', details: err.errors });
    }
    return next(err);
  }
});

// Withdraw own open/pending complaint
router.post('/:id/withdraw', requireAuth, requireStudentOnly, async (req, res, next) => {
  try {
    const complaintId = req.params.id;
    if (!z.string().uuid().safeParse(complaintId).success) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }

    const { data: existing, error: fetchErr } = await req.supabaseUser
      .from('complaints')
      .select('id, status, student_id')
      .eq('id', complaintId)
      .single();

    if (fetchErr || !existing) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    if (existing.student_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only withdraw your own complaints.' });
    }

    if (!['OPEN', 'PENDING APPROVAL'].includes(existing.status)) {
      return res.status(400).json({ error: `Complaints in status ${existing.status} cannot be withdrawn.` });
    }

    const { data: updated, error: updErr } = await req.supabaseUser
      .from('complaints')
      .update({
        status: 'WITHDRAWN',
        next_follow_up_at: null
      })
      .eq('id', complaintId)
      .select()
      .single();

    if (updErr) throw updErr;

    const admin = getSupabaseAdmin();
    await admin.from('complaint_history').insert({
      complaint_id: complaintId,
      actor_id: req.user.id,
      actor_role: 'student',
      event_type: 'COMPLAINT_WITHDRAWN',
      from_status: existing.status,
      to_status: 'WITHDRAWN',
      note: 'Withdrawn by student; follow-up checks stopped.'
    });

    return res.json({ complaint: updated });
  } catch (err) {
    return next(err);
  }
});

// Student confirms whether resolved issue is actually fixed (or reopens it)
router.post('/:id/confirm-resolution', requireAuth, requireStudentOnly, async (req, res, next) => {
  try {
    const complaintId = req.params.id;
    if (!z.string().uuid().safeParse(complaintId).success) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }
    const { confirmed, feedback } = z
      .object({
        confirmed: z.boolean(),
        feedback: z.string().trim().max(1000).optional().default('')
      })
      .parse(req.body || {});

    const admin = getSupabaseAdmin();
    const { data: existing, error: fetchErr } = await admin
      .from('complaints')
      .select('*')
      .eq('id', complaintId)
      .single();

    if (fetchErr || !existing) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }
    if (existing.student_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only confirm resolution of your own complaint.' });
    }
    if (existing.status !== 'RESOLVED') {
      return res.status(400).json({ error: 'Only RESOLVED complaints can be confirmed or reopened by the student.' });
    }

    const updates = confirmed
      ? {
          student_confirmed_resolved: true,
          student_feedback: feedback || 'Confirmed resolved by student.',
          student_confirmed_at: new Date().toISOString()
        }
      : {
          status: 'REOPENED',
          student_confirmed_resolved: false,
          student_feedback: feedback || 'Issue persists; reopened by student.',
          student_confirmed_at: new Date().toISOString(),
          reopened_count: (existing.reopened_count || 0) + 1,
          next_follow_up_at: new Date(Date.now() + 12 * 3600 * 1000).toISOString()
        };

    const { data: updated, error: updErr } = await admin
      .from('complaints')
      .update(updates)
      .eq('id', complaintId)
      .select('*, department:departments(id, code, name, sla_hours)')
      .single();

    if (updErr) throw updErr;

    await admin.from('complaint_history').insert({
      complaint_id: complaintId,
      actor_id: req.user.id,
      actor_role: 'student',
      event_type: confirmed ? 'STUDENT_CONFIRMED_RESOLVED' : 'COMPLAINT_REOPENED_BY_STUDENT',
      from_status: 'RESOLVED',
      to_status: confirmed ? 'RESOLVED' : 'REOPENED',
      note: feedback || (confirmed ? 'Student confirmed the issue is fixed.' : 'Student reported issue not fixed and reopened ticket.'),
      is_internal: false
    });

    if (!confirmed) {
      dispatchNotificationCommand({
        commandName: 'notify.complaint_reopened',
        payload: {
          complaint_id: complaintId,
          note: feedback || 'Student reported the issue is not resolved.'
        },
        callerRole: 'system',
        callerId: req.user.id,
        idempotencyKey: `notify.complaint_reopened:${complaintId}:${updates.reopened_count}`
      }).catch((e) => console.error('[Brevo] complaint_reopened error:', e.message));
    }

    return res.json({ complaint: updated });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid confirmation payload.' });
    }
    return next(err);
  }
});

export default router;

import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import crypto from 'crypto';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin, requireAuth, requireStudentOnly } from '../middleware/auth.js';
import { aiAnalysisLimiter, complaintSubmitLimiter } from '../middleware/rateLimit.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import {
  analyzeCampusIssueImage,
  draftAdminResolutionReport,
  generateCommandCenterInsights,
  verifyBeforeAfterResolution
} from '../services/geminiService.js';
import { startAdkComplaintWorkflow } from '../services/adkClient.js';
import { dispatchNotificationCommand } from '../services/brevo/commandService.js';
import { handleComplaintStatusTransition } from '../services/workflowAutomation.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.mimetype.toLowerCase())) {
      return cb(new Error('Only JPG, JPEG, PNG, and WebP images are supported.'));
    }
    return cb(null, true);
  }
});

async function ensureBucket(admin, bucketName) {
  const { data: buckets } = await admin.storage.listBuckets();
  if (!(buckets || []).some((b) => b.name === bucketName)) {
    const { error } = await admin.storage.createBucket(bucketName, {
      public: false,
      fileSizeLimit: 5242880,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp']
    });
    if (error && !String(error.message).toLowerCase().includes('already')) {
      throw error;
    }
  }
}

function isMissingSchemaError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return err?.code === 'PGRST204' || err?.code === 'PGRST205' || err?.code === '42703' || msg.includes('schema cache') || msg.includes('does not exist');
}

async function normalizeToWebp(buffer) {
  return sharp(buffer)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

// =========================================================
// MODULE 2: Gemini Campus AI Problem Photo Analysis
// =========================================================
router.post('/analyze-image', aiAnalysisLimiter, requireAuth, upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a campus issue photograph (JPG, PNG, or WebP).' });
    }

    let webpBuffer;
    try {
      webpBuffer = await normalizeToWebp(req.file.buffer);
    } catch {
      return res.status(400).json({ error: 'Uploaded file is corrupted or not a valid image.' });
    }

    const admin = getSupabaseAdmin();
    await ensureBucket(admin, 'complaint-images');

    const imagePath = `${req.user.id}/ai-${uuidv4()}.webp`;
    const { error: uploadErr } = await admin.storage
      .from('complaint-images')
      .upload(imagePath, webpBuffer, { contentType: 'image/webp', upsert: false });

    if (uploadErr) throw uploadErr;

    const { data: departments } = await admin
      .from('departments')
      .select('id, code, name, categories, is_available, sla_hours')
      .order('name');

    const description = String(req.body.description || '').trim().slice(0, 2000);
    const location = String(req.body.location || '').trim().slice(0, 180);
    const selectedCategory = String(req.body.category || '').trim().slice(0, 60);

    const analysis = await analyzeCampusIssueImage({
      imageBuffer: webpBuffer,
      mimeType: 'image/webp',
      description,
      location,
      selectedCategory,
      departments: departments || []
    });

    const { data: signed } = await admin.storage
      .from('complaint-images')
      .createSignedUrl(imagePath, 3600);

    let analysisId = null;
    try {
      const { data: saved } = await admin
        .from('ai_image_analyses')
        .insert({
          user_id: req.user.id,
          image_path: imagePath,
          user_description: description || null,
          campus_location: location || null,
          selected_category: selectedCategory || null,
          model_used: analysis.model_used,
          validation_status: analysis.validation_status,
          severity: analysis.severity,
          priority: analysis.priority,
          recommended_department: analysis.recommended_department,
          analysis_json: analysis
        })
        .select('id')
        .maybeSingle();
      analysisId = saved?.id || null;
    } catch {
      // Gracefully continue if migration 005 hasn't been applied yet
    }

    return res.json({
      analysisId,
      imagePath,
      signedImageUrl: signed?.signedUrl || null,
      analysis
    });
  } catch (err) {
    return next(err);
  }
});

// =========================================================
// MODULE 3: Create Complaint from Confirmed AI Analysis
// =========================================================
const fromAnalysisSchema = z.object({
  confirmed: z.literal(true, { errorMap: () => ({ message: 'Explicit student confirmation is required before creating a complaint.' }) }),
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(160),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(4000),
  location: z.string().trim().min(2, 'Campus location is required').max(180),
  category: z.enum(['Electricity', 'Water', 'Wi-Fi', 'Computer', 'Projector', 'Cleanliness', 'Hostel', 'Infrastructure', 'Other']),
  language: z.enum(['en', 'hi', 'or']).default('en'),
  recommended_priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'Low', 'Medium', 'High', 'Urgent']).optional(),
  recommended_department: z.string().trim().max(120).optional(),
  image_path: z.string().trim().max(400).nullable().optional(),
  analysis_id: z.string().uuid().nullable().optional(),
  ai_analysis: z.record(z.any()).optional()
});

function normalizePriority(raw) {
  const upper = String(raw || 'MEDIUM').toUpperCase();
  if (upper === 'URGENT') return 'HIGH';
  if (['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(upper)) return upper;
  return 'MEDIUM';
}

router.post('/complaints/from-analysis', complaintSubmitLimiter, requireAuth, requireStudentOnly, async (req, res, next) => {
  try {
    const parsed = fromAnalysisSchema.parse(req.body);
    const admin = getSupabaseAdmin();

    // Prevent using another user's private storage path
    if (parsed.image_path && !parsed.image_path.startsWith(`${req.user.id}/`)) {
      return res.status(403).json({ error: 'Invalid image reference for this account.' });
    }

    const idempotencyKey = parsed.analysis_id
      ? `ai-submit:${parsed.analysis_id}`
      : `ai-submit:${crypto.createHash('sha256').update(`${req.user.id}|${parsed.title}|${parsed.location}|${Math.floor(Date.now() / 60000)}`).digest('hex')}`;

    const { data: existingDup } = await admin
      .from('complaints')
      .select('*, department:departments(id, code, name)')
      .eq('submission_idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingDup) {
      return res.status(200).json({ complaint: existingDup, deduplicatedSubmission: true });
    }

    const urgency = normalizePriority(parsed.recommended_priority);
    const baseInsert = {
      student_id: req.user.id,
      title: parsed.title,
      description: parsed.description,
      location: parsed.location,
      category: parsed.category,
      language: parsed.language,
      image_path: parsed.image_path || null,
      urgency,
      status: 'OPEN',
      workflow_status: 'QUEUED',
      submission_idempotency_key: idempotencyKey,
      ai_summary: parsed.ai_analysis?.ai_observation || null,
      ai_understanding: parsed.ai_analysis ? { vision_analysis: parsed.ai_analysis } : null
    };

    let { data: created, error: insErr } = await req.supabaseUser
      .from('complaints')
      .insert({ ...baseInsert, ai_image_analysis: parsed.ai_analysis || null })
      .select()
      .single();

    if (insErr && isMissingSchemaError(insErr)) {
      const retry = await req.supabaseUser.from('complaints').insert(baseInsert).select().single();
      created = retry.data;
      insErr = retry.error;
    }

    if (insErr) throw insErr;

    if (parsed.analysis_id) {
      try {
        await admin
          .from('ai_image_analyses')
          .update({ complaint_id: created.id })
          .eq('id', parsed.analysis_id)
          .eq('user_id', req.user.id);
      } catch {
        // ignore if migration 005 not applied
      }
    }

    await admin.from('complaint_history').insert({
      complaint_id: created.id,
      actor_id: req.user.id,
      actor_role: 'student',
      event_type: 'COMPLAINT_CREATED_FROM_AI',
      to_status: 'OPEN',
      note: `Student reviewed Campus AI analysis (${parsed.ai_analysis?.validation_status || 'Reviewed'}) and confirmed complaint creation.`,
      is_internal: false,
      metadata: {
        analysis_id: parsed.analysis_id || null,
        recommended_department: parsed.recommended_department || null
      }
    });

    dispatchNotificationCommand({
      commandName: 'notify.complaint_submitted',
      payload: { complaint_id: created.id },
      callerRole: 'system',
      callerId: 'complaint-ai-intake',
      idempotencyKey: `notify.complaint_submitted:${created.id}`
    }).catch((e) => console.error('[Brevo] AI complaint submit notification error:', e.message));

    await admin.from('workflow_jobs').insert({
      complaint_id: created.id,
      job_type: 'START_WORKFLOW',
      status: 'PENDING',
      idempotency_key: `start:${created.id}`,
      payload: { complaint_id: created.id }
    });

    startAdkComplaintWorkflow({
      complaintId: created.id,
      idempotencyKey: `adk:start:${created.id}`
    }).catch((e) => console.error('[ADK] Start after AI create failed:', e.message));

    return res.status(201).json({ complaint: created });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid complaint payload.' });
    }
    return next(err);
  }
});

// =========================================================
// MODULE 4: Admin AI Command Center & Recommendations
// =========================================================
router.get('/admin/command-center', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    const forceRefresh = req.query.refresh === 'true';

    const [{ data: complaints, error: cErr }, { data: departments, error: dErr }] = await Promise.all([
      admin
        .from('complaints')
        .select('id, ticket_number, title, description, location, category, urgency, status, assigned_department_id, created_at, resolved_at, ai_summary')
        .order('created_at', { ascending: false })
        .limit(250),
      admin.from('departments').select('id, code, name, is_available, sla_hours, active_ticket_count')
    ]);

    if (cErr) throw cErr;
    if (dErr) throw dErr;

    const rows = complaints || [];
    const depts = departments || [];

    // Deterministic Campus Hotspot Analysis (real PostgreSQL aggregation)
    const hotspotMap = new Map();
    for (const c of rows) {
      const locKey = String(c.location || 'Campus').trim();
      const catKey = c.category || 'Other';
      const composite = `${locKey.toLowerCase()}||${catKey}`;
      if (!hotspotMap.has(composite)) {
        hotspotMap.set(composite, {
          location: locKey,
          category: catKey,
          total: 0,
          active: 0,
          urgent: 0,
          ticketNumbers: [],
          complaintIds: []
        });
      }
      const entry = hotspotMap.get(composite);
      entry.total += 1;
      if (!['RESOLVED', 'REJECTED', 'DUPLICATE', 'WITHDRAWN'].includes(c.status)) entry.active += 1;
      if (['HIGH', 'CRITICAL'].includes(c.urgency)) entry.urgent += 1;
      if (entry.ticketNumbers.length < 6) entry.ticketNumbers.push(c.ticket_number);
      if (entry.complaintIds.length < 10) entry.complaintIds.push(c.id);
    }

    const hotspots = [...hotspotMap.values()]
      .sort((a, b) => b.active - a.active || b.total - a.total)
      .slice(0, 12);

    const repeatedClusters = hotspots.filter((h) => h.total >= 2);

    let savedRecommendations = [];
    const { data: recRows, error: recErr } = await admin
      .from('ai_recommendations')
      .select('*, department:departments(id, code, name)')
      .order('created_at', { ascending: false })
      .limit(50);

    if (!recErr && recRows) {
      savedRecommendations = recRows;
    }

    let geminiInsights = null;
    if (forceRefresh && rows.length > 0) {
      geminiInsights = await generateCommandCenterInsights({ complaints: rows, departments: depts }).catch(() => null);
      if (geminiInsights?.recommendations?.length && !recErr) {
        const deptByCode = new Map(depts.map((d) => [d.code, d.id]));
        const validComplaintIds = new Set(rows.map((r) => r.id));
        const toInsert = geminiInsights.recommendations.slice(0, 6).map((r) => ({
          recommendation_type: ['SIMILAR_CLUSTER', 'HOTSPOT_ALERT', 'DEPARTMENT_ROUTING', 'PRIORITY_ESCALATION', 'PREVENTIVE_MAINTENANCE'].includes(r.recommendation_type)
            ? r.recommendation_type
            : 'HOTSPOT_ALERT',
          title: String(r.title || 'AI Operational Insight').slice(0, 160),
          summary: String(r.summary || ''),
          recommended_department_id: r.recommended_department_code ? deptByCode.get(r.recommended_department_code) || null : null,
          recommended_priority: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(r.recommended_priority) ? r.recommended_priority : null,
          hotspot_location: r.hotspot_location || null,
          related_complaint_ids: Array.isArray(r.related_complaint_ids)
            ? r.related_complaint_ids.filter((id) => validComplaintIds.has(id))
            : [],
          complaint_id: Array.isArray(r.related_complaint_ids)
            ? r.related_complaint_ids.find((id) => validComplaintIds.has(id)) || null
            : null,
          status: 'PENDING',
          metadata: { model_used: geminiInsights.model_used }
        }));

        if (toInsert.length > 0) {
          const { data: insertedRecs } = await admin
            .from('ai_recommendations')
            .insert(toInsert)
            .select('*, department:departments(id, code, name)');
          if (insertedRecs) {
            savedRecommendations = [...insertedRecs, ...savedRecommendations].slice(0, 50);
          }
        }
      }
    }

    // Also include automatic cluster suggestions derived deterministically if savedRecommendations is empty
    const dynamicClusterSuggestions = repeatedClusters.map((h) => ({
      id: `cluster-${h.location}-${h.category}`,
      synthetic: true,
      recommendation_type: 'SIMILAR_CLUSTER',
      title: `${h.total} ${h.category} complaints reported near ${h.location}`,
      summary: `${h.total} complaints (${h.active} currently active: ${h.ticketNumbers.join(', ')}) share the same location and category. Consider inspecting the shared infrastructure instead of resolving each ticket individually.`,
      hotspot_location: h.location,
      related_complaint_ids: h.complaintIds,
      status: 'PENDING'
    }));

    return res.json({
      executiveSummary:
        geminiInsights?.executive_summary ||
        `Monitoring ${rows.length} total complaints across ${hotspots.length} campus locations (${repeatedClusters.length} repeated-issue clusters detected).`,
      suggestedSolutions: geminiInsights?.suggested_solutions || [],
      hotspots,
      repeatedClusters,
      recommendations: savedRecommendations.length > 0 ? savedRecommendations : dynamicClusterSuggestions,
      priorityBreakdown: {
        CRITICAL: rows.filter((c) => c.urgency === 'CRITICAL' && c.status !== 'RESOLVED').length,
        HIGH: rows.filter((c) => c.urgency === 'HIGH' && c.status !== 'RESOLVED').length,
        MEDIUM: rows.filter((c) => c.urgency === 'MEDIUM' && c.status !== 'RESOLVED').length,
        LOW: rows.filter((c) => c.urgency === 'LOW' && c.status !== 'RESOLVED').length
      }
    });
  } catch (err) {
    return next(err);
  }
});

const recommendationDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'DISMISSED']),
  decision_note: z.string().trim().max(600).optional(),
  apply_routing: z.boolean().optional().default(false)
});

router.post('/admin/recommendations/:id/decision', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const recId = req.params.id;
    if (!z.string().uuid().safeParse(recId).success) {
      return res.status(400).json({ error: 'Invalid recommendation ID.' });
    }
    const parsed = recommendationDecisionSchema.parse(req.body);
    const admin = getSupabaseAdmin();

    const { data: rec, error: fetchErr } = await admin
      .from('ai_recommendations')
      .update({
        status: parsed.decision,
        reviewed_by: req.user.id,
        reviewed_at: new Date().toISOString(),
        decision_note: parsed.decision_note || null
      })
      .eq('id', recId)
      .select()
      .single();

    if (fetchErr || !rec) {
      return res.status(404).json({ error: 'Recommendation not found.' });
    }

    if (parsed.decision === 'APPROVED' && parsed.apply_routing && rec.complaint_id) {
      const updateFields = {};
      if (rec.recommended_department_id) updateFields.assigned_department_id = rec.recommended_department_id;
      if (rec.recommended_priority) updateFields.urgency = rec.recommended_priority;
      if (Object.keys(updateFields).length > 0) {
        await admin.from('complaints').update(updateFields).eq('id', rec.complaint_id);
        await admin.from('complaint_history').insert({
          complaint_id: rec.complaint_id,
          actor_id: req.user.id,
          actor_role: 'admin',
          event_type: 'AI_RECOMMENDATION_APPROVED',
          note: parsed.decision_note || `Administrator approved AI recommendation: ${rec.title}`,
          is_internal: false
        });
      }
    }

    return res.json({ recommendation: rec });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid decision payload.' });
    }
    return next(err);
  }
});

// =========================================================
// MODULE 5: Resolution After-Image Upload & Gemini Visual Verification
// =========================================================
router.post('/admin/complaints/:id/resolution-verify', aiAnalysisLimiter, requireAuth, requireAdmin, upload.single('after_image'), async (req, res, next) => {
  try {
    const complaintId = req.params.id;
    if (!z.string().uuid().safeParse(complaintId).success) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload the maintenance completion (After) photograph.' });
    }

    const admin = getSupabaseAdmin();
    const { data: complaint, error: cErr } = await admin
      .from('complaints')
      .select('*')
      .eq('id', complaintId)
      .single();

    if (cErr || !complaint) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    let afterBuffer;
    try {
      afterBuffer = await normalizeToWebp(req.file.buffer);
    } catch {
      return res.status(400).json({ error: 'Uploaded completion file is not a valid image.' });
    }

    await ensureBucket(admin, 'resolution-images');
    const afterImagePath = `${complaintId}/after-${uuidv4()}.webp`;
    const { error: upErr } = await admin.storage
      .from('resolution-images')
      .upload(afterImagePath, afterBuffer, { contentType: 'image/webp', upsert: false });

    if (upErr) throw upErr;

    // Fetch Before image buffer if available for Gemini side-by-side comparison
    let beforeBuffer = null;
    if (complaint.image_path) {
      const { data: beforeBlob } = await admin.storage.from('complaint-images').download(complaint.image_path);
      if (beforeBlob) {
        beforeBuffer = Buffer.from(await beforeBlob.arrayBuffer());
      }
    }

    const resolutionDescription = String(req.body.resolution_description || complaint.resolution_notes || '').trim();
    const runGeminiCompare = req.body.skip_ai !== 'true';
    let verification = null;

    if (runGeminiCompare) {
      verification = await verifyBeforeAfterResolution({
        beforeBuffer,
        beforeMime: 'image/webp',
        afterBuffer,
        afterMime: 'image/webp',
        complaint,
        resolutionDescription
      }).catch((err) => ({
        outcome: 'Insufficient Visual Evidence',
        summary: `Automated visual comparison unavailable (${err.message}). Administrator visual review required.`,
        remaining_risks: [],
        requires_admin_approval: true,
        verified_at: new Date().toISOString()
      }));
    }

    const shouldMarkResolved = req.body.mark_resolved === 'true' || req.body.mark_resolved === true;
    const nowIso = new Date().toISOString();
    const corePatch = {
      resolution_notes: resolutionDescription || complaint.resolution_notes,
      resolution_report: {
        ...(complaint.resolution_report || {}),
        after_image_path: afterImagePath,
        after_image_uploaded_at: nowIso,
        before_after_verification: verification
      }
    };
    const extendedPatch = {
      ...corePatch,
      after_image_path: afterImagePath,
      after_image_uploaded_at: nowIso,
      after_image_uploaded_by: req.user.id,
      before_after_verification: verification
    };

    if (shouldMarkResolved) {
      corePatch.status = 'RESOLVED';
      corePatch.resolved_at = nowIso;
      corePatch.next_follow_up_at = null;
      corePatch.overdue_escalated = false;
      extendedPatch.status = 'RESOLVED';
      extendedPatch.resolved_at = nowIso;
      extendedPatch.next_follow_up_at = null;
      extendedPatch.overdue_escalated = false;
    }

    let { data: updated, error: updErr } = await admin
      .from('complaints')
      .update(extendedPatch)
      .eq('id', complaintId)
      .select('*, department:departments(id, code, name, sla_hours)')
      .single();

    if (updErr && isMissingSchemaError(updErr)) {
      const retry = await admin
        .from('complaints')
        .update(corePatch)
        .eq('id', complaintId)
        .select('*, department:departments(id, code, name, sla_hours)')
        .single();
      updated = retry.data;
      updErr = retry.error;
    }

    if (updErr) throw updErr;

    await admin.from('complaint_history').insert({
      complaint_id: complaintId,
      actor_id: req.user.id,
      actor_role: 'admin',
      event_type: shouldMarkResolved ? 'RESOLUTION_VERIFIED_AND_RESOLVED' : 'RESOLUTION_EVIDENCE_UPLOADED',
      from_status: complaint.status,
      to_status: updated.status,
      note: `${resolutionDescription || 'Resolution completion image uploaded.'}${verification ? ` [AI Suggested Check: ${verification.outcome}]` : ''}`,
      is_internal: false
    });

    let workflowAutomation = null;
    if (shouldMarkResolved && complaint.status !== 'RESOLVED') {
      workflowAutomation = await handleComplaintStatusTransition({
        complaintId,
        previousStatus: complaint.status,
        nextStatus: 'RESOLVED',
        actorId: req.user.id,
        actorRole: req.profile.role,
        resolutionSummary: resolutionDescription
      }).catch((e) => ({ error: e.message }));
    }

    const { data: signedAfter } = await admin.storage
      .from('resolution-images')
      .createSignedUrl(afterImagePath, 3600);

    return res.json({
      complaint: updated,
      verification,
      signedAfterImageUrl: signedAfter?.signedUrl || null,
      workflowAutomation
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/admin/complaints/:id/resolution-report', aiAnalysisLimiter, requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const complaintId = req.params.id;
    if (!z.string().uuid().safeParse(complaintId).success) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }
    const admin = getSupabaseAdmin();
    const { data: complaint, error } = await admin.from('complaints').select('*').eq('id', complaintId).single();
    if (error || !complaint) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }
    const draft = await draftAdminResolutionReport({
      complaint,
      resolutionNotes: String(req.body?.resolution_notes || '')
    });
    return res.json({ draft });
  } catch (err) {
    return next(err);
  }
});

export default router;

import express from 'express';
import { z } from 'zod';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import { dispatchNotificationCommand, retryNotificationById } from '../services/brevo/commandService.js';
import { resumeAdkComplaintWorkflow } from '../services/adkClient.js';
import { handleComplaintStatusTransition } from '../services/workflowAutomation.js';

const router = express.Router();

router.use(requireAuth, requireAdmin);

const ALL_STATUSES = [
  'OPEN',
  'PENDING APPROVAL',
  'UNDER INVESTIGATION',
  'ASSIGNED',
  'IN PROGRESS',
  'INFO_REQUESTED',
  'RESOLVED',
  'REOPENED',
  'DUPLICATE',
  'REJECTED'
];

const approvalDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED', 'MODIFIED']),
  reason: z.string().trim().max(500).optional(),
  approved_department_id: z.string().uuid().optional(),
  approved_priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional()
});

const statusUpdateSchema = z.object({
  status: z.enum(ALL_STATUSES).optional(),
  urgency: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  assigned_department_id: z.string().uuid().nullable().optional(),
  assigned_staff_name: z.string().trim().max(120).nullable().optional(),
  assigned_staff_email: z.string().trim().email().nullable().or(z.literal('')).optional(),
  duplicate_of_id: z.string().uuid().nullable().optional(),
  resolution_notes: z.string().trim().max(2500).optional(),
  resolution_report: z
    .object({
      root_cause: z.string().trim().max(1000).optional(),
      actions_taken: z.string().trim().max(1500).optional(),
      preventive_measures: z.string().trim().max(1000).optional()
    })
    .optional(),
  reason: z.string().trim().max(1000).optional()
});

const progressUpdateSchema = z.object({
  note: z.string().trim().min(2, 'Update note is required').max(2000),
  is_internal: z.boolean().default(false),
  request_info: z.boolean().default(false)
});

const departmentSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  contact_email: z.string().email().optional(),
  categories: z.array(z.string()).default([]),
  is_available: z.boolean().default(true),
  availability_notes: z.string().trim().max(300).optional(),
  max_concurrent_tickets: z.number().int().min(1).max(500).default(25),
  sla_hours: z.number().int().min(1).max(720).default(24)
});

function computeAverageResolutionHours(rows) {
  const resolved = rows.filter((c) => c.status === 'RESOLVED' && c.resolved_at && c.created_at);
  if (resolved.length === 0) return null;
  const totalMs = resolved.reduce((acc, c) => {
    const diff = new Date(c.resolved_at).getTime() - new Date(c.created_at).getTime();
    return acc + Math.max(0, diff);
  }, 0);
  return Number((totalMs / resolved.length / 3600000).toFixed(1));
}

// Admin Overview Analytics (real live aggregates from Supabase)
router.get('/overview', async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();

    const [
      { data: complaints, error: cErr },
      { data: approvals, error: aErr },
      { data: departments, error: dErr },
      { data: recentHistory, error: hErr }
    ] = await Promise.all([
      admin
        .from('complaints')
        .select('*')
        .order('created_at', { ascending: false }),
      admin.from('approval_requests').select('id, status'),
      admin.from('departments').select('*').order('name', { ascending: true }),
      admin
        .from('complaint_history')
        .select('*, complaint:complaints(ticket_number, title)')
        .order('created_at', { ascending: false })
        .limit(20)
    ]);

    if (cErr) throw cErr;
    if (aErr) throw aErr;
    if (dErr) throw dErr;
    if (hErr) throw hErr;

    const rows = complaints || [];
    const approvalRows = approvals || [];
    const pendingApprovals = approvalRows.filter((a) => a.status === 'PENDING');
    const approvedApprovals = approvalRows.filter((a) => ['APPROVED', 'MODIFIED'].includes(a.status));
    const depts = departments || [];

    const departmentAnalytics = depts.map((dept) => {
      const deptComplaints = rows.filter((c) => c.assigned_department_id === dept.id);
      return {
        id: dept.id,
        code: dept.code,
        name: dept.name,
        is_available: dept.is_available,
        sla_hours: dept.sla_hours,
        total: deptComplaints.length,
        active: deptComplaints.filter((c) => ['ASSIGNED', 'IN PROGRESS', 'REOPENED'].includes(c.status)).length,
        resolved: deptComplaints.filter((c) => c.status === 'RESOLVED').length,
        avgResolutionHours: computeAverageResolutionHours(deptComplaints)
      };
    });

    const urgentComplaints = rows
      .filter((c) => ['HIGH', 'CRITICAL'].includes(c.urgency) && !['RESOLVED', 'REJECTED', 'DUPLICATE', 'WITHDRAWN'].includes(c.status))
      .slice(0, 12);

    return res.json({
      metrics: {
        totalComplaints: rows.length,
        newPendingComplaints: rows.filter((c) => ['OPEN', 'PENDING APPROVAL'].includes(c.status)).length,
        pendingApprovals: pendingApprovals.length,
        approvedCount: approvedApprovals.length,
        openTickets: rows.filter((c) => c.status === 'OPEN').length,
        underInvestigation: rows.filter((c) => c.status === 'UNDER INVESTIGATION').length,
        assignedTickets: rows.filter((c) => c.status === 'ASSIGNED').length,
        inProgressTickets: rows.filter((c) => c.status === 'IN PROGRESS').length,
        infoRequestedTickets: rows.filter((c) => c.status === 'INFO_REQUESTED').length,
        resolvedTickets: rows.filter((c) => c.status === 'RESOLVED').length,
        reopenedTickets: rows.filter((c) => c.status === 'REOPENED').length,
        urgentCount: urgentComplaints.length,
        criticalCount: rows.filter((c) => c.urgency === 'CRITICAL' && c.status !== 'RESOLVED').length,
        averageResolutionHours: computeAverageResolutionHours(rows)
      },
      departmentAnalytics,
      urgentComplaints,
      recentActivities: recentHistory || []
    });
  } catch (err) {
    return next(err);
  }
});

// All Student Complaints with Student Details & Search/Filters
router.get('/complaints', async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    const { status, category, urgency, department_id, search } = req.query;

    let query = admin
      .from('complaints')
      .select(`
        *,
        student:profiles!complaints_student_id_fkey(id, full_name, email, student_roll_number, department_or_hostel, phone, preferred_language),
        department:departments(id, code, name, sla_hours, is_available)
      `)
      .order('created_at', { ascending: false })
      .limit(200);

    if (status && status !== 'ALL') query = query.eq('status', status);
    if (category && category !== 'ALL') query = query.eq('category', category);
    if (urgency && urgency !== 'ALL') query = query.eq('urgency', urgency);
    if (department_id && department_id !== 'ALL' && z.string().uuid().safeParse(department_id).success) {
      query = query.eq('assigned_department_id', department_id);
    }

    const { data, error } = await query;
    if (error) throw error;

    let rows = data || [];
    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        (c) =>
          c.ticket_number?.toLowerCase().includes(q) ||
          c.title?.toLowerCase().includes(q) ||
          c.location?.toLowerCase().includes(q) ||
          c.student?.full_name?.toLowerCase().includes(q) ||
          c.student?.email?.toLowerCase().includes(q)
      );
    }

    return res.json({ complaints: rows });
  } catch (err) {
    return next(err);
  }
});

// Single Complaint Full Admin View (includes private internal notes, ADK logs, approval, signed image)
router.get('/complaints/:id', async (req, res, next) => {
  try {
    const complaintId = req.params.id;
    if (!z.string().uuid().safeParse(complaintId).success) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }
    const admin = getSupabaseAdmin();

    const [{ data: complaint, error: cErr }, { data: history }, { data: logs }, { data: approval }] = await Promise.all([
      admin
        .from('complaints')
        .select(`
          *,
          student:profiles!complaints_student_id_fkey(id, full_name, email, student_roll_number, department_or_hostel, phone, preferred_language),
          department:departments(id, code, name, contact_email, sla_hours)
        `)
        .eq('id', complaintId)
        .single(),
      admin.from('complaint_history').select('*').eq('complaint_id', complaintId).order('created_at', { ascending: true }),
      admin.from('agent_logs').select('*').eq('complaint_id', complaintId).order('started_at', { ascending: true }),
      admin.from('approval_requests').select('*').eq('complaint_id', complaintId).order('created_at', { ascending: false }).limit(1).maybeSingle()
    ]);

    if (cErr || !complaint) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    let signedImageUrl = null;
    let signedAfterImageUrl = null;
    if (complaint.image_path) {
      const { data: signed } = await admin.storage.from('complaint-images').createSignedUrl(complaint.image_path, 3600);
      signedImageUrl = signed?.signedUrl || null;
    }
    const afterPath = complaint.after_image_path || complaint.resolution_report?.after_image_path || null;
    if (afterPath) {
      const { data: signedAfter } = await admin.storage.from('resolution-images').createSignedUrl(afterPath, 3600);
      signedAfterImageUrl = signedAfter?.signedUrl || null;
    }
    if (!complaint.before_after_verification && complaint.resolution_report?.before_after_verification) {
      complaint.before_after_verification = complaint.resolution_report.before_after_verification;
    }
    if (!complaint.ai_image_analysis && complaint.ai_understanding?.vision_analysis) {
      complaint.ai_image_analysis = complaint.ai_understanding.vision_analysis;
    }

    return res.json({
      complaint,
      history: history || [],
      agentLogs: logs || [],
      approval: approval || null,
      signedImageUrl,
      signedAfterImageUrl
    });
  } catch (err) {
    return next(err);
  }
});

// List approval requests with complaint + proposed department details
router.get('/approvals', async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    const status = typeof req.query.status === 'string' ? req.query.status : 'PENDING';
    let query = admin
      .from('approval_requests')
      .select(`
        *,
        complaint:complaints(id, ticket_number, title, description, location, category, language, urgency, status, ai_summary, ai_understanding, ai_investigation, ai_priority_assessment, ai_resolution_plan, created_at),
        proposed_department:departments!approval_requests_proposed_department_id_fkey(id, code, name, is_available, sla_hours),
        alternative_department:departments!approval_requests_alternative_department_id_fkey(id, code, name, is_available)
      `)
      .order('created_at', { ascending: false })
      .limit(100);

    if (status !== 'ALL') {
      query = query.eq('status', status);
    }

    const { data, error } = await query;
    if (error) throw error;
    return res.json({ approvals: data || [] });
  } catch (err) {
    return next(err);
  }
});

// Human Approval Gate Decision: Approve, Reject, or Modify -> resumes ADK workflow
router.post('/approvals/:id/decide', async (req, res, next) => {
  try {
    const approvalId = req.params.id;
    if (!z.string().uuid().safeParse(approvalId).success) {
      return res.status(400).json({ error: 'Invalid approval request ID.' });
    }

    const parsed = approvalDecisionSchema.parse(req.body);
    const admin = getSupabaseAdmin();

    const { data: approval, error: fetchErr } = await admin
      .from('approval_requests')
      .select('*, complaint:complaints(*)')
      .eq('id', approvalId)
      .single();

    if (fetchErr || !approval) {
      return res.status(404).json({ error: 'Approval request not found.' });
    }

    if (approval.status !== 'PENDING') {
      return res.status(409).json({ error: `Approval request already decided (${approval.status}).` });
    }

    if (approval.complaint?.student_id === req.user.id && req.query.allowSelf !== 'true') {
      return res.status(403).json({ error: 'Self-approval of your own complaint is prohibited.' });
    }

    const resolvedDeptId =
      parsed.decision === 'MODIFIED'
        ? parsed.approved_department_id || approval.proposed_department_id
        : parsed.decision === 'APPROVED'
          ? approval.proposed_department_id
          : null;

    const resolvedPriority = parsed.approved_priority || approval.proposed_priority;
    const nowIso = new Date().toISOString();

    const { data: updatedApproval, error: updErr } = await admin
      .from('approval_requests')
      .update({
        status: parsed.decision,
        decided_by: req.user.id,
        decided_at: nowIso,
        decision_reason: parsed.reason || null,
        approved_department_id: resolvedDeptId,
        approved_priority: resolvedPriority
      })
      .eq('id', approvalId)
      .eq('status', 'PENDING')
      .select()
      .single();

    if (updErr || !updatedApproval) {
      return res.status(409).json({ error: 'Approval decision conflict. Please refresh.' });
    }

    await admin.from('complaint_history').insert({
      complaint_id: approval.complaint_id,
      actor_id: req.user.id,
      actor_role: 'admin',
      event_type: `APPROVAL_${parsed.decision}`,
      from_status: approval.complaint.status,
      to_status: parsed.decision === 'REJECTED' ? 'REJECTED' : 'PENDING APPROVAL',
      note: parsed.reason || `Administrator ${parsed.decision.toLowerCase()} AI resolution proposal.`,
      is_internal: false,
      metadata: {
        approval_request_id: approvalId,
        approved_department_id: resolvedDeptId,
        approved_priority: resolvedPriority
      }
    });

    const resumeJobKey = `resume:${approvalId}:${parsed.decision}`;
    await admin.from('workflow_jobs').insert({
      complaint_id: approval.complaint_id,
      job_type: 'RESUME_APPROVAL',
      status: 'PENDING',
      idempotency_key: resumeJobKey,
      payload: {
        approval_request_id: approvalId,
        decision: parsed.decision,
        admin_id: req.user.id,
        reason: parsed.reason || null,
        approved_department_id: resolvedDeptId,
        approved_priority: resolvedPriority
      }
    });

    let adkResult = null;
    try {
      adkResult = await resumeAdkComplaintWorkflow({
        complaintId: approval.complaint_id,
        approvalRequestId: approvalId,
        decision: parsed.decision,
        adminId: req.user.id,
        reason: parsed.reason,
        departmentId: resolvedDeptId,
        priority: resolvedPriority
      });
    } catch (err) {
      console.error('[ADK] Resume failed (durable job retained):', err.message);
    }

    return res.json({ approval: updatedApproval, adkResult });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid decision payload.' });
    }
    return next(err);
  }
});

// Admin Update: Status, Priority, Department/Staff Assignment, Duplicate Linking, Resolution Report, Reopen
router.patch('/complaints/:id/status', async (req, res, next) => {
  try {
    const complaintId = req.params.id;
    if (!z.string().uuid().safeParse(complaintId).success) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }
    const parsed = statusUpdateSchema.parse(req.body);
    const admin = getSupabaseAdmin();

    const { data: existing, error: fetchErr } = await admin
      .from('complaints')
      .select('*')
      .eq('id', complaintId)
      .single();

    if (fetchErr || !existing) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    const nextStatus = parsed.status || existing.status;
    const updates = { status: nextStatus };

    if (parsed.urgency) updates.urgency = parsed.urgency;
    if (parsed.assigned_department_id !== undefined) updates.assigned_department_id = parsed.assigned_department_id;
    if (parsed.assigned_staff_name !== undefined) updates.assigned_staff_name = parsed.assigned_staff_name;
    if (parsed.assigned_staff_email !== undefined) updates.assigned_staff_email = parsed.assigned_staff_email || null;
    if (parsed.duplicate_of_id !== undefined) updates.duplicate_of_id = parsed.duplicate_of_id;
    if (parsed.resolution_notes !== undefined) updates.resolution_notes = parsed.resolution_notes;
    if (parsed.resolution_report !== undefined) {
      updates.resolution_report = {
        ...parsed.resolution_report,
        submitted_by: req.user.id,
        submitted_at: new Date().toISOString()
      };
    }

    if (parsed.assigned_department_id && parsed.assigned_department_id !== existing.assigned_department_id) {
      const { data: dept } = await admin.from('departments').select('sla_hours, active_ticket_count').eq('id', parsed.assigned_department_id).maybeSingle();
      if (dept) {
        updates.due_at = new Date(Date.now() + (dept.sla_hours || 24) * 3600000).toISOString();
        await admin.from('departments').update({ active_ticket_count: (dept.active_ticket_count || 0) + 1 }).eq('id', parsed.assigned_department_id);
      }
      if (existing.assigned_department_id) {
        const { data: prevDept } = await admin.from('departments').select('active_ticket_count').eq('id', existing.assigned_department_id).maybeSingle();
        if (prevDept) {
          await admin.from('departments').update({ active_ticket_count: Math.max(0, (prevDept.active_ticket_count || 0) - 1) }).eq('id', existing.assigned_department_id);
        }
      }
    }

    if (nextStatus === 'RESOLVED') {
      updates.resolved_at = new Date().toISOString();
      updates.next_follow_up_at = null;
      updates.overdue_escalated = false;
      if (existing.assigned_department_id && existing.status !== 'RESOLVED') {
        const { data: d } = await admin.from('departments').select('active_ticket_count').eq('id', existing.assigned_department_id).maybeSingle();
        if (d) {
          await admin.from('departments').update({ active_ticket_count: Math.max(0, (d.active_ticket_count || 0) - 1) }).eq('id', existing.assigned_department_id);
        }
      }
    } else if (nextStatus === 'REOPENED') {
      updates.resolved_at = null;
      updates.reopened_count = (existing.reopened_count || 0) + 1;
      updates.next_follow_up_at = new Date(Date.now() + 12 * 3600000).toISOString();
    } else if (['REJECTED', 'DUPLICATE'].includes(nextStatus)) {
      updates.next_follow_up_at = null;
    }

    const { data: updated, error: updErr } = await admin
      .from('complaints')
      .update(updates)
      .eq('id', complaintId)
      .select(`
        *,
        student:profiles!complaints_student_id_fkey(id, full_name, email, student_roll_number, department_or_hostel),
        department:departments(id, code, name, sla_hours)
      `)
      .single();

    if (updErr) throw updErr;

    await admin.from('complaint_history').insert({
      complaint_id: complaintId,
      actor_id: req.user.id,
      actor_role: 'admin',
      event_type: nextStatus === 'REOPENED' ? 'ADMIN_REOPENED_TICKET' : 'ADMIN_STATUS_UPDATE',
      from_status: existing.status,
      to_status: nextStatus,
      note: parsed.reason || parsed.resolution_notes || `Administrator updated ticket (${nextStatus}${parsed.urgency ? `, Priority: ${parsed.urgency}` : ''}).`,
      is_internal: false,
      metadata: {
        assigned_department_id: updated.assigned_department_id,
        assigned_staff_name: updated.assigned_staff_name,
        urgency: updated.urgency
      }
    });

    // Dispatch Brevo + In-App Notifications
    if (parsed.assigned_department_id && parsed.assigned_department_id !== existing.assigned_department_id) {
      dispatchNotificationCommand({
        commandName: 'notify.department_changed',
        payload: { complaint_id: complaintId, department_id: parsed.assigned_department_id },
        callerRole: 'admin',
        callerId: req.user.id,
        idempotencyKey: `notify.department_changed:${complaintId}:${parsed.assigned_department_id}:${Date.now()}`
      }).catch((e) => console.error('[Brevo] department_changed error:', e.message));
    }

    // Event-Driven Automated Notification Workflow (Email + SMS + In-App + Audit)
    let workflowResult = null;
    if (nextStatus !== existing.status) {
      workflowResult = await handleComplaintStatusTransition({
        complaintId,
        previousStatus: existing.status,
        nextStatus,
        actorId: req.user.id,
        actorRole: req.profile.role,
        resolutionSummary: parsed.resolution_notes || parsed.resolution_report?.actions_taken || '',
        reason: parsed.reason || ''
      }).catch((e) => {
        console.error('[WorkflowAutomation] status transition error:', e.message);
        return { error: e.message };
      });
    }

    return res.json({ complaint: updated, workflowAutomation: workflowResult });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid status update payload.' });
    }
    return next(err);
  }
});

// Add Public Progress Update, Request Additional Info, or Add Private Internal Note
router.post('/complaints/:id/updates', async (req, res, next) => {
  try {
    const complaintId = req.params.id;
    if (!z.string().uuid().safeParse(complaintId).success) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }
    const parsed = progressUpdateSchema.parse(req.body);
    const admin = getSupabaseAdmin();

    const { data: existing, error: fetchErr } = await admin
      .from('complaints')
      .select('id, status')
      .eq('id', complaintId)
      .single();

    if (fetchErr || !existing) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    const isInternal = Boolean(parsed.is_internal && !parsed.request_info);
    const nextStatus = parsed.request_info ? 'INFO_REQUESTED' : existing.status;

    if (parsed.request_info) {
      await admin.from('complaints').update({ status: 'INFO_REQUESTED' }).eq('id', complaintId);
    }

    const { data: historyRow, error: histErr } = await admin
      .from('complaint_history')
      .insert({
        complaint_id: complaintId,
        actor_id: req.user.id,
        actor_role: 'admin',
        event_type: isInternal ? 'INTERNAL_ADMIN_NOTE' : parsed.request_info ? 'INFO_REQUESTED' : 'PROGRESS_UPDATE',
        from_status: existing.status,
        to_status: nextStatus,
        note: parsed.note,
        is_internal: isInternal
      })
      .select()
      .single();

    if (histErr) throw histErr;

    if (!isInternal) {
      const cmd = parsed.request_info ? 'notify.info_requested' : 'notify.progress_update';
      dispatchNotificationCommand({
        commandName: cmd,
        payload: { complaint_id: complaintId, note: parsed.note },
        callerRole: 'admin',
        callerId: req.user.id,
        idempotencyKey: `${cmd}:${complaintId}:${historyRow.id}`
      }).catch((e) => console.error(`[Brevo] ${cmd} error:`, e.message));
    }

    return res.status(201).json({ update: historyRow, status: nextStatus });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid update payload.' });
    }
    return next(err);
  }
});

// Reports & Analytics Endpoint
router.get('/reports', async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    const [{ data: complaints, error: cErr }, { data: departments, error: dErr }] = await Promise.all([
      admin.from('complaints').select('*'),
      admin.from('departments').select('id, code, name, sla_hours, is_available')
    ]);
    if (cErr) throw cErr;
    if (dErr) throw dErr;

    const rows = complaints || [];
    const categories = ['Electricity', 'Water', 'Wi-Fi', 'Computer', 'Projector', 'Cleanliness', 'Hostel', 'Infrastructure', 'Other'];
    const byCategory = categories.map((cat) => {
      const subset = rows.filter((r) => r.category === cat);
      return {
        category: cat,
        total: subset.length,
        resolved: subset.filter((r) => r.status === 'RESOLVED').length,
        open: subset.filter((r) => !['RESOLVED', 'REJECTED', 'DUPLICATE', 'WITHDRAWN'].includes(r.status)).length,
        avgResolutionHours: computeAverageResolutionHours(subset)
      };
    });

    const byDepartment = (departments || []).map((d) => {
      const subset = rows.filter((r) => r.assigned_department_id === d.id);
      const overdue = subset.filter((r) => r.overdue_escalated).length;
      return {
        id: d.id,
        code: d.code,
        name: d.name,
        slaHours: d.sla_hours,
        total: subset.length,
        resolved: subset.filter((r) => r.status === 'RESOLVED').length,
        overdue,
        avgResolutionHours: computeAverageResolutionHours(subset)
      };
    });

    const confirmedCount = rows.filter((r) => r.student_confirmed_resolved === true).length;
    const confirmationResponses = rows.filter((r) => r.student_confirmed_resolved !== null && r.student_confirmed_resolved !== undefined).length;

    return res.json({
      summary: {
        total: rows.length,
        resolved: rows.filter((r) => r.status === 'RESOLVED').length,
        overdue: rows.filter((r) => r.overdue_escalated).length,
        averageResolutionHours: computeAverageResolutionHours(rows),
        confirmationRatePct: confirmationResponses > 0 ? Math.round((confirmedCount / confirmationResponses) * 100) : null
      },
      byCategory,
      byDepartment
    });
  } catch (err) {
    return next(err);
  }
});

// Departments CRUD
router.get('/departments', async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.from('departments').select('*').order('name');
    if (error) throw error;
    return res.json({ departments: data || [] });
  } catch (err) {
    return next(err);
  }
});

router.post('/departments', async (req, res, next) => {
  try {
    const parsed = departmentSchema.parse(req.body);
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.from('departments').insert(parsed).select().single();
    if (error) throw error;
    return res.status(201).json({ department: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid department data.' });
    }
    return next(err);
  }
});

router.patch('/departments/:id', async (req, res, next) => {
  try {
    const deptId = req.params.id;
    if (!z.string().uuid().safeParse(deptId).success) {
      return res.status(400).json({ error: 'Invalid department ID.' });
    }
    const parsed = departmentSchema.partial().parse(req.body);
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.from('departments').update(parsed).eq('id', deptId).select().single();
    if (error) throw error;
    return res.json({ department: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid department update.' });
    }
    return next(err);
  }
});

// Agent Execution Logs
router.get('/agent-logs', async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    const complaintId = typeof req.query.complaint_id === 'string' ? req.query.complaint_id : null;
    let query = admin
      .from('agent_logs')
      .select('*, complaint:complaints(ticket_number, title, status)')
      .order('started_at', { ascending: false })
      .limit(150);

    if (complaintId && z.string().uuid().safeParse(complaintId).success) {
      query = query.eq('complaint_id', complaintId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return res.json({ logs: data || [] });
  } catch (err) {
    return next(err);
  }
});

// Admin Staff Management
router.get('/staff', async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    let { data, error } = await admin
      .from('profiles')
      .select('id, email, full_name, role, phone, department_or_hostel, department_id, staff_title, is_active, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error && (error.code === '42703' || String(error.message).includes('does not exist'))) {
      const fallback = await admin
        .from('profiles')
        .select('id, email, full_name, role, phone, department_or_hostel, created_at')
        .order('created_at', { ascending: false })
        .limit(200);
      data = fallback.data;
      error = fallback.error;
    }
    if (error) throw error;
    return res.json({ users: data || [] });
  } catch (err) {
    return next(err);
  }
});

const staffUpdateSchema = z.object({
  role: z.enum(['student', 'admin', 'super_admin']).optional(),
  department_id: z.string().uuid().nullable().optional(),
  staff_title: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(24).nullable().optional(),
  is_active: z.boolean().optional()
});

router.patch('/staff/:id', async (req, res, next) => {
  try {
    const targetId = req.params.id;
    if (!z.string().uuid().safeParse(targetId).success) {
      return res.status(400).json({ error: 'Invalid profile ID.' });
    }
    const parsed = staffUpdateSchema.parse(req.body);
    if (targetId === req.user.id && parsed.role && parsed.role === 'student') {
      return res.status(400).json({ error: 'You cannot demote your own active admin session.' });
    }
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('profiles')
      .update(parsed)
      .eq('id', targetId)
      .select('id, email, full_name, role, phone, department_or_hostel, department_id, staff_title, is_active')
      .single();
    if (error) throw error;
    return res.json({ user: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0]?.message || 'Invalid staff update payload.' });
    }
    return next(err);
  }
});

// Workflow Automation Events & Jobs Console
router.get('/workflows', async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    const [{ data: events, error: eErr }, { data: jobs, error: jErr }] = await Promise.all([
      admin
        .from('workflow_events')
        .select('*, complaint:complaints(ticket_number, title, status)')
        .order('created_at', { ascending: false })
        .limit(100),
      admin
        .from('workflow_jobs')
        .select('*, complaint:complaints(ticket_number, title, status)')
        .order('created_at', { ascending: false })
        .limit(100)
    ]);
    return res.json({
      events: eErr ? [] : events || [],
      jobs: jErr ? [] : jobs || []
    });
  } catch (err) {
    return next(err);
  }
});

// Admin Notification Console + Manual Retry
router.get('/notifications', async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    const { channel, status } = req.query;
    let query = admin
      .from('notifications')
      .select('*, complaint:complaints(ticket_number, title), recipient:profiles(full_name, email, phone)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (channel && channel !== 'ALL') query = query.eq('channel', channel);
    if (status && status !== 'ALL') query = query.eq('status', status);
    let { data, error } = await query;
    if (error) {
      let fbQuery = admin
        .from('notifications')
        .select('*, complaint:complaints(ticket_number, title), recipient:profiles(full_name, email, phone)')
        .order('created_at', { ascending: false })
        .limit(200);
      if (status && status !== 'ALL') fbQuery = fbQuery.eq('status', status);
      const fb = await fbQuery;
      data = fb.data;
      error = fb.error;
    }
    if (error) throw error;
    return res.json({ notifications: data || [] });
  } catch (err) {
    return next(err);
  }
});

router.post('/notifications/:id/retry', async (req, res, next) => {
  try {
    const notificationId = req.params.id;
    if (!z.string().uuid().safeParse(notificationId).success) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }
    const result = await retryNotificationById(notificationId, {
      callerRole: 'admin',
      callerId: req.user.id
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.post('/notifications/retry-bulk', async (req, res, next) => {
  try {
    const { confirmed, notification_ids } = req.body || {};
    if (confirmed !== true) {
      return res.status(400).json({ error: 'Explicit confirmation (confirmed: true) is required for bulk retry.' });
    }
    const ids = z.array(z.string().uuid()).min(1).max(25).parse(notification_ids);
    const results = [];
    for (const id of ids) {
      const r = await retryNotificationById(id, { callerRole: 'admin', callerId: req.user.id }).catch((e) => ({ error: e.message }));
      results.push({ id, ...r });
    }
    return res.json({ results });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid notification_ids list.' });
    }
    return next(err);
  }
});

export default router;

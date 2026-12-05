function computeAvgHours(rows) {
  const resolved = (rows || []).filter((c) => c.status === 'RESOLVED' && c.resolved_at && c.created_at);
  if (resolved.length === 0) return null;
  const totalMs = resolved.reduce((acc, c) => {
    const diff = new Date(c.resolved_at).getTime() - new Date(c.created_at).getTime();
    return acc + Math.max(0, diff);
  }, 0);
  return Number((totalMs / resolved.length / 3600000).toFixed(1));
}

function isSchemaMissingError(error) {
  return Boolean(error && (error.code === 'PGRST205' || String(error.message).includes('schema cache')));
}

export async function fetchOwnProfileDirect(sb, userId) {
  if (!sb || !userId) return { profile: null, schemaMissing: false };
  const { data, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) {
    if (isSchemaMissingError(error)) return { profile: null, schemaMissing: true };
    return { profile: null, schemaMissing: false };
  }
  return { profile: data || null, schemaMissing: false };
}

export async function updateOwnProfileDirect(sb, userId, form) {
  const allowed = {
    full_name: form.full_name,
    student_roll_number: form.student_roll_number ?? null,
    department_or_hostel: form.department_or_hostel ?? null,
    phone: form.phone ?? null,
    preferred_language: form.preferred_language || 'en',
    email_notifications_enabled: form.email_notifications_enabled ?? true
  };
  const { data, error } = await sb.from('profiles').update(allowed).eq('id', userId).select().single();
  if (error) throw new Error(error.message || 'Failed to update profile.');
  return { profile: data };
}

export async function fetchInAppNotificationsDirect(sb, userId) {
  if (!sb || !userId) return { notifications: [], unreadCount: 0 };
  const { data, error } = await sb
    .from('notifications')
    .select('*')
    .eq('channel', 'in_app')
    .eq('recipient_profile_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) return { notifications: [], unreadCount: 0 };
  const rows = data || [];
  return { notifications: rows, unreadCount: rows.filter((n) => !n.is_read).length };
}

export async function markNotificationReadDirect(sb, id) {
  await sb.from('notifications').update({ is_read: true, status: 'READ', read_at: new Date().toISOString() }).eq('id', id);
  return { ok: true };
}

export async function markAllNotificationsReadDirect(sb, userId) {
  await sb
    .from('notifications')
    .update({ is_read: true, status: 'READ', read_at: new Date().toISOString() })
    .eq('channel', 'in_app')
    .eq('recipient_profile_id', userId)
    .eq('is_read', false);
  return { ok: true };
}

export async function fetchStudentDashboardDirect(sb) {
  const { data, error } = await sb
    .from('complaints')
    .select('*, department:departments(id, code, name, sla_hours)')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    if (isSchemaMissingError(error)) {
      return { stats: { total: 0, open: 0, inProgress: 0, resolved: 0 }, complaints: [], schemaMissing: true };
    }
    throw new Error(error.message || 'Failed to load student complaints.');
  }

  const rows = data || [];
  return {
    complaints: rows,
    schemaMissing: false,
    stats: {
      total: rows.length,
      open: rows.filter((c) => ['OPEN', 'PENDING APPROVAL', 'UNDER INVESTIGATION', 'INFO_REQUESTED'].includes(c.status)).length,
      inProgress: rows.filter((c) => ['ASSIGNED', 'IN PROGRESS', 'REOPENED'].includes(c.status)).length,
      resolved: rows.filter((c) => c.status === 'RESOLVED').length
    }
  };
}

export async function fetchStudentComplaintDetailDirect(sb, id) {
  const { data: complaint, error } = await sb
    .from('complaints')
    .select('*, department:departments(id, code, name, sla_hours)')
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(error.message || 'Unable to load complaint.');
  if (!complaint) throw new Error('Complaint not found.');

  const { data: history } = await sb
    .from('complaint_history')
    .select('*')
    .eq('complaint_id', id)
    .eq('is_internal', false)
    .order('created_at', { ascending: true });

  let signedImageUrl = null;
  let signedAfterImageUrl = null;
  if (complaint.image_path) {
    const { data: signed } = await sb.storage.from('complaint-images').createSignedUrl(complaint.image_path, 3600);
    signedImageUrl = signed?.signedUrl || null;
  }
  if (complaint.after_image_path) {
    const { data: signedAfter } = await sb.storage.from('resolution-images').createSignedUrl(complaint.after_image_path, 3600);
    signedAfterImageUrl = signedAfter?.signedUrl || null;
  }

  return { complaint, history: history || [], signedImageUrl, signedAfterImageUrl };
}

export async function submitComplaintDirect(sb, userId, form, imageFile) {
  if (!userId) throw new Error('You must be signed in to submit a complaint.');
  let imagePath = form.image_path || null;
  if (imageFile && !imagePath) {
    const ext = imageFile.name?.split('.').pop()?.toLowerCase() || 'png';
    const path = `${userId}/${Date.now()}.${ext}`;
    const { error: upErr } = await sb.storage.from('complaint-images').upload(path, imageFile, { upsert: false });
    if (upErr) throw new Error(upErr.message || 'Image upload failed.');
    imagePath = path;
  }

  const urgencyUpper = String(form.recommended_priority || form.urgency || 'MEDIUM').toUpperCase();
  const normalizedUrgency =
    urgencyUpper === 'URGENT'
      ? 'HIGH'
      : ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(urgencyUpper)
        ? urgencyUpper
        : 'MEDIUM';

  const insertPayload = {
    student_id: userId,
    title: form.title.trim(),
    description: form.description.trim(),
    location: form.location.trim(),
    category: form.category,
    language: form.language || 'en',
    image_path: imagePath,
    urgency: normalizedUrgency,
    submission_idempotency_key: form.idempotency_key || null,
    ai_summary: form.ai_analysis?.ai_observation || null,
    ai_understanding: form.ai_analysis ? { vision_analysis: form.ai_analysis } : null,
    status: 'OPEN',
    workflow_status: 'QUEUED'
  };

  const { data, error } = await sb.from('complaints').insert(insertPayload).select('*').single();
  if (error) throw new Error(error.message || 'Unable to submit complaint.');
  return { complaint: data, directSupabase: true };
}

export async function withdrawComplaintDirect(sb, id) {
  const { error } = await sb.from('complaints').update({ status: 'WITHDRAWN' }).eq('id', id);
  if (error) throw new Error(error.message || 'Withdraw failed.');
  return { ok: true };
}

export async function fetchAdminOverviewDirect(sb) {
  const [{ data: complaints, error: cErr }, { data: approvals, error: aErr }, { data: departments, error: dErr }] =
    await Promise.all([
      sb.from('complaints').select('*').order('created_at', { ascending: false }),
      sb.from('approval_requests').select('id, status'),
      sb.from('departments').select('*').order('name', { ascending: true })
    ]);

  if (cErr) throw new Error(cErr.message || 'Unable to load complaints.');
  if (aErr) throw new Error(aErr.message || 'Unable to load approvals.');
  if (dErr) throw new Error(dErr.message || 'Unable to load departments.');

  const rows = complaints || [];
  const approvalRows = approvals || [];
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
      avgResolutionHours: computeAvgHours(deptComplaints)
    };
  });

  const urgentComplaints = rows
    .filter((c) => ['HIGH', 'CRITICAL'].includes(c.urgency) && !['RESOLVED', 'REJECTED', 'DUPLICATE', 'WITHDRAWN'].includes(c.status))
    .slice(0, 12);

  return {
    metrics: {
      totalComplaints: rows.length,
      newPendingComplaints: rows.filter((c) => ['OPEN', 'PENDING APPROVAL'].includes(c.status)).length,
      pendingApprovals: approvalRows.filter((a) => a.status === 'PENDING').length,
      approvedCount: approvalRows.filter((a) => ['APPROVED', 'MODIFIED'].includes(a.status)).length,
      openTickets: rows.filter((c) => c.status === 'OPEN').length,
      underInvestigation: rows.filter((c) => c.status === 'UNDER INVESTIGATION').length,
      assignedTickets: rows.filter((c) => c.status === 'ASSIGNED').length,
      inProgressTickets: rows.filter((c) => c.status === 'IN PROGRESS').length,
      infoRequestedTickets: rows.filter((c) => c.status === 'INFO_REQUESTED').length,
      resolvedTickets: rows.filter((c) => c.status === 'RESOLVED').length,
      reopenedTickets: rows.filter((c) => c.status === 'REOPENED').length,
      urgentCount: urgentComplaints.length,
      criticalCount: rows.filter((c) => c.urgency === 'CRITICAL' && c.status !== 'RESOLVED').length,
      averageResolutionHours: computeAvgHours(rows)
    },
    departmentAnalytics,
    urgentComplaints
  };
}

export async function fetchDepartmentsDirect(sb) {
  const { data, error } = await sb.from('departments').select('*').order('name', { ascending: true });
  if (error) throw new Error(error.message || 'Failed to load departments.');
  return { departments: data || [] };
}

export async function updateDepartmentDirect(sb, id, patch) {
  const { data, error } = await sb.from('departments').update(patch).eq('id', id).select().single();
  if (error) throw new Error(error.message || 'Failed to update department.');
  return { department: data };
}

export async function createDepartmentDirect(sb, payload) {
  const { data, error } = await sb.from('departments').insert(payload).select().single();
  if (error) throw new Error(error.message || 'Failed to create department.');
  return { department: data };
}

export async function fetchAdminComplaintsDirect(sb, filters = {}) {
  let query = sb
    .from('complaints')
    .select(
      '*, student:profiles!complaints_student_id_fkey(id, full_name, email, student_roll_number, department_or_hostel, phone, preferred_language), department:departments(id, code, name, sla_hours, is_available)'
    )
    .order('created_at', { ascending: false });

  if (filters.status && filters.status !== 'ALL') query = query.eq('status', filters.status);
  if (filters.category && filters.category !== 'ALL') query = query.eq('category', filters.category);
  if (filters.urgency && filters.urgency !== 'ALL') query = query.eq('urgency', filters.urgency);

  const { data, error } = await query;
  if (error) throw new Error(error.message || 'Failed to load complaints.');

  let rows = data || [];
  if (filters.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    rows = rows.filter(
      (c) =>
        c.ticket_number?.toLowerCase().includes(q) ||
        c.title?.toLowerCase().includes(q) ||
        c.location?.toLowerCase().includes(q) ||
        c.student?.full_name?.toLowerCase().includes(q) ||
        c.student?.email?.toLowerCase().includes(q)
    );
  }
  return { complaints: rows };
}

export async function fetchAdminComplaintDetailDirect(sb, id) {
  const { data: complaint, error } = await sb
    .from('complaints')
    .select(
      '*, student:profiles!complaints_student_id_fkey(id, full_name, email, student_roll_number, department_or_hostel, phone, preferred_language), department:departments(id, code, name, sla_hours, is_available)'
    )
    .eq('id', id)
    .single();
  if (error) throw new Error(error.message || 'Unable to load complaint details.');

  const [{ data: history }, { data: approvals }, { data: agentLogs }] = await Promise.all([
    sb.from('complaint_history').select('*').eq('complaint_id', id).order('created_at', { ascending: true }),
    sb.from('approval_requests').select('*').eq('complaint_id', id).order('created_at', { ascending: false }),
    sb.from('agent_logs').select('*').eq('complaint_id', id).order('started_at', { ascending: true })
  ]);

  let signedImageUrl = null;
  let signedAfterImageUrl = null;
  if (complaint.image_path) {
    const { data: signed } = await sb.storage.from('complaint-images').createSignedUrl(complaint.image_path, 3600);
    signedImageUrl = signed?.signedUrl || null;
  }
  if (complaint.after_image_path) {
    const { data: signedAfter } = await sb.storage.from('resolution-images').createSignedUrl(complaint.after_image_path, 3600);
    signedAfterImageUrl = signedAfter?.signedUrl || null;
  }

  return {
    complaint,
    history: history || [],
    approvals: approvals || [],
    agentLogs: agentLogs || [],
    signedImageUrl,
    signedAfterImageUrl
  };
}

export async function updateAdminComplaintDirect(sb, id, body) {
  const patch = {
    status: body.status,
    urgency: body.urgency,
    assigned_department_id: body.assigned_department_id || null,
    assigned_staff_name: body.assigned_staff_name || null,
    assigned_staff_email: body.assigned_staff_email || null,
    duplicate_of_id: body.duplicate_of_id || null,
    resolution_notes: body.resolution_notes || null,
    resolution_report: body.resolution_report || null
  };
  if (body.status === 'RESOLVED') {
    patch.resolved_at = new Date().toISOString();
  }
  const { data, error } = await sb.from('complaints').update(patch).eq('id', id).select().single();
  if (error) throw new Error(error.message || 'Failed to update complaint.');
  return { complaint: data };
}

export async function addAdminComplaintNoteDirect(sb, actorId, id, { note, is_internal, request_info }) {
  if (request_info) {
    await sb.from('complaints').update({ status: 'INFO_REQUESTED' }).eq('id', id);
  }
  const { error } = await sb.from('complaint_history').insert({
    complaint_id: id,
    actor_id: actorId,
    actor_role: 'admin',
    event_type: is_internal ? 'INTERNAL_NOTE' : request_info ? 'INFO_REQUESTED' : 'PUBLIC_UPDATE',
    note,
    is_internal: Boolean(is_internal)
  });
  if (error) throw new Error(error.message || 'Failed to add update.');
  return { ok: true };
}

export async function fetchAdminApprovalsDirect(sb, status = 'PENDING') {
  let query = sb
    .from('approval_requests')
    .select(
      '*, complaint:complaints(id, ticket_number, title, description, location, category, status, urgency, student:profiles!complaints_student_id_fkey(full_name, email)), proposed_department:departments!approval_requests_proposed_department_id_fkey(id, code, name)'
    )
    .order('created_at', { ascending: false });
  if (status && status !== 'ALL') query = query.eq('status', status);
  const { data, error } = await query;
  if (error) throw new Error(error.message || 'Failed to load approvals.');
  return { approvals: data || [] };
}

export async function decideAdminApprovalDirect(sb, adminId, approvalId, payload) {
  const { data: ar, error: arErr } = await sb.from('approval_requests').select('*').eq('id', approvalId).single();
  if (arErr || !ar) throw new Error('Approval request not found.');

  const decision = payload.decision;
  const deptId = payload.approved_department_id || ar.proposed_department_id;
  const urgency = payload.approved_priority || ar.proposed_priority;

  const { error: updArErr } = await sb
    .from('approval_requests')
    .update({
      status: decision,
      decided_by: adminId,
      decision_reason: payload.reason || null,
      decided_at: new Date().toISOString()
    })
    .eq('id', approvalId);
  if (updArErr) throw new Error(updArErr.message || 'Failed to update approval request.');

  const complaintPatch =
    decision === 'REJECTED'
      ? { status: 'REJECTED', workflow_status: 'REJECTED_STOPPED' }
      : { status: 'ASSIGNED', assigned_department_id: deptId, urgency, workflow_status: 'COMPLETED' };

  const { error: updCompErr } = await sb.from('complaints').update(complaintPatch).eq('id', ar.complaint_id);
  if (updCompErr) throw new Error(updCompErr.message || 'Failed to update complaint.');
  return { ok: true };
}

export async function fetchAdminLogsDirect(sb) {
  const { data, error } = await sb
    .from('agent_logs')
    .select('*, complaint:complaints(ticket_number, title)')
    .order('started_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message || 'Failed to load agent logs.');
  return { logs: data || [] };
}

export async function fetchAdminNotificationsDirect(sb) {
  const { data, error } = await sb
    .from('notifications')
    .select('*, complaint:complaints(ticket_number, title)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message || 'Failed to load notifications.');
  return { notifications: data || [] };
}

export async function fetchAdminReportsDirect(sb) {
  const [{ data: complaints, error: cErr }, { data: departments, error: dErr }] = await Promise.all([
    sb.from('complaints').select('*'),
    sb.from('departments').select('*').order('name', { ascending: true })
  ]);
  if (cErr) throw new Error(cErr.message || 'Failed to load reports.');
  if (dErr) throw new Error(dErr.message || 'Failed to load departments.');

  const rows = complaints || [];
  const depts = departments || [];
  const categories = [...new Set(rows.map((r) => r.category).filter(Boolean))];
  const confirmed = rows.filter((r) => r.student_confirmed_resolved === true).length;
  const resolvedRows = rows.filter((r) => r.status === 'RESOLVED');

  return {
    summary: {
      total: rows.length,
      resolved: resolvedRows.length,
      overdue: rows.filter((r) => r.overdue_escalated).length,
      averageResolutionHours: computeAvgHours(rows),
      confirmationRatePct: resolvedRows.length ? Math.round((confirmed / resolvedRows.length) * 100) : null
    },
    byCategory: categories.map((cat) => {
      const subset = rows.filter((r) => r.category === cat);
      return {
        category: cat,
        total: subset.length,
        open: subset.filter((r) => !['RESOLVED', 'REJECTED', 'DUPLICATE', 'WITHDRAWN'].includes(r.status)).length,
        resolved: subset.filter((r) => r.status === 'RESOLVED').length,
        avgResolutionHours: computeAvgHours(subset)
      };
    }),
    byDepartment: depts.map((d) => {
      const subset = rows.filter((r) => r.assigned_department_id === d.id);
      return {
        id: d.id,
        code: d.code,
        name: d.name,
        slaHours: d.sla_hours,
        total: subset.length,
        resolved: subset.filter((r) => r.status === 'RESOLVED').length,
        overdue: subset.filter((r) => r.overdue_escalated).length,
        avgResolutionHours: computeAvgHours(subset)
      };
    })
  };
}

export async function fetchStudentNotificationHistoryDirect(sb, userId) {
  if (!sb || !userId) return { notifications: [] };
  const { data, error } = await sb
    .from('notifications')
    .select('*, complaint:complaints(ticket_number, title)')
    .eq('recipient_profile_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) return { notifications: [] };
  return { notifications: data || [] };
}

export async function fetchAdminStaffDirect(sb) {
  let { data, error } = await sb
    .from('profiles')
    .select('id, email, full_name, role, phone, department_or_hostel, department_id, staff_title, is_active, created_at')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error && (error.code === '42703' || isSchemaMissingError(error) || String(error.message).includes('does not exist'))) {
    const fallback = await sb
      .from('profiles')
      .select('id, email, full_name, role, phone, department_or_hostel, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    data = fallback.data;
    error = fallback.error;
  }
  if (error) throw new Error(error.message || 'Failed to load staff directory.');
  return { users: data || [] };
}

export async function updateAdminStaffDirect(sb, id, patch) {
  let { data, error } = await sb.from('profiles').update(patch).eq('id', id).select().single();
  if (error && (error.code === '42703' || isSchemaMissingError(error) || String(error.message).includes('does not exist'))) {
    throw new Error('Run supabase/migrations/005_automation_and_ai_upgrade.sql in Supabase SQL Editor to enable department assignment & active status updates.');
  }
  if (error) throw new Error(error.message || 'Failed to update staff record.');
  return { user: data };
}

export async function fetchAdminWorkflowsDirect(sb) {
  const [{ data: events }, { data: jobs }] = await Promise.all([
    sb.from('workflow_events').select('*, complaint:complaints(ticket_number, title, status)').order('created_at', { ascending: false }).limit(100),
    sb.from('workflow_jobs').select('*, complaint:complaints(ticket_number, title, status)').order('created_at', { ascending: false }).limit(100)
  ]);
  return { events: events || [], jobs: jobs || [] };
}

export async function fetchAdminCommandCenterDirect(sb) {
  const [{ data: complaints }, { data: recs }] = await Promise.all([
    sb.from('complaints').select('id, ticket_number, title, location, category, urgency, status, created_at').order('created_at', { ascending: false }).limit(200),
    sb.from('ai_recommendations').select('*, department:departments(id, code, name)').order('created_at', { ascending: false }).limit(50)
  ]);
  const rows = complaints || [];
  const hotspotMap = new Map();
  for (const c of rows) {
    const locKey = String(c.location || 'Campus').trim();
    const catKey = c.category || 'Other';
    const key = `${locKey.toLowerCase()}||${catKey}`;
    if (!hotspotMap.has(key)) {
      hotspotMap.set(key, { location: locKey, category: catKey, total: 0, active: 0, urgent: 0, ticketNumbers: [], complaintIds: [] });
    }
    const h = hotspotMap.get(key);
    h.total += 1;
    if (!['RESOLVED', 'REJECTED', 'DUPLICATE', 'WITHDRAWN'].includes(c.status)) h.active += 1;
    if (['HIGH', 'CRITICAL'].includes(c.urgency)) h.urgent += 1;
    if (h.ticketNumbers.length < 6) h.ticketNumbers.push(c.ticket_number);
    if (h.complaintIds.length < 10) h.complaintIds.push(c.id);
  }
  const hotspots = [...hotspotMap.values()].sort((a, b) => b.active - a.active || b.total - a.total).slice(0, 12);
  const repeatedClusters = hotspots.filter((h) => h.total >= 2);
  const dynamicRecs = repeatedClusters.map((h) => ({
    id: `cluster-${h.location}-${h.category}`,
    synthetic: true,
    recommendation_type: 'SIMILAR_CLUSTER',
    title: `${h.total} ${h.category} complaints reported near ${h.location}`,
    summary: `${h.total} complaints (${h.active} active: ${h.ticketNumbers.join(', ')}) share this location and category.`,
    hotspot_location: h.location,
    related_complaint_ids: h.complaintIds,
    status: 'PENDING'
  }));
  return {
    executiveSummary: `Monitoring ${rows.length} complaints across ${hotspots.length} campus locations.`,
    suggestedSolutions: [],
    hotspots,
    repeatedClusters,
    recommendations: recs?.length ? recs : dynamicRecs,
    priorityBreakdown: {
      CRITICAL: rows.filter((c) => c.urgency === 'CRITICAL' && c.status !== 'RESOLVED').length,
      HIGH: rows.filter((c) => c.urgency === 'HIGH' && c.status !== 'RESOLVED').length,
      MEDIUM: rows.filter((c) => c.urgency === 'MEDIUM' && c.status !== 'RESOLVED').length,
      LOW: rows.filter((c) => c.urgency === 'LOW' && c.status !== 'RESOLVED').length
    }
  };
}

export async function decideAdminRecommendationDirect(sb, adminId, recId, { decision, decision_note, apply_routing }) {
  const { data: rec, error } = await sb
    .from('ai_recommendations')
    .update({
      status: decision,
      reviewed_by: adminId,
      reviewed_at: new Date().toISOString(),
      decision_note: decision_note || null
    })
    .eq('id', recId)
    .select()
    .single();
  if (error) throw new Error(error.message || 'Unable to save recommendation decision.');

  if (decision === 'APPROVED' && apply_routing && rec.complaint_id) {
    const patch = {};
    if (rec.recommended_department_id) patch.assigned_department_id = rec.recommended_department_id;
    if (rec.recommended_priority) patch.urgency = rec.recommended_priority;
    if (Object.keys(patch).length > 0) {
      await sb.from('complaints').update(patch).eq('id', rec.complaint_id);
    }
  }
  return { recommendation: rec };
}

import { isSupabaseConfigured } from '../config.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import { dispatchNotificationCommand, dispatchSmsNotification } from './brevo/commandService.js';

export function resolveTransitionEventType(previousStatus, nextStatus) {
  if (!nextStatus || previousStatus === nextStatus) return null;
  if (nextStatus === 'IN PROGRESS') return 'status_in_progress';
  if (nextStatus === 'RESOLVED') return 'complaint_resolved';
  if (nextStatus === 'REOPENED') return 'complaint_reopened';
  if (nextStatus === 'REJECTED') return 'assignment_rejected';
  if (nextStatus === 'ASSIGNED') return 'assignment_approved';
  return `status_${String(nextStatus).toLowerCase().replace(/\s+/g, '_')}`;
}

export async function handleComplaintStatusTransition({
  complaintId,
  previousStatus,
  nextStatus,
  actorId = null,
  actorRole = 'admin',
  resolutionSummary = '',
  reason = '',
  transitionSequence = null
}) {
  if (!isSupabaseConfigured()) {
    return { skipped: true, reason: 'supabase_not_configured' };
  }

  if (!nextStatus || previousStatus === nextStatus) {
    return { skipped: true, reason: 'status_unchanged' };
  }

  if (nextStatus === 'RESOLVED' && !['admin', 'super_admin', 'system'].includes(actorRole)) {
    return { skipped: true, reason: 'unauthorized_resolved_transition' };
  }

  const admin = getSupabaseAdmin();
  const { data: complaint, error: cErr } = await admin
    .from('complaints')
    .select(`
      *,
      student:profiles!complaints_student_id_fkey(id, full_name, email, phone, preferred_language, email_notifications_enabled),
      department:departments(id, code, name, contact_email, sla_hours)
    `)
    .eq('id', complaintId)
    .single();

  if (cErr || !complaint) {
    return { skipped: true, reason: 'complaint_not_found' };
  }

  const eventType = resolveTransitionEventType(previousStatus, nextStatus);
  const seqSuffix =
    transitionSequence !== null && transitionSequence !== undefined
      ? String(transitionSequence)
      : `${complaint.reopened_count || 0}:${previousStatus || 'NONE'}->${nextStatus}`;

  const workflowEventKey = `wf_event:${complaintId}:${seqSuffix}`;

  try {
    const { data: existingEvent } = await admin
      .from('workflow_events')
      .select('id')
      .eq('idempotency_key', workflowEventKey)
      .maybeSingle();

    if (!existingEvent) {
      await admin.from('workflow_events').insert({
        complaint_id: complaintId,
        event_type: eventType,
        previous_status: previousStatus,
        new_status: nextStatus,
        actor_id: actorId,
        actor_role: actorRole,
        idempotency_key: workflowEventKey,
        processed: true,
        payload: {
          ticket_number: complaint.ticket_number,
          resolution_summary: resolutionSummary || complaint.resolution_notes || '',
          reason: reason || ''
        }
      });
    }
  } catch {
    // Migration 005 workflow_events table may not be applied yet; continue workflow
  }

  const results = { eventType, email: null, sms: null };

  if (nextStatus === 'IN PROGRESS') {
    const emailKey = `auto:in_progress:email:${complaintId}:${complaint.reopened_count || 0}`;
    const smsKey = `auto:in_progress:sms:${complaintId}:${complaint.reopened_count || 0}`;

    const [emailRes, smsRes] = await Promise.allSettled([
      dispatchNotificationCommand({
        commandName: 'notify.status_changed',
        payload: { complaint_id: complaintId, new_status: 'IN PROGRESS' },
        callerRole: actorRole === 'super_admin' ? 'admin' : actorRole,
        callerId: actorId,
        idempotencyKey: emailKey
      }),
      dispatchSmsNotification({
        complaint,
        eventName: 'status_in_progress',
        callerRole: actorRole === 'super_admin' ? 'admin' : actorRole,
        callerId: actorId,
        idempotencyKey: smsKey
      })
    ]);

    results.email = emailRes.status === 'fulfilled' ? emailRes.value : { error: emailRes.reason?.message };
    results.sms = smsRes.status === 'fulfilled' ? smsRes.value : { error: smsRes.reason?.message };
  } else if (nextStatus === 'RESOLVED') {
    const summaryText =
      resolutionSummary ||
      complaint.resolution_notes ||
      complaint.resolution_report?.actions_taken ||
      'Issue resolved by campus maintenance team.';
    const emailKey = `auto:resolved:email:${complaintId}:${complaint.reopened_count || 0}`;
    const smsKey = `auto:resolved:sms:${complaintId}:${complaint.reopened_count || 0}`;

    const [emailRes, smsRes] = await Promise.allSettled([
      dispatchNotificationCommand({
        commandName: 'notify.complaint_resolved',
        payload: { complaint_id: complaintId, resolution_notes: summaryText },
        callerRole: actorRole === 'super_admin' ? 'admin' : actorRole,
        callerId: actorId,
        idempotencyKey: emailKey
      }),
      dispatchSmsNotification({
        complaint,
        eventName: 'complaint_resolved',
        note: summaryText,
        callerRole: actorRole === 'super_admin' ? 'admin' : actorRole,
        callerId: actorId,
        idempotencyKey: smsKey
      })
    ]);

    results.email = emailRes.status === 'fulfilled' ? emailRes.value : { error: emailRes.reason?.message };
    results.sms = smsRes.status === 'fulfilled' ? smsRes.value : { error: smsRes.reason?.message };
  } else if (nextStatus === 'REOPENED') {
    results.email = await dispatchNotificationCommand({
      commandName: 'notify.complaint_reopened',
      payload: { complaint_id: complaintId, note: reason || '' },
      callerRole: actorRole === 'super_admin' ? 'admin' : actorRole,
      callerId: actorId,
      idempotencyKey: `auto:reopened:email:${complaintId}:${complaint.reopened_count || 0}:${Date.now()}`
    }).catch((e) => ({ error: e.message }));
  } else if (nextStatus === 'REJECTED') {
    results.email = await dispatchNotificationCommand({
      commandName: 'notify.assignment_rejected',
      payload: { complaint_id: complaintId, reason: reason || 'Rejected by administrator.' },
      callerRole: actorRole === 'super_admin' ? 'admin' : actorRole,
      callerId: actorId,
      idempotencyKey: `auto:rejected:email:${complaintId}:${Date.now()}`
    }).catch((e) => ({ error: e.message }));
  } else {
    results.email = await dispatchNotificationCommand({
      commandName: 'notify.status_changed',
      payload: { complaint_id: complaintId, new_status: nextStatus },
      callerRole: actorRole === 'super_admin' ? 'admin' : actorRole,
      callerId: actorId,
      idempotencyKey: `auto:status:${nextStatus}:${complaintId}:${Date.now()}`
    }).catch((e) => ({ error: e.message }));
  }

  return results;
}

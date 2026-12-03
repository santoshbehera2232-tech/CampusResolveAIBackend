import { z } from 'zod';
import { config, isSupabaseConfigured } from '../../config.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import { renderNotificationEmail, renderNotificationSms } from './templates.js';
import {
  NotificationProviderError,
  normalizePhoneNumber,
  selectNotificationProvider,
  selectSmsProvider
} from './providers.js';

const COMMAND_SCHEMAS = {
  'notify.complaint_submitted': z.object({ complaint_id: z.string().uuid() }),
  'notify.possible_duplicate': z.object({
    complaint_id: z.string().uuid(),
    related_complaint_id: z.string().uuid().optional()
  }),
  'notify.admin_approval_required': z.object({ approval_request_id: z.string().uuid() }),
  'notify.assignment_approved': z.object({ complaint_id: z.string().uuid() }),
  'notify.assignment_rejected': z.object({
    complaint_id: z.string().uuid(),
    reason: z.string().max(500).optional()
  }),
  'notify.department_changed': z.object({
    complaint_id: z.string().uuid(),
    department_id: z.string().uuid().optional()
  }),
  'notify.status_changed': z.object({
    complaint_id: z.string().uuid(),
    new_status: z.enum([
      'OPEN', 'PENDING APPROVAL', 'UNDER INVESTIGATION', 'ASSIGNED',
      'IN PROGRESS', 'INFO_REQUESTED', 'RESOLVED', 'REOPENED', 'DUPLICATE', 'REJECTED', 'WITHDRAWN'
    ])
  }),
  'notify.progress_update': z.object({
    complaint_id: z.string().uuid(),
    note: z.string().max(1000)
  }),
  'notify.info_requested': z.object({
    complaint_id: z.string().uuid(),
    note: z.string().max(1000)
  }),
  'notify.overdue_alert': z.object({
    complaint_id: z.string().uuid()
  }),
  'notify.complaint_reopened': z.object({
    complaint_id: z.string().uuid(),
    note: z.string().max(1000).optional()
  }),
  'notify.complaint_resolved': z.object({
    complaint_id: z.string().uuid(),
    resolution_notes: z.string().max(1000).optional()
  }),
  'notify.follow_up_reminder': z.object({ complaint_id: z.string().uuid() }),
  'notify.retry_failed': z.object({ notification_id: z.string().uuid() })
};

const COMMAND_TO_EVENT = {
  'notify.complaint_submitted': 'complaint_submitted',
  'notify.possible_duplicate': 'possible_duplicate',
  'notify.admin_approval_required': 'admin_approval_required',
  'notify.assignment_approved': 'assignment_approved',
  'notify.assignment_rejected': 'assignment_rejected',
  'notify.department_changed': 'department_changed',
  'notify.status_changed': 'status_in_progress',
  'notify.progress_update': 'progress_update',
  'notify.info_requested': 'info_requested',
  'notify.overdue_alert': 'overdue_alert',
  'notify.complaint_reopened': 'complaint_reopened',
  'notify.complaint_resolved': 'complaint_resolved',
  'notify.follow_up_reminder': 'follow_up_reminder'
};

function sanitizeError(err) {
  return String(err?.message || err || 'Unknown notification error').slice(0, 400);
}

function strip005Fields(row) {
  const { event_type, recipient_phone, error_message, ...rest } = row;
  if (rest.channel === 'sms') rest.channel = 'in_app';
  if (['brevo_sms', 'twilio_sms'].includes(rest.provider)) rest.provider = 'in_app';
  if (rest.status === 'SKIPPED_NO_CREDENTIALS') rest.status = 'FAILED';
  return rest;
}

async function insertNotificationSafe(admin, row, { upsert = false } = {}) {
  const exec = (payload) =>
    upsert
      ? admin.from('notifications').upsert(payload, { onConflict: 'idempotency_key' }).select().single()
      : admin.from('notifications').insert(payload).select().single();

  let { data, error } = await exec(row);
  if (error) {
    const fallbackRow = strip005Fields(row);
    const retry = await exec(fallbackRow);
    data = retry.data;
    error = retry.error;
  }
  return { data, error };
}

async function updateNotificationSafe(admin, id, patch) {
  let { data, error } = await admin.from('notifications').update(patch).eq('id', id).select().single();
  if (error) {
    const { event_type, recipient_phone, error_message, ...rest } = patch;
    if (['brevo_sms', 'twilio_sms'].includes(rest.provider)) rest.provider = 'in_app';
    if (rest.status === 'SKIPPED_NO_CREDENTIALS') rest.status = 'FAILED';
    const retry = await admin.from('notifications').update(rest).eq('id', id).select().single();
    data = retry.data;
    error = retry.error;
  }
  return { data, error };
}

export async function createInAppNotification({
  complaintId = null,
  approvalRequestId = null,
  recipientProfileId,
  recipientEmail,
  commandName,
  subject,
  message,
  actionUrl,
  idempotencyKey
}) {
  if (!isSupabaseConfigured() || !recipientProfileId) return null;
  const admin = getSupabaseAdmin();
  try {
    const { data } = await admin
      .from('notifications')
      .upsert(
        {
          complaint_id: complaintId,
          approval_request_id: approvalRequestId,
          recipient_profile_id: recipientProfileId,
          recipient_email: recipientEmail || 'in-app@campusresolve.local',
          command_name: commandName,
          language: 'en',
          subject,
          provider: 'in_app',
          channel: 'in_app',
          status: 'UNREAD',
          message,
          action_url: actionUrl,
          is_read: false,
          idempotency_key: idempotencyKey
        },
        { onConflict: 'idempotency_key', ignoreDuplicates: true }
      )
      .select()
      .maybeSingle();
    return data;
  } catch {
    // Gracefully ignore if migration 004 in_app columns are not yet applied
    return null;
  }
}

async function emitAdminDeliveryAlert({ failedNotificationId, failedCommand, errorMessage }) {
  if (!isSupabaseConfigured()) return;
  const admin = getSupabaseAdmin();

  let alertEmail = config.brevo.alertAdminEmail;
  if (!alertEmail) {
    const { data: admins } = await admin
      .from('profiles')
      .select('email')
      .in('role', ['admin', 'super_admin'])
      .limit(1);
    alertEmail = admins?.[0]?.email || '';
  }
  if (!alertEmail) return;

  const provider = selectNotificationProvider();
  if (!provider.isConfigured()) return;

  const rendered = renderNotificationEmail('email_delivery_failed', 'en', {
    failedNotificationId,
    failedCommand,
    note: errorMessage,
    ticketNumber: 'OPS-ALERT',
    title: 'Notification Delivery Failure',
    category: 'Operations',
    location: 'Notification Service',
    status: 'FAILED',
    departmentName: 'Platform Administration',
    actionUrl: `${config.appBaseUrl}/admin`
  });

  try {
    await provider.send({
      toEmail: alertEmail,
      toName: 'CampusResolve Administrator',
      subject: rendered.subject,
      htmlContent: rendered.htmlContent,
      textContent: rendered.textContent
    });
  } catch {
    // Avoid infinite alert recursion
  }
}

export async function dispatchNotificationCommand({
  commandName,
  payload,
  callerRole,
  callerId = null,
  idempotencyKey
}) {
  if (!COMMAND_SCHEMAS[commandName]) {
    throw Object.assign(new Error(`Unsupported notification command: ${commandName}`), { statusCode: 400 });
  }

  if (!['system', 'adk_agent', 'admin'].includes(callerRole)) {
    throw Object.assign(new Error('Unauthorized notification command caller.'), { statusCode: 403 });
  }

  const parsedPayload = COMMAND_SCHEMAS[commandName].parse(payload);
  const admin = getSupabaseAdmin();

  if (commandName === 'notify.retry_failed') {
    return retryNotificationById(parsedPayload.notification_id, { callerRole, callerId });
  }

  const key = idempotencyKey || `${commandName}:${JSON.stringify(parsedPayload)}`;

  const { data: existing } = await admin
    .from('notifications')
    .select('*')
    .eq('idempotency_key', key)
    .maybeSingle();

  if (existing && ['SENT', 'DELIVERED'].includes(existing.status)) {
    return { skipped: true, reason: 'idempotent_already_sent', notification: existing };
  }

  let complaint = null;
  let approvalRequest = null;

  if (commandName === 'notify.admin_approval_required') {
    const { data: ar, error: arErr } = await admin
      .from('approval_requests')
      .select('*, complaint:complaints(*, student:profiles!complaints_student_id_fkey(*), department:departments(*))')
      .eq('id', parsedPayload.approval_request_id)
      .single();
    if (arErr || !ar || !ar.complaint) {
      throw Object.assign(new Error('Approval request or complaint not found.'), { statusCode: 404 });
    }
    approvalRequest = ar;
    complaint = ar.complaint;
  } else {
    const { data: c, error: cErr } = await admin
      .from('complaints')
      .select('*, student:profiles!complaints_student_id_fkey(*), department:departments(*)')
      .eq('id', parsedPayload.complaint_id)
      .single();
    if (cErr || !c) {
      throw Object.assign(new Error('Complaint not found.'), { statusCode: 404 });
    }
    complaint = c;
  }

  const adminTargetedCommands = new Set([
    'notify.admin_approval_required',
    'notify.follow_up_reminder',
    'notify.overdue_alert',
    'notify.complaint_reopened'
  ]);

  let recipients = [];
  if (adminTargetedCommands.has(commandName)) {
    const { data: admins } = await admin
      .from('profiles')
      .select('id, email, full_name, preferred_language, email_notifications_enabled')
      .in('role', ['admin', 'super_admin']);
    recipients = admins || [];
  } else if (complaint.student?.email) {
    recipients = [complaint.student];
  }

  // Also notify admins in-app when a brand-new complaint is submitted
  if (commandName === 'notify.complaint_submitted') {
    const { data: admins } = await admin
      .from('profiles')
      .select('id, email')
      .in('role', ['admin', 'super_admin']);
    for (const adm of admins || []) {
      await createInAppNotification({
        complaintId: complaint.id,
        recipientProfileId: adm.id,
        recipientEmail: adm.email,
        commandName: 'notify.complaint_submitted',
        subject: `New Complaint ${complaint.ticket_number}`,
        message: `${complaint.title} (${complaint.category} • ${complaint.location})`,
        actionUrl: `/admin/complaints?focus=${complaint.id}`,
        idempotencyKey: `inapp:new_complaint:${complaint.id}:${adm.id}`
      });
    }
  }

  if (recipients.length === 0) {
    return { skipped: true, reason: 'no_verified_recipient' };
  }

  const target = recipients[0];
  const eventName =
    commandName === 'notify.status_changed' && parsedPayload.new_status === 'RESOLVED'
      ? 'complaint_resolved'
      : COMMAND_TO_EVENT[commandName];

  let relatedTicketNumber = null;
  if (parsedPayload.related_complaint_id || complaint.duplicate_of_id) {
    const relId = parsedPayload.related_complaint_id || complaint.duplicate_of_id;
    const { data: rel } = await admin.from('complaints').select('ticket_number').eq('id', relId).maybeSingle();
    relatedTicketNumber = rel?.ticket_number || null;
  }

  const language = target.preferred_language || complaint.language || config.brevo.defaultLanguage || 'en';
  const isAdminAlert = adminTargetedCommands.has(commandName);
  const relativeActionUrl = isAdminAlert
    ? (commandName === 'notify.admin_approval_required' ? '/admin/approvals' : `/admin/complaints?focus=${complaint.id}`)
    : `/student/complaints/${complaint.id}`;

  const rendered = renderNotificationEmail(eventName, language, {
    studentName: target.full_name || 'Student',
    ticketNumber: complaint.ticket_number,
    title: complaint.title,
    category: complaint.category,
    location: complaint.location,
    status: parsedPayload.new_status || complaint.status,
    departmentName: complaint.department?.name || 'Pending Assignment',
    relatedTicketNumber,
    note: parsedPayload.note || parsedPayload.reason || parsedPayload.resolution_notes || complaint.resolution_notes || '',
    timestamp: new Date().toISOString(),
    actionUrl: `${config.appBaseUrl}${relativeActionUrl}`
  });

  // Create in-app notifications for all resolved recipients
  for (const r of recipients) {
    await createInAppNotification({
      complaintId: complaint.id,
      approvalRequestId: approvalRequest?.id || null,
      recipientProfileId: r.id,
      recipientEmail: r.email,
      commandName,
      subject: rendered.subject,
      message: parsedPayload.note || parsedPayload.reason || parsedPayload.resolution_notes || `${complaint.ticket_number}: ${complaint.status}`,
      actionUrl: relativeActionUrl,
      idempotencyKey: `inapp:${key}:${r.id}`
    });
  }

  if (!rendered.isMandatory && target.email_notifications_enabled === false) {
    return { skipped: true, reason: 'recipient_opted_out_non_mandatory' };
  }

  const provider = selectNotificationProvider();
  const auditEntry = {
    at: new Date().toISOString(),
    command: commandName,
    callerRole,
    callerId,
    action: 'DISPATCH_QUEUED'
  };

  let record = existing;
  if (!record) {
    const { data: inserted, error: insertErr } = await insertNotificationSafe(admin, {
      complaint_id: complaint.id,
      approval_request_id: approvalRequest?.id || null,
      recipient_profile_id: target.id,
      recipient_email: target.email,
      command_name: commandName,
      channel: 'email',
      event_type: eventName,
      language,
      subject: rendered.subject,
      message: rendered.textContent,
      provider: provider.name,
      status: 'QUEUED',
      idempotency_key: key,
      attempt_count: 0,
      max_attempts: 3,
      payload_meta: {
        ticket_number: complaint.ticket_number,
        event_name: eventName
      },
      audit_log: [auditEntry]
    });

    if (insertErr) throw insertErr;
    record = inserted;
  }

  return executeNotificationSend(record, {
    toEmail: target.email,
    toName: target.full_name,
    subject: rendered.subject,
    htmlContent: rendered.htmlContent,
    textContent: rendered.textContent,
    provider
  });
}

async function executeNotificationSend(record, { toEmail, toName, subject, htmlContent, textContent, provider }) {
  const admin = getSupabaseAdmin();
  const nextAttempt = (record.attempt_count || 0) + 1;

  try {
    const result = await provider.send({
      toEmail,
      toName,
      subject,
      htmlContent,
      textContent,
      headers: {
        'X-CampusResolve-Idempotency': record.idempotency_key
      }
    });

    const updatedAudit = [
      ...(record.audit_log || []),
      {
        at: new Date().toISOString(),
        attempt: nextAttempt,
        provider: result.provider,
        messageId: result.messageId,
        action: 'SENT'
      }
    ];

    const { data: updated } = await updateNotificationSafe(admin, record.id, {
      status: 'SENT',
      provider: result.provider,
      provider_message_id: result.messageId,
      attempt_count: nextAttempt,
      sent_at: new Date().toISOString(),
      next_retry_at: null,
      last_error: null,
      error_message: null,
      audit_log: updatedAudit
    });

    return { skipped: false, notification: updated };
  } catch (err) {
    const isPermanent = err instanceof NotificationProviderError && err.permanent;
    const isUncertainTimeout = err instanceof NotificationProviderError && err.uncertainTimeout;
    const exhausted = nextAttempt >= (record.max_attempts || 3);

    const newStatus = isPermanent || exhausted ? 'DEAD_LETTER' : 'FAILED';
    const backoffSeconds = Math.min(300, Math.pow(2, nextAttempt) * 15);
    const nextRetryAt =
      newStatus === 'FAILED' ? new Date(Date.now() + backoffSeconds * 1000).toISOString() : null;

    const updatedAudit = [
      ...(record.audit_log || []),
      {
        at: new Date().toISOString(),
        attempt: nextAttempt,
        provider: provider.name,
        action: newStatus,
        uncertainTimeout: isUncertainTimeout,
        error: sanitizeError(err)
      }
    ];

    const { data: updated } = await updateNotificationSafe(admin, record.id, {
      status: newStatus,
      attempt_count: nextAttempt,
      next_retry_at: nextRetryAt,
      last_error: sanitizeError(err),
      error_message: sanitizeError(err),
      audit_log: updatedAudit
    });

    if (newStatus === 'DEAD_LETTER') {
      await emitAdminDeliveryAlert({
        failedNotificationId: record.id,
        failedCommand: record.command_name,
        errorMessage: sanitizeError(err)
      });
    }

    return { skipped: false, error: sanitizeError(err), notification: updated };
  }
}

export async function retryNotificationById(notificationId, { callerRole = 'system', callerId = null } = {}) {
  const admin = getSupabaseAdmin();
  const { data: record, error } = await admin
    .from('notifications')
    .select('*, complaint:complaints(*, department:departments(*)), recipient:profiles(*)')
    .eq('id', notificationId)
    .single();

  if (error || !record) {
    throw Object.assign(new Error('Notification record not found.'), { statusCode: 404 });
  }

  if (['SENT', 'DELIVERED'].includes(record.status)) {
    return { skipped: true, reason: 'already_sent_or_delivered', notification: record };
  }

  if (record.channel === 'sms') {
    const smsProvider = selectSmsProvider();
    if (!smsProvider.isConfigured() || !record.recipient_phone) {
      return { skipped: true, reason: 'sms_credentials_or_phone_missing', notification: record };
    }
    const nextAttempt = (record.attempt_count || 0) + 1;
    try {
      const res = await smsProvider.sendSms({
        toPhone: record.recipient_phone,
        content: record.message || record.subject
      });
      const { data: upd } = await admin
        .from('notifications')
        .update({
          status: 'SENT',
          provider: res.provider,
          provider_message_id: res.messageId,
          attempt_count: nextAttempt,
          sent_at: new Date().toISOString(),
          next_retry_at: null,
          last_error: null,
          error_message: null
        })
        .eq('id', record.id)
        .select()
        .single();
      return { skipped: false, notification: upd };
    } catch (err) {
      const exhausted = nextAttempt >= (record.max_attempts || 3);
      const { data: upd } = await admin
        .from('notifications')
        .update({
          status: exhausted ? 'DEAD_LETTER' : 'FAILED',
          attempt_count: nextAttempt,
          last_error: sanitizeError(err),
          error_message: sanitizeError(err),
          next_retry_at: exhausted ? null : new Date(Date.now() + 60000).toISOString()
        })
        .eq('id', record.id)
        .select()
        .single();
      return { skipped: false, error: sanitizeError(err), notification: upd };
    }
  }

  const eventName = record.payload_meta?.event_name || COMMAND_TO_EVENT[record.command_name] || 'complaint_submitted';
  const complaint = record.complaint;
  const rendered = renderNotificationEmail(eventName, record.language || 'en', {
    studentName: record.recipient?.full_name || 'Student',
    ticketNumber: complaint?.ticket_number || record.payload_meta?.ticket_number || 'N/A',
    title: complaint?.title || 'Campus Support Ticket',
    category: complaint?.category || 'General',
    location: complaint?.location || 'Campus',
    status: complaint?.status || 'OPEN',
    departmentName: complaint?.department?.name || 'Pending Assignment',
    note: complaint?.resolution_notes || '',
    timestamp: new Date().toISOString(),
    actionUrl: `${config.appBaseUrl}/student`
  });

  const provider = selectNotificationProvider();
  record.audit_log = [
    ...(record.audit_log || []),
    {
      at: new Date().toISOString(),
      action: 'MANUAL_OR_SCHEDULED_RETRY',
      callerRole,
      callerId
    }
  ];

  return executeNotificationSend(record, {
    toEmail: record.recipient_email,
    toName: record.recipient?.full_name || record.recipient_email,
    subject: rendered.subject,
    htmlContent: rendered.htmlContent,
    textContent: rendered.textContent,
    provider
  });
}

export async function dispatchSmsNotification({
  complaint,
  eventName,
  note = '',
  callerRole = 'system',
  callerId = null,
  idempotencyKey
}) {
  if (!isSupabaseConfigured() || !complaint?.student) {
    return { skipped: true, reason: 'missing_student_context' };
  }

  const student = complaint.student;
  if (student.sms_notifications_enabled === false) {
    return { skipped: true, reason: 'student_opted_out_sms' };
  }

  const admin = getSupabaseAdmin();
  const key = idempotencyKey || `sms:${eventName}:${complaint.id}:${complaint.reopened_count || 0}`;

  const { data: existing } = await admin
    .from('notifications')
    .select('*')
    .eq('idempotency_key', key)
    .maybeSingle();

  if (existing && ['SENT', 'DELIVERED'].includes(existing.status)) {
    return { skipped: true, reason: 'idempotent_already_sent', notification: existing };
  }

  const smsText = renderNotificationSms(eventName, {
    studentName: student.full_name || 'Student',
    ticketNumber: complaint.ticket_number,
    complaintId: complaint.ticket_number || complaint.id,
    title: complaint.title,
    departmentName: complaint.department?.name || 'Campus Administration',
    status: complaint.status,
    note
  });

  const phone = normalizePhoneNumber(student.phone);
  const smsProvider = selectSmsProvider();

  if (!phone || !smsProvider.isConfigured()) {
    const skipReason = !phone
      ? 'Student phone number not registered in profile.'
      : 'SMS provider credentials (BREVO_SMS_SENDER / TWILIO_*) not configured.';
    const { data: skippedRow } = await insertNotificationSafe(
      admin,
      {
        complaint_id: complaint.id,
        recipient_profile_id: student.id,
        recipient_email: student.email || 'sms-only@campusresolve.local',
        recipient_phone: phone || student.phone || null,
        command_name: `sms.${eventName}`,
        channel: 'sms',
        event_type: eventName,
        language: 'en',
        subject: `SMS (${eventName}) — ${complaint.ticket_number}`,
        message: smsText,
        provider: smsProvider.name,
        status: 'SKIPPED_NO_CREDENTIALS',
        idempotency_key: key,
        last_error: skipReason,
        error_message: skipReason,
        payload_meta: { ticket_number: complaint.ticket_number, event_name: eventName, intended_channel: 'sms', recipient_phone: phone || null },
        audit_log: [{ at: new Date().toISOString(), action: 'SKIPPED', reason: skipReason, callerRole, callerId }]
      },
      { upsert: true }
    );

    return { skipped: true, reason: skipReason, notification: skippedRow };
  }

  let record = existing;
  if (!record) {
    const { data: inserted, error: insErr } = await insertNotificationSafe(admin, {
      complaint_id: complaint.id,
      recipient_profile_id: student.id,
      recipient_email: student.email || 'sms-only@campusresolve.local',
      recipient_phone: phone,
      command_name: `sms.${eventName}`,
      channel: 'sms',
      event_type: eventName,
      language: 'en',
      subject: `SMS (${eventName}) — ${complaint.ticket_number}`,
      message: smsText,
      provider: smsProvider.name,
      status: 'QUEUED',
      idempotency_key: key,
      attempt_count: 0,
      max_attempts: 3,
      payload_meta: { ticket_number: complaint.ticket_number, event_name: eventName, intended_channel: 'sms', recipient_phone: phone },
      audit_log: [{ at: new Date().toISOString(), action: 'SMS_QUEUED', callerRole, callerId }]
    });
    if (insErr) throw insErr;
    record = inserted;
  }

  const nextAttempt = (record.attempt_count || 0) + 1;
  try {
    const result = await smsProvider.sendSms({ toPhone: phone, content: smsText });
    const { data: updated } = await updateNotificationSafe(admin, record.id, {
      status: 'SENT',
      provider: result.provider,
      provider_message_id: result.messageId,
      attempt_count: nextAttempt,
      sent_at: new Date().toISOString(),
      next_retry_at: null,
      last_error: null,
      error_message: null,
      audit_log: [
        ...(record.audit_log || []),
        { at: new Date().toISOString(), attempt: nextAttempt, provider: result.provider, messageId: result.messageId, action: 'SENT' }
      ]
    });
    return { skipped: false, notification: updated };
  } catch (err) {
    const isPermanent = err instanceof NotificationProviderError && err.permanent;
    const exhausted = nextAttempt >= (record.max_attempts || 3);
    const newStatus = isPermanent || exhausted ? 'DEAD_LETTER' : 'FAILED';
    const nextRetryAt =
      newStatus === 'FAILED' ? new Date(Date.now() + Math.min(300, Math.pow(2, nextAttempt) * 15) * 1000).toISOString() : null;

    const { data: updated } = await updateNotificationSafe(admin, record.id, {
      status: newStatus,
      attempt_count: nextAttempt,
      next_retry_at: nextRetryAt,
      last_error: sanitizeError(err),
      error_message: sanitizeError(err),
      audit_log: [
        ...(record.audit_log || []),
        { at: new Date().toISOString(), attempt: nextAttempt, provider: smsProvider.name, action: newStatus, error: sanitizeError(err) }
      ]
    });
    return { skipped: false, error: sanitizeError(err), notification: updated };
  }
}

export async function processDueNotificationRetries() {
  if (!isSupabaseConfigured()) return;
  const admin = getSupabaseAdmin();
  const { data: due } = await admin
    .from('notifications')
    .select('id')
    .in('status', ['FAILED', 'DEFERRED'])
    .lte('next_retry_at', new Date().toISOString())
    .limit(10);

  if (!due?.length) return;
  for (const item of due) {
    await retryNotificationById(item.id, { callerRole: 'system' }).catch(() => {});
  }
}

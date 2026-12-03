import express from 'express';
import { z } from 'zod';
import { config, isSupabaseConfigured } from '../config.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import { requireAuth, requireInternalAdkSecret, timingSafeCompare } from '../middleware/auth.js';
import { notificationCommandLimiter } from '../middleware/rateLimit.js';
import { dispatchNotificationCommand } from '../services/brevo/commandService.js';

const router = express.Router();

// Authenticated In-App Notifications for Student & Admin Bell
router.get('/in-app', requireAuth, async (req, res, next) => {
  try {
    if (!isSupabaseConfigured()) {
      return res.json({ notifications: [], unreadCount: 0 });
    }
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('notifications')
      .select('id, complaint_id, subject, message, action_url, is_read, created_at, command_name')
      .eq('recipient_profile_id', req.user.id)
      .eq('channel', 'in_app')
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      return res.json({ notifications: [], unreadCount: 0 });
    }
    const list = data || [];
    const unreadCount = list.filter((n) => !n.is_read).length;
    return res.json({ notifications: list, unreadCount });
  } catch (err) {
    return next(err);
  }
});

// Full multi-channel (Email, SMS, In-App) notification history for signed-in user
router.get('/history', requireAuth, async (req, res, next) => {
  try {
    if (!isSupabaseConfigured()) {
      return res.json({ notifications: [] });
    }
    const admin = getSupabaseAdmin();
    let { data, error } = await admin
      .from('notifications')
      .select('id, complaint_id, channel, event_type, command_name, recipient_email, recipient_phone, subject, message, status, provider, provider_message_id, last_error, error_message, sent_at, delivered_at, created_at, complaint:complaints(ticket_number, title)')
      .eq('recipient_profile_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) {
      const fb = await admin
        .from('notifications')
        .select('id, complaint_id, channel, command_name, recipient_email, subject, message, status, provider, provider_message_id, last_error, payload_meta, sent_at, delivered_at, created_at, complaint:complaints(ticket_number, title)')
        .eq('recipient_profile_id', req.user.id)
        .order('created_at', { ascending: false })
        .limit(100);
      data = fb.data;
      error = fb.error;
    }
    if (error) return res.json({ notifications: [] });
    return res.json({ notifications: data || [] });
  } catch (err) {
    return next(err);
  }
});

router.patch('/in-app/:id/read', requireAuth, async (req, res, next) => {
  try {
    if (!z.string().uuid().safeParse(req.params.id).success) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }
    const admin = getSupabaseAdmin();
    await admin
      .from('notifications')
      .update({ is_read: true, status: 'READ', read_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('recipient_profile_id', req.user.id)
      .eq('channel', 'in_app');
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/in-app/read-all', requireAuth, async (req, res, next) => {
  try {
    const admin = getSupabaseAdmin();
    await admin
      .from('notifications')
      .update({ is_read: true, status: 'READ', read_at: new Date().toISOString() })
      .eq('recipient_profile_id', req.user.id)
      .eq('channel', 'in_app')
      .eq('is_read', false);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

const internalNotifySchema = z.object({
  command_name: z.string().min(3).max(80),
  payload: z.record(z.any()),
  idempotency_key: z.string().min(6).max(180).optional()
});

// Trusted internal endpoint invoked by Google ADK workflow tools
router.post('/internal/command', notificationCommandLimiter, requireInternalAdkSecret, async (req, res, next) => {
  try {
    const parsed = internalNotifySchema.parse(req.body);
    const result = await dispatchNotificationCommand({
      commandName: parsed.command_name,
      payload: parsed.payload,
      callerRole: 'adk_agent',
      callerId: 'google-adk-orchestrator',
      idempotencyKey: parsed.idempotency_key
    });
    return res.json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid notification command payload.' });
    }
    return next(err);
  }
});

// Brevo Transactional Webhook Receiver (verifies Bearer token or configured custom header)
router.post('/webhook/brevo', async (req, res, next) => {
  try {
    if (!config.brevo.webhookSecret) {
      return res.status(503).json({ error: 'Brevo webhook secret is not configured.' });
    }

    const authHeader = req.headers.authorization || '';
    const customHeader = req.headers[config.brevo.webhookHeader] || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    const validBearer = bearerToken && timingSafeCompare(bearerToken, config.brevo.webhookSecret);
    const validCustom = typeof customHeader === 'string' && customHeader && timingSafeCompare(customHeader, config.brevo.webhookSecret);

    if (!validBearer && !validCustom) {
      return res.status(401).json({ error: 'Invalid Brevo webhook authentication.' });
    }

    if (!isSupabaseConfigured()) {
      return res.status(503).json({ error: 'Database not configured.' });
    }

    const eventPayload = req.body || {};
    const eventType = String(eventPayload.event || '').toLowerCase();
    const messageId = eventPayload['message-id'] || eventPayload.messageId || null;

    if (!eventType || !messageId) {
      return res.status(400).json({ error: 'Missing required Brevo webhook event or message-id.' });
    }

    const EVENT_TO_STATUS = {
      delivered: 'DELIVERED',
      deferred: 'DEFERRED',
      soft_bounce: 'BOUNCED',
      hard_bounce: 'BOUNCED',
      blocked: 'BLOCKED',
      invalid_email: 'BOUNCED',
      complaint: 'BLOCKED',
      spam: 'BLOCKED',
      error: 'FAILED'
    };

    const mappedStatus = EVENT_TO_STATUS[eventType];
    if (!mappedStatus) {
      return res.status(200).json({ ignored: true, event: eventType });
    }

    const admin = getSupabaseAdmin();
    const { data: notification } = await admin
      .from('notifications')
      .select('*')
      .eq('provider_message_id', messageId)
      .maybeSingle();

    if (!notification) {
      return res.status(202).json({ accepted: true, matched: false });
    }

    const updatedAudit = [
      ...(notification.audit_log || []),
      {
        at: new Date().toISOString(),
        action: `WEBHOOK_${eventType.toUpperCase()}`,
        reason: eventPayload.reason ? String(eventPayload.reason).slice(0, 250) : undefined
      }
    ];

    const updates = {
      status: mappedStatus,
      audit_log: updatedAudit
    };
    if (mappedStatus === 'DELIVERED') {
      updates.delivered_at = new Date().toISOString();
    }
    if (['BOUNCED', 'BLOCKED', 'FAILED'].includes(mappedStatus) && eventPayload.reason) {
      updates.last_error = String(eventPayload.reason).slice(0, 350);
    }

    await admin.from('notifications').update(updates).eq('id', notification.id);
    return res.status(200).json({ accepted: true, matched: true, status: mappedStatus });
  } catch (err) {
    return next(err);
  }
});

export default router;

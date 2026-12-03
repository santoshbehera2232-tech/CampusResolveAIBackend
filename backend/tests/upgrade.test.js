import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNotificationEmail, renderNotificationSms } from '../src/services/brevo/templates.js';
import { normalizePhoneNumber } from '../src/services/brevo/providers.js';
import { resolveTransitionEventType } from '../src/services/workflowAutomation.js';

test('Workflow A (In Progress) Email & SMS templates include exact required copy and placeholders', () => {
  const email = renderNotificationEmail('status_in_progress', 'en', {
    studentName: 'Aarav Patel',
    ticketNumber: 'CMP-2026-00042',
    title: 'Hostel B Water Leak',
    category: 'Water',
    location: 'Hostel B',
    status: 'IN PROGRESS',
    departmentName: 'Plumbing & Water Works',
    actionUrl: 'https://campus-resolve-ai-frontend-89nn.vercel.app/student/complaints/123'
  });

  assert.equal(email.subject, 'Your Campus Complaint Is Now Being Processed — CampusResolve AI');
  assert.match(email.textContent, /Hello Aarav Patel,/);
  assert.match(email.textContent, /CMP-2026-00042/);
  assert.match(email.textContent, /Plumbing & Water Works/);

  const sms = renderNotificationSms('status_in_progress', {
    studentName: 'Aarav Patel',
    ticketNumber: 'CMP-2026-00042',
    title: 'Hostel B Water Leak',
    departmentName: 'Plumbing & Water Works'
  });
  assert.equal(
    sms,
    'Hello Aarav Patel, your complaint #CMP-2026-00042 regarding Hostel B Water Leak is now being processed by the Plumbing & Water Works department. Track its progress through CampusResolve AI.'
  );
});

test('Workflow B (Resolved) Email & SMS templates include exact required copy and resolution summary', () => {
  const email = renderNotificationEmail('complaint_resolved', 'en', {
    studentName: 'Priya Das',
    ticketNumber: 'CMP-2026-00099',
    title: 'Lab Wi-Fi Down',
    category: 'Wi-Fi',
    location: 'CSE Lab 2',
    status: 'RESOLVED',
    departmentName: 'Campus Wi-Fi & Network',
    note: 'Replaced damaged PoE switch port.',
    actionUrl: 'https://campus-resolve-ai-frontend-89nn.vercel.app/student/complaints/456'
  });

  assert.equal(email.subject, 'Your Campus Complaint Has Been Successfully Resolved!');
  assert.match(email.textContent, /Hello Priya Das,/);
  assert.match(email.textContent, /Replaced damaged PoE switch port\./);

  const sms = renderNotificationSms('complaint_resolved', {
    studentName: 'Priya Das',
    ticketNumber: 'CMP-2026-00099',
    note: 'Replaced damaged PoE switch port.'
  });
  assert.equal(
    sms,
    'Good news Priya Das! Your complaint #CMP-2026-00099 has been marked RESOLVED. Replaced damaged PoE switch port. Thank you for using CampusResolve AI.'
  );
});

test('Transition event resolver ignores identical status and normalizes phone numbers safely', () => {
  assert.equal(resolveTransitionEventType('IN PROGRESS', 'IN PROGRESS'), null);
  assert.equal(resolveTransitionEventType('PENDING APPROVAL', 'IN PROGRESS'), 'status_in_progress');
  assert.equal(resolveTransitionEventType('IN PROGRESS', 'RESOLVED'), 'complaint_resolved');

  assert.equal(normalizePhoneNumber('9876543210', '+91'), '+919876543210');
  assert.equal(normalizePhoneNumber('+91 98765-43210', '+91'), '+919876543210');
  assert.equal(normalizePhoneNumber('invalid', '+91'), '');
});

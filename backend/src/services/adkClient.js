import { config } from '../config.js';

async function callAdk(path, method = 'GET', body = null, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.adkServiceUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Secret': config.adkInternalSecret
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.detail || data.error || `ADK service error (${res.status})`);
      err.statusCode = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkAdkHealth() {
  return callAdk('/health', 'GET', null, 4000);
}

export async function startAdkComplaintWorkflow({ complaintId, idempotencyKey }) {
  return callAdk('/adk/workflows/start', 'POST', {
    complaint_id: complaintId,
    idempotency_key: idempotencyKey
  }, 15000);
}

export async function resumeAdkComplaintWorkflow({ complaintId, approvalRequestId, decision, adminId, reason, departmentId, priority }) {
  return callAdk('/adk/workflows/resume', 'POST', {
    complaint_id: complaintId,
    approval_request_id: approvalRequestId,
    decision,
    admin_id: adminId,
    reason: reason || null,
    approved_department_id: departmentId || null,
    approved_priority: priority || null
  }, 15000);
}

export async function getAdkWorkflowStatus(complaintId) {
  return callAdk(`/adk/workflows/${complaintId}`, 'GET', null, 6000);
}

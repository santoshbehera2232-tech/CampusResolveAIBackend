import difflib
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
import httpx
from supabase import Client, create_client

from adk_service.config import (
    ADK_INTERNAL_SECRET,
    EXPRESS_BACKEND_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_URL,
    is_supabase_configured,
)

_supabase_client: Optional[Client] = None


def get_supabase() -> Client:
    global _supabase_client
    if not is_supabase_configured():
        raise RuntimeError("Supabase is not configured in .env for ADK service.")
    if _supabase_client is None:
        _supabase_client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    return _supabase_client


def log_agent_node(
    *,
    complaint_id: str,
    workflow_run_id: str,
    node_name: str,
    agent_name: str,
    status: str,
    attempt: int = 1,
    input_ref: Optional[dict[str, Any]] = None,
    output_ref: Optional[dict[str, Any]] = None,
    error_summary: Optional[str] = None,
    started_at: Optional[datetime] = None,
    ended_at: Optional[datetime] = None,
) -> None:
    """Persist structured node execution telemetry without logging secrets or raw sensitive text."""
    sb = get_supabase()
    now = datetime.now(timezone.utc)
    start_dt = started_at or now
    end_dt = ended_at or (now if status in {"COMPLETED", "FAILED", "SKIPPED", "WAITING", "DEAD_LETTER"} else None)
    duration_ms = int((end_dt - start_dt).total_seconds() * 1000) if end_dt else None

    sb.table("agent_logs").insert(
        {
            "complaint_id": complaint_id,
            "workflow_run_id": workflow_run_id,
            "node_name": node_name,
            "agent_name": agent_name,
            "status": status,
            "attempt": attempt,
            "input_ref": input_ref or {},
            "output_ref": output_ref or {},
            "error_summary": (error_summary or "")[:400] or None,
            "started_at": start_dt.isoformat(),
            "ended_at": end_dt.isoformat() if end_dt else None,
            "duration_ms": duration_ms,
        }
    ).execute()


def fetch_and_validate_complaint(complaint_id: str) -> dict[str, Any]:
    """Tool: Fetch complaint record from Supabase and validate required fields."""
    sb = get_supabase()
    resp = (
        sb.table("complaints")
        .select("id, ticket_number, student_id, title, description, location, category, language, status, urgency, workflow_status, workflow_run_id, assigned_department_id")
        .eq("id", complaint_id)
        .single()
        .execute()
    )
    complaint = resp.data
    if not complaint:
        raise ValueError(f"Complaint {complaint_id} not found.")
    if not complaint.get("title") or not complaint.get("description") or not complaint.get("location"):
        raise ValueError(f"Complaint {complaint_id} missing mandatory fields.")
    return complaint


def search_related_complaints(
    complaint_id: str,
    category: str,
    location: str,
    title: str,
    description: str,
) -> list[dict[str, Any]]:
    """ADK Tool: Search existing active/recent complaints in Supabase for duplicate & related matching."""
    sb = get_supabase()
    resp = (
        sb.table("complaints")
        .select("id, ticket_number, title, description, location, category, status, created_at")
        .neq("id", complaint_id)
        .in_("status", ["OPEN", "PENDING APPROVAL", "ASSIGNED", "IN PROGRESS"])
        .order("created_at", desc=True)
        .limit(40)
        .execute()
    )
    candidates = resp.data or []
    target_text = f"{title} {description} {location}".lower()
    loc_lower = location.lower().strip()

    scored: list[dict[str, Any]] = []
    for row in candidates:
        row_text = f"{row.get('title', '')} {row.get('description', '')} {row.get('location', '')}".lower()
        text_ratio = difflib.SequenceMatcher(None, target_text[:500], row_text[:500]).ratio()
        cat_match = 0.25 if row.get("category") == category else 0.0
        loc_match = 0.20 if (loc_lower and loc_lower in row.get("location", "").lower()) else 0.0
        combined = round(min(1.0, text_ratio * 0.65 + cat_match + loc_match), 3)
        if combined >= 0.35 or (row.get("category") == category and loc_match > 0):
            scored.append(
                {
                    "id": row["id"],
                    "ticket_number": row["ticket_number"],
                    "title": row["title"],
                    "location": row["location"],
                    "category": row["category"],
                    "status": row["status"],
                    "similarity_score": combined,
                }
            )
    scored.sort(key=lambda x: x["similarity_score"], reverse=True)
    return scored[:8]


def fetch_departments_and_availability() -> list[dict[str, Any]]:
    """ADK Tool: Fetch real campus departments and current operational capacity from Supabase."""
    sb = get_supabase()
    resp = (
        sb.table("departments")
        .select("id, code, name, description, categories, is_available, availability_notes, active_ticket_count, max_concurrent_tickets, sla_hours, fallback_department_id")
        .order("name")
        .execute()
    )
    rows = resp.data or []
    for r in rows:
        r["has_capacity"] = bool(r.get("is_available")) and (
            int(r.get("active_ticket_count", 0)) < int(r.get("max_concurrent_tickets", 25))
        )
    return rows


def create_approval_request_record(
    *,
    complaint_id: str,
    proposed_department_id: str,
    alternative_department_id: Optional[str],
    proposed_priority: str,
    proposed_steps: list[str],
    investigation_summary: dict[str, Any],
    ai_confidence: float,
    workflow_run_id: str,
    checkpoint_state: dict[str, Any],
) -> dict[str, Any]:
    """Persist PENDING approval request and pause workflow cleanly."""
    sb = get_supabase()
    idem_key = f"approval:{complaint_id}:{workflow_run_id}"

    existing = sb.table("approval_requests").select("*").eq("idempotency_key", idem_key).maybe_single().execute()
    if existing.data:
        return existing.data

    created = (
        sb.table("approval_requests")
        .insert(
            {
                "complaint_id": complaint_id,
                "proposed_department_id": proposed_department_id,
                "alternative_department_id": alternative_department_id,
                "proposed_priority": proposed_priority,
                "proposed_steps": proposed_steps,
                "investigation_summary": investigation_summary,
                "ai_confidence": round(float(ai_confidence), 3),
                "status": "PENDING",
                "idempotency_key": idem_key,
            }
        )
        .execute()
    )
    ar = created.data[0]

    sb.table("complaints").update(
        {
            "status": "PENDING APPROVAL",
            "urgency": proposed_priority,
            "workflow_status": "WAITING_APPROVAL",
            "workflow_checkpoint": checkpoint_state,
        }
    ).eq("id", complaint_id).execute()

    sb.table("complaint_history").insert(
        {
            "complaint_id": complaint_id,
            "actor_role": "adk_agent",
            "event_type": "APPROVAL_REQUEST_CREATED",
            "from_status": "OPEN",
            "to_status": "PENDING APPROVAL",
            "note": "Google ADK Resolution Planning Agent submitted assignment proposal for administrator approval.",
            "metadata": {"approval_request_id": ar["id"], "proposed_department_id": proposed_department_id},
        }
    ).execute()

    return ar


def read_admin_decision(approval_request_id: str) -> dict[str, Any]:
    """Tool: Read verified administrator decision from Supabase approval_requests."""
    sb = get_supabase()
    resp = sb.table("approval_requests").select("*").eq("id", approval_request_id).single().execute()
    ar = resp.data
    if not ar:
        raise ValueError(f"Approval request {approval_request_id} not found.")
    if ar["status"] == "PENDING" or not ar.get("decided_by"):
        raise PermissionError("Approval request has not been decided by an authenticated administrator.")
    # Verify actor really is an admin
    prof = sb.table("profiles").select("id, role").eq("id", ar["decided_by"]).single().execute()
    if not prof.data or prof.data.get("role") not in {"admin", "super_admin"}:
        raise PermissionError("Decision actor does not hold administrator role.")
    return ar


def assign_approved_ticket_tx(
    *,
    complaint_id: str,
    approval_request_id: str,
    department_id: str,
    urgency: str,
    admin_id: str,
    note: str,
) -> dict[str, Any]:
    """Tool: Transactionally assign approved ticket via Supabase RPC."""
    sb = get_supabase()
    resp = sb.rpc(
        "assign_complaint_ticket_tx",
        {
            "p_complaint_id": complaint_id,
            "p_approval_request_id": approval_request_id,
            "p_department_id": department_id,
            "p_urgency": urgency,
            "p_actor_id": admin_id,
            "p_note": note,
        },
    ).execute()
    return resp.data


def invoke_notification_command(
    command_name: str,
    payload: dict[str, Any],
    idempotency_key: str,
) -> dict[str, Any]:
    """Tool: Invoke authenticated Express Brevo notification command endpoint."""
    last_err: Optional[Exception] = None
    for attempt in range(1, 4):
        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(
                    f"{EXPRESS_BACKEND_URL}/api/notifications/internal/command",
                    headers={
                        "Content-Type": "application/json",
                        "X-Internal-Secret": ADK_INTERNAL_SECRET,
                    },
                    json={
                        "command_name": command_name,
                        "payload": payload,
                        "idempotency_key": idempotency_key,
                    },
                )
                if resp.status_code < 400:
                    return resp.json()
                last_err = RuntimeError(f"Notify command failed ({resp.status_code}): {resp.text[:200]}")
        except Exception as exc:
            last_err = exc
        time.sleep(attempt * 1.0)
    return {"error": str(last_err)}


def process_scheduled_followups() -> dict[str, int]:
    """Scheduled Follow-up Agent check: reminds on unresolved tickets, escalates overdue tickets, and stops when resolved/closed."""
    if not is_supabase_configured():
        return {"checked": 0, "reminded": 0, "escalated": 0}
    sb = get_supabase()
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    # 1. Escalate overdue tickets past SLA due_at
    escalated = 0
    try:
        overdue_resp = (
            sb.table("complaints")
            .select("id, ticket_number, status, due_at, overdue_escalated")
            .in_("status", ["ASSIGNED", "IN PROGRESS", "REOPENED"])
            .eq("overdue_escalated", False)
            .lte("due_at", now_iso)
            .limit(15)
            .execute()
        )
        for c in overdue_resp.data or []:
            sb.table("complaints").update({"overdue_escalated": True}).eq("id", c["id"]).execute()
            sb.table("complaint_history").insert(
                {
                    "complaint_id": c["id"],
                    "actor_role": "adk_agent",
                    "event_type": "OVERDUE_ESCALATED",
                    "from_status": c["status"],
                    "to_status": c["status"],
                    "note": "Follow-up Agent escalated ticket as overdue past SLA deadline.",
                }
            ).execute()
            invoke_notification_command(
                "notify.overdue_alert",
                {"complaint_id": c["id"]},
                f"notify.overdue_alert:{c['id']}",
            )
            escalated += 1
    except Exception:
        # Gracefully skip if migration 004 due_at/overdue_escalated columns are not yet applied
        pass

    # 2. Periodic follow-up reminders
    resp = (
        sb.table("complaints")
        .select("id, ticket_number, status, follow_up_count")
        .in_("status", ["ASSIGNED", "IN PROGRESS", "REOPENED"])
        .lte("next_follow_up_at", now_iso)
        .limit(15)
        .execute()
    )
    rows = resp.data or []
    reminded = 0
    for c in rows:
        next_count = int(c.get("follow_up_count", 0)) + 1
        next_due = (now + timedelta(hours=24)).isoformat()
        sb.table("complaints").update(
            {
                "follow_up_count": next_count,
                "next_follow_up_at": next_due,
            }
        ).eq("id", c["id"]).execute()

        sb.table("complaint_history").insert(
            {
                "complaint_id": c["id"],
                "actor_role": "adk_agent",
                "event_type": "FOLLOW_UP_REMINDER",
                "from_status": c["status"],
                "to_status": c["status"],
                "note": f"ADK Follow-up Agent triggered scheduled progress check #{next_count}.",
            }
        ).execute()

        invoke_notification_command(
            "notify.follow_up_reminder",
            {"complaint_id": c["id"]},
            f"notify.follow_up_reminder:{c['id']}:{next_count}",
        )
        reminded += 1
    return {"checked": len(rows), "reminded": reminded, "escalated": escalated}

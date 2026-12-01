import uuid
from datetime import datetime, timezone
from typing import Any
from google.adk import Context, Runner, Workflow
from google.adk.sessions import InMemorySessionService
from google.adk.workflow import RetryConfig, START, node
from google.genai import types

from adk_service.agents import (
    build_admin_coordination_agent,
    build_investigation_agent,
    build_priority_assessment_agent,
    build_resolution_planning_agent,
    build_understanding_agent,
    run_adk_structured_agent,
)
from adk_service.schemas import (
    AdminCoordinationOutput,
    InvestigationOutput,
    PriorityAssessmentOutput,
    ResolutionPlanOutput,
    UnderstandingOutput,
    WorkflowResumeRequest,
)
from adk_service.tools import (
    assign_approved_ticket_tx,
    create_approval_request_record,
    fetch_and_validate_complaint,
    get_supabase,
    invoke_notification_command,
    log_agent_node,
    read_admin_decision,
)


RETRY_POLICY = RetryConfig(max_attempts=3, initial_delay=1.0, backoff_multiplier=2.0)


@node(name="validate_and_normalize", retry_config=RETRY_POLICY, timeout=15.0)
async def validate_and_normalize_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    started = datetime.now(timezone.utc)
    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="validate_and_normalize",
        agent_name="DeterministicValidator",
        status="STARTED",
        input_ref={"complaint_id": complaint_id},
        started_at=started,
    )
    try:
        complaint = fetch_and_validate_complaint(complaint_id)
        get_supabase().table("complaints").update(
            {"workflow_run_id": run_id, "workflow_status": "RUNNING"}
        ).eq("id", complaint_id).execute()

        ctx.state["complaint"] = complaint
        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="validate_and_normalize",
            agent_name="DeterministicValidator",
            status="COMPLETED",
            output_ref={"ticket_number": complaint["ticket_number"], "language": complaint["language"]},
            started_at=started,
        )
        return {"validated": True, "ticket_number": complaint["ticket_number"]}
    except Exception as exc:
        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="validate_and_normalize",
            agent_name="DeterministicValidator",
            status="FAILED",
            error_summary=str(exc),
            started_at=started,
        )
        raise


@node(name="complaint_understanding", retry_config=RETRY_POLICY, timeout=90.0)
async def complaint_understanding_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    complaint = ctx.state["complaint"]
    started = datetime.now(timezone.utc)

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="complaint_understanding",
        agent_name="Agent 1: Complaint Understanding (ADK)",
        status="STARTED",
        input_ref={"category": complaint["category"], "language": complaint["language"]},
        started_at=started,
    )
    try:
        prompt = (
            f"Complaint ID: {complaint['id']}\n"
            f"Declared Language: {complaint['language']}\n"
            f"Declared Category: {complaint['category']}\n"
            f"Location: {complaint['location']}\n"
            f"Title: {complaint['title']}\n"
            f"Description: {complaint['description']}\n"
        )
        result: UnderstandingOutput = await run_adk_structured_agent(
            build_understanding_agent(),
            prompt,
            UnderstandingOutput,
            session_id=f"{run_id}:understanding",
        )
        result_dict = result.model_dump()
        ctx.state["understanding"] = result_dict

        get_supabase().table("complaints").update(
            {
                "ai_summary": result.concise_summary,
                "ai_understanding": result_dict,
                "urgency": result.urgency,
            }
        ).eq("id", complaint_id).execute()

        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="complaint_understanding",
            agent_name="Agent 1: Complaint Understanding (ADK)",
            status="COMPLETED",
            output_ref={
                "detected_language": result.detected_language,
                "urgency": result.urgency,
                "confidence": result.confidence,
            },
            started_at=started,
        )
        return result_dict
    except Exception as exc:
        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="complaint_understanding",
            agent_name="Agent 1: Complaint Understanding (ADK)",
            status="FAILED",
            error_summary=str(exc),
            started_at=started,
        )
        raise


@node(name="investigation", retry_config=RETRY_POLICY, timeout=90.0)
async def investigation_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    complaint = ctx.state["complaint"]
    understanding = ctx.state["understanding"]
    started = datetime.now(timezone.utc)

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="investigation",
        agent_name="Agent 2: Investigation (ADK)",
        status="STARTED",
        input_ref={"category": understanding["normalized_category"]},
        started_at=started,
    )
    try:
        prompt = (
            f"Investigate potential duplicate or related complaints in Supabase.\n"
            f"complaint_id: {complaint['id']}\n"
            f"category: {understanding['normalized_category']}\n"
            f"location: {complaint['location']}\n"
            f"title: {complaint['title']}\n"
            f"description: {understanding['concise_summary']}\n"
        )
        result: InvestigationOutput = await run_adk_structured_agent(
            build_investigation_agent(),
            prompt,
            InvestigationOutput,
            session_id=f"{run_id}:investigation",
        )
        result_dict = result.model_dump()
        ctx.state["investigation"] = result_dict

        get_supabase().table("complaints").update(
            {"ai_investigation": result_dict}
        ).eq("id", complaint_id).execute()

        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="investigation",
            agent_name="Agent 2: Investigation (ADK)",
            status="COMPLETED",
            output_ref={
                "duplicate_recommendation": result.duplicate_recommendation,
                "match_count": len(result.matching_complaint_ids),
                "top_match_id": result.top_match_id,
            },
            started_at=started,
        )
        return result_dict
    except Exception as exc:
        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="investigation",
            agent_name="Agent 2: Investigation (ADK)",
            status="FAILED",
            error_summary=str(exc),
            started_at=started,
        )
        raise


@node(name="duplicate_decision_gate")
async def duplicate_decision_gate_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    inv = ctx.state["investigation"]
    rec = inv.get("duplicate_recommendation", "NONE")
    top_match = inv.get("top_match_id")

    is_dup = rec == "EXACT_DUPLICATE" and bool(top_match)
    route = "duplicate_stop" if is_dup else "proceed"
    ctx.route = route

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="duplicate_decision_gate",
        agent_name="DeterministicDuplicateGate",
        status="COMPLETED",
        input_ref={"duplicate_recommendation": rec, "top_match_id": top_match},
        output_ref={"route": route},
    )
    return {"route": route}


@node(name="handle_duplicate_stop")
async def handle_duplicate_stop_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    inv = ctx.state["investigation"]
    top_match = inv.get("top_match_id")

    sb = get_supabase()
    sb.table("complaints").update(
        {
            "status": "DUPLICATE",
            "duplicate_of_id": top_match,
            "workflow_status": "DUPLICATE_STOPPED",
            "next_follow_up_at": None,
        }
    ).eq("id", complaint_id).execute()

    sb.table("complaint_history").insert(
        {
            "complaint_id": complaint_id,
            "actor_role": "adk_agent",
            "event_type": "DUPLICATE_DETECTED_STOP",
            "from_status": "OPEN",
            "to_status": "DUPLICATE",
            "note": f"Stopped new ticket creation. Linked to existing complaint ({top_match}). Rationale: {inv.get('similarity_rationale', '')}",
            "metadata": {"duplicate_of_id": top_match},
        }
    ).execute()

    invoke_notification_command(
        "notify.possible_duplicate",
        {"complaint_id": complaint_id, "related_complaint_id": top_match},
        f"notify.possible_duplicate:{complaint_id}",
    )

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="handle_duplicate_stop",
        agent_name="DeterministicDuplicateHandler",
        status="COMPLETED",
        output_ref={"linked_to": top_match},
    )
    return {"workflow_status": "DUPLICATE_STOPPED", "duplicate_of_id": top_match}


@node(name="priority_assessment", retry_config=RETRY_POLICY, timeout=90.0)
async def priority_assessment_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    complaint = ctx.state["complaint"]
    understanding = ctx.state["understanding"]
    investigation = ctx.state["investigation"]
    started = datetime.now(timezone.utc)

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="priority_assessment",
        agent_name="Agent 3: Priority Assessment (ADK)",
        status="STARTED",
        input_ref={"category": understanding["normalized_category"]},
        started_at=started,
    )
    try:
        prompt = (
            f"Assess urgency and priority for campus complaint.\n"
            f"Category: {understanding['normalized_category']}\n"
            f"Location: {complaint['location']}\n"
            f"Summary: {understanding['concise_summary']}\n"
            f"Issue Details: {understanding.get('issue_details', [])}\n"
            f"Related Active Matches: {len(investigation.get('matching_complaint_ids', []))}\n"
        )
        result: PriorityAssessmentOutput = await run_adk_structured_agent(
            build_priority_assessment_agent(),
            prompt,
            PriorityAssessmentOutput,
            session_id=f"{run_id}:priority",
        )
        result_dict = result.model_dump()
        ctx.state["priority_assessment"] = result_dict

        update_payload: dict[str, Any] = {"urgency": result.recommended_priority}
        try:
            get_supabase().table("complaints").update(
                {**update_payload, "ai_priority_assessment": result_dict}
            ).eq("id", complaint_id).execute()
        except Exception:
            get_supabase().table("complaints").update(update_payload).eq("id", complaint_id).execute()

        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="priority_assessment",
            agent_name="Agent 3: Priority Assessment (ADK)",
            status="COMPLETED",
            output_ref={
                "recommended_priority": result.recommended_priority,
                "safety_risk_detected": result.safety_risk_detected,
                "impact_scope": result.impact_scope,
            },
            started_at=started,
        )
        return result_dict
    except Exception as exc:
        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="priority_assessment",
            agent_name="Agent 3: Priority Assessment (ADK)",
            status="FAILED",
            error_summary=str(exc),
            started_at=started,
        )
        raise


@node(name="resolution_planning", retry_config=RETRY_POLICY, timeout=90.0)
async def resolution_planning_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    complaint = ctx.state["complaint"]
    understanding = ctx.state["understanding"]
    investigation = ctx.state["investigation"]
    priority_assessment = ctx.state["priority_assessment"]
    started = datetime.now(timezone.utc)

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="resolution_planning",
        agent_name="Agent 4: Resolution Planning (ADK)",
        status="STARTED",
        input_ref={"category": understanding["normalized_category"], "priority": priority_assessment["recommended_priority"]},
        started_at=started,
    )
    try:
        prompt = (
            f"Create an assignment proposal for administrator approval.\n"
            f"Complaint ID: {complaint['id']}\n"
            f"Category: {understanding['normalized_category']}\n"
            f"Assessed Priority: {priority_assessment['recommended_priority']} (Safety Risk: {priority_assessment['safety_risk_detected']})\n"
            f"Summary: {understanding['concise_summary']}\n"
            f"Location: {complaint['location']}\n"
            f"Investigation Recommendation: {investigation['duplicate_recommendation']}\n"
        )
        result: ResolutionPlanOutput = await run_adk_structured_agent(
            build_resolution_planning_agent(),
            prompt,
            ResolutionPlanOutput,
            session_id=f"{run_id}:planning",
        )
        result_dict = result.model_dump()
        ctx.state["resolution_plan"] = result_dict

        get_supabase().table("complaints").update(
            {"ai_resolution_plan": result_dict}
        ).eq("id", complaint_id).execute()

        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="resolution_planning",
            agent_name="Agent 4: Resolution Planning (ADK)",
            status="COMPLETED",
            output_ref={
                "proposed_department_code": result.proposed_department_code,
                "department_available": result.department_available,
                "recommended_priority": result.recommended_priority,
            },
            started_at=started,
        )
        return result_dict
    except Exception as exc:
        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="resolution_planning",
            agent_name="Agent 4: Resolution Planning (ADK)",
            status="FAILED",
            error_summary=str(exc),
            started_at=started,
        )
        raise


@node(name="admin_coordination", retry_config=RETRY_POLICY, timeout=90.0)
async def admin_coordination_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    understanding = ctx.state["understanding"]
    priority_assessment = ctx.state["priority_assessment"]
    plan = ctx.state["resolution_plan"]
    started = datetime.now(timezone.utc)

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="admin_coordination",
        agent_name="Agent 5: Admin Coordination (ADK)",
        status="STARTED",
        input_ref={"proposed_department_code": plan["proposed_department_code"]},
        started_at=started,
    )
    try:
        prompt = (
            f"Prepare an administrator coordination brief and verification checklist.\n"
            f"Summary: {understanding['concise_summary']}\n"
            f"Missing Fields: {understanding.get('missing_fields', [])}\n"
            f"Priority Assessment: {priority_assessment['recommended_priority']} - {priority_assessment['justification']}\n"
            f"Proposed Department ID: {plan['proposed_department_id']} ({plan['proposed_department_name']})\n"
            f"Department Available: {plan['department_available']}\n"
            f"Resolution Steps: {plan['resolution_steps']}\n"
        )
        result: AdminCoordinationOutput = await run_adk_structured_agent(
            build_admin_coordination_agent(),
            prompt,
            AdminCoordinationOutput,
            session_id=f"{run_id}:coordination",
        )
        result_dict = result.model_dump()
        ctx.state["admin_coordination"] = result_dict

        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="admin_coordination",
            agent_name="Agent 5: Admin Coordination (ADK)",
            status="COMPLETED",
            output_ref={
                "requires_info_request": result.requires_info_request,
                "checklist_items": len(result.verification_checklist),
            },
            started_at=started,
        )
        return result_dict
    except Exception as exc:
        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="admin_coordination",
            agent_name="Agent 5: Admin Coordination (ADK)",
            status="FAILED",
            error_summary=str(exc),
            started_at=started,
        )
        raise


@node(name="create_approval_gate")
async def create_approval_gate_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    understanding = ctx.state["understanding"]
    investigation = ctx.state["investigation"]
    priority_assessment = ctx.state["priority_assessment"]
    plan = ctx.state["resolution_plan"]
    coordination = ctx.state["admin_coordination"]

    checkpoint = {
        "workflow_run_id": run_id,
        "paused_at_node": "create_approval_gate",
        "paused_at": datetime.now(timezone.utc).isoformat(),
        "understanding": understanding,
        "investigation": investigation,
        "priority_assessment": priority_assessment,
        "resolution_plan": plan,
        "admin_coordination": coordination,
    }

    enriched_investigation = {
        **investigation,
        "priority_assessment": priority_assessment,
        "admin_coordination": coordination,
    }

    ar = create_approval_request_record(
        complaint_id=complaint_id,
        proposed_department_id=plan["proposed_department_id"],
        alternative_department_id=plan.get("alternative_department_id"),
        proposed_priority=plan["recommended_priority"],
        proposed_steps=plan["resolution_steps"],
        investigation_summary=enriched_investigation,
        ai_confidence=understanding.get("confidence", 0.85),
        workflow_run_id=run_id,
        checkpoint_state=checkpoint,
    )

    invoke_notification_command(
        "notify.admin_approval_required",
        {"approval_request_id": ar["id"]},
        f"notify.admin_approval_required:{ar['id']}",
    )

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="create_approval_gate",
        agent_name="HumanApprovalGate",
        status="WAITING",
        output_ref={"approval_request_id": ar["id"], "paused": True},
    )
    return {"workflow_status": "WAITING_APPROVAL", "approval_request_id": ar["id"]}


@node(name="verify_approval_decision")
async def verify_approval_decision_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    approval_request_id = ctx.state["approval_request_id"]

    ar = read_admin_decision(approval_request_id)
    ctx.state["approval_record"] = ar

    ctx.route = "rejected" if ar["status"] == "REJECTED" else "approved"

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="verify_approval_decision",
        agent_name="ApprovalVerifier",
        status="COMPLETED",
        output_ref={"decision": ar["status"], "route": ctx.route},
    )
    return {"decision": ar["status"], "route": ctx.route}


@node(name="handle_rejection")
async def handle_rejection_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    ar = ctx.state["approval_record"]

    sb = get_supabase()
    sb.table("complaints").update(
        {
            "status": "REJECTED",
            "workflow_status": "REJECTED_STOPPED",
            "next_follow_up_at": None,
        }
    ).eq("id", complaint_id).execute()

    invoke_notification_command(
        "notify.assignment_rejected",
        {"complaint_id": complaint_id, "reason": ar.get("decision_reason") or "Rejected by administrator"},
        f"notify.assignment_rejected:{ar['id']}",
    )

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="handle_rejection",
        agent_name="RejectionStopHandler",
        status="COMPLETED",
        output_ref={"workflow_status": "REJECTED_STOPPED"},
    )
    return {"workflow_status": "REJECTED_STOPPED"}


@node(name="action_and_followup", retry_config=RETRY_POLICY, timeout=30.0)
async def action_and_followup_node(ctx: Context) -> dict[str, Any]:
    complaint_id = ctx.state["complaint_id"]
    run_id = ctx.state["workflow_run_id"]
    ar = ctx.state["approval_record"]
    started = datetime.now(timezone.utc)

    log_agent_node(
        complaint_id=complaint_id,
        workflow_run_id=run_id,
        node_name="action_and_followup",
        agent_name="Agent 6: Action & Follow-up (ADK)",
        status="STARTED",
        input_ref={"approval_request_id": ar["id"], "decision": ar["status"]},
        started_at=started,
    )

    try:
        dept_id = ar.get("approved_department_id") or ar.get("proposed_department_id")
        urgency = ar.get("approved_priority") or ar.get("proposed_priority") or "MEDIUM"
        admin_id = ar["decided_by"]
        note = ar.get("decision_reason") or f"Ticket created and assigned after administrator {ar['status']}."

        tx_res = assign_approved_ticket_tx(
            complaint_id=complaint_id,
            approval_request_id=ar["id"],
            department_id=dept_id,
            urgency=urgency,
            admin_id=admin_id,
            note=note,
        )

        notify_res = invoke_notification_command(
            "notify.assignment_approved",
            {"complaint_id": complaint_id},
            f"notify.assignment_approved:{ar['id']}",
        )

        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="action_and_followup",
            agent_name="Agent 6: Action & Follow-up (ADK)",
            status="COMPLETED",
            output_ref={
                "assigned_department_id": dept_id,
                "tx_ok": bool(tx_res),
                "notification_queued": not bool(notify_res.get("error")),
            },
            started_at=started,
        )
        return {"workflow_status": "COMPLETED", "assigned_department_id": dept_id}
    except Exception as exc:
        log_agent_node(
            complaint_id=complaint_id,
            workflow_run_id=run_id,
            node_name="action_and_followup",
            agent_name="Agent 6: Action & Follow-up (ADK)",
            status="FAILED",
            error_summary=str(exc),
            started_at=started,
        )
        raise


pre_approval_workflow = Workflow(
    name="campus_complaint_pre_approval_graph",
    edges=[
        (
            START,
            validate_and_normalize_node,
            complaint_understanding_node,
            investigation_node,
            duplicate_decision_gate_node,
        ),
        (
            duplicate_decision_gate_node,
            {
                "duplicate_stop": handle_duplicate_stop_node,
                "proceed": priority_assessment_node,
            },
        ),
        (
            priority_assessment_node,
            resolution_planning_node,
            admin_coordination_node,
            create_approval_gate_node,
        ),
    ],
)

post_approval_workflow = Workflow(
    name="campus_complaint_post_approval_graph",
    edges=[
        (START, verify_approval_decision_node),
        (
            verify_approval_decision_node,
            {
                "rejected": handle_rejection_node,
                "approved": action_and_followup_node,
            },
        ),
    ],
)


async def run_pre_approval_workflow(complaint_id: str) -> dict[str, Any]:
    run_id = f"run-{uuid.uuid4().hex[:12]}"
    session_service = InMemorySessionService()
    session_id = f"wf-pre-{complaint_id}"

    await session_service.create_session(
        app_name="campus_resolve_workflow",
        user_id="system",
        session_id=session_id,
        state={
            "complaint_id": complaint_id,
            "workflow_run_id": run_id,
        },
    )

    runner = Runner(
        agent=pre_approval_workflow,
        app_name="campus_resolve_workflow",
        session_service=session_service,
    )

    try:
        async for _ in runner.run_async(
            user_id="system",
            session_id=session_id,
            new_message=types.Content(role="user", parts=[types.Part.from_text(text=f"Process complaint {complaint_id}")]),
        ):
            pass

        final_session = await session_service.get_session(
            app_name="campus_resolve_workflow",
            user_id="system",
            session_id=session_id,
        )
        return {
            "ok": True,
            "workflow_run_id": run_id,
            "state_keys": list((final_session.state or {}).keys()) if final_session else [],
        }
    except Exception as exc:
        get_supabase().table("complaints").update(
            {"workflow_status": "FAILED"}
        ).eq("id", complaint_id).execute()
        raise exc


async def run_post_approval_workflow(req: WorkflowResumeRequest) -> dict[str, Any]:
    run_id = f"resume-{uuid.uuid4().hex[:12]}"
    session_service = InMemorySessionService()
    session_id = f"wf-post-{req.complaint_id}-{req.approval_request_id}"

    await session_service.create_session(
        app_name="campus_resolve_workflow",
        user_id=req.admin_id,
        session_id=session_id,
        state={
            "complaint_id": req.complaint_id,
            "workflow_run_id": run_id,
            "approval_request_id": req.approval_request_id,
        },
    )

    runner = Runner(
        agent=post_approval_workflow,
        app_name="campus_resolve_workflow",
        session_service=session_service,
    )

    try:
        async for _ in runner.run_async(
            user_id=req.admin_id,
            session_id=session_id,
            new_message=types.Content(role="user", parts=[types.Part.from_text(text=f"Resume complaint {req.complaint_id}")]),
        ):
            pass
        return {"ok": True, "workflow_run_id": run_id, "decision": req.decision}
    except Exception as exc:
        get_supabase().table("complaints").update(
            {"workflow_status": "FAILED"}
        ).eq("id", req.complaint_id).execute()
        raise exc

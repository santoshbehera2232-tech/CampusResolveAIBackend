import json
from typing import Any
from google.adk import Runner
from google.adk.agents import LlmAgent
from google.adk.sessions import InMemorySessionService
from google.genai import types

from adk_service.config import GEMINI_MODEL, is_gemini_configured
from adk_service.schemas import (
    AdminCoordinationOutput,
    InvestigationOutput,
    PriorityAssessmentOutput,
    ResolutionPlanOutput,
    UnderstandingOutput,
)
from adk_service.tools import (
    fetch_departments_and_availability,
    search_related_complaints,
)


def build_understanding_agent() -> LlmAgent:
    return LlmAgent(
        name="complaint_understanding_agent",
        model=GEMINI_MODEL,
        description="Understands campus complaints in English, Hindi, and Odia and extracts structured facts without inventing details.",
        instruction=(
            "You are Agent 1 (Complaint Understanding) for CampusResolve AI.\n"
            "Analyze the student's complaint in English ('en'), Hindi ('hi'), or Odia ('or').\n"
            "Rules:\n"
            "1. Detect the language accurately ('en', 'hi', or 'or').\n"
            "2. Map to one standard category: Electricity, Water, Wi-Fi, Computer, Projector, Cleanliness, Hostel, Infrastructure, Other.\n"
            "3. Extract ONLY locations and facts explicitly present in the complaint. NEVER invent room numbers, names, or events.\n"
            "4. Produce a concise professional English summary and list any missing operational details.\n"
            "Return valid JSON strictly matching UnderstandingOutput."
        ),
        output_schema=UnderstandingOutput,
        output_key="understanding",
    )


def build_investigation_agent() -> LlmAgent:
    return LlmAgent(
        name="investigation_agent",
        model=GEMINI_MODEL,
        description="Investigates existing active complaints in Supabase to detect duplicates and related campus issues.",
        instruction=(
            "You are Agent 2 (Investigation) for CampusResolve AI.\n"
            "You MUST call the `search_related_complaints` tool with the complaint_id, category, location, title, and description.\n"
            "Evaluate the returned existing complaints by category, location, text similarity, and status.\n"
            "Rules:\n"
            "1. Do NOT create tickets.\n"
            "2. Only list complaint UUIDs that were returned by the tool.\n"
            "3. Set duplicate_recommendation to 'EXACT_DUPLICATE' only when an active complaint clearly describes the same issue at the same location; "
            "'POSSIBLE_DUPLICATE' when strongly related/overlapping; 'NONE' when distinct.\n"
            "4. Provide a clear similarity_rationale citing ticket numbers if matches exist.\n"
            "Return valid JSON strictly matching InvestigationOutput."
        ),
        tools=[search_related_complaints],
        output_schema=InvestigationOutput,
        output_key="investigation",
    )


def build_priority_assessment_agent() -> LlmAgent:
    return LlmAgent(
        name="priority_assessment_agent",
        model=GEMINI_MODEL,
        description="Detects urgency, safety hazards, and operational impact scope to recommend priority.",
        instruction=(
            "You are Agent 3 (Priority Assessment) for CampusResolve AI.\n"
            "Assess urgency strictly from the complaint summary, category, location, and related complaints count.\n"
            "Flag safety_risk_detected=true for electrical sparks, water leaks near wiring, structural damage, or critical outages.\n"
            "Recommend target_response_hours (e.g. 2-4h CRITICAL, 6-12h HIGH, 24h MEDIUM, 48-72h LOW).\n"
            "Return valid JSON strictly matching PriorityAssessmentOutput."
        ),
        output_schema=PriorityAssessmentOutput,
        output_key="priority_assessment",
    )


def build_resolution_planning_agent() -> LlmAgent:
    return LlmAgent(
        name="resolution_planning_agent",
        model=GEMINI_MODEL,
        description="Proposes responsible department, priority, resolution steps, and fallback options using live Supabase department availability.",
        instruction=(
            "You are Agent 4 (Resolution Planning) for CampusResolve AI.\n"
            "You MUST call `fetch_departments_and_availability` to inspect real campus departments, categories, SLA hours, and availability.\n"
            "Rules:\n"
            "1. Select the best matching department from the returned list using its exact UUID, code, and name.\n"
            "2. Check `has_capacity` and `is_available`. If false, set `department_available=false` and select a suitable `alternative_department_id` and `alternative_department_name` from the list.\n"
            "3. Propose actionable resolution steps and align recommended_priority with the Priority Assessment.\n"
            "4. This is ONLY a proposal for human administrator approval; do NOT assign the ticket.\n"
            "Return valid JSON strictly matching ResolutionPlanOutput."
        ),
        tools=[fetch_departments_and_availability],
        output_schema=ResolutionPlanOutput,
        output_key="resolution_plan",
    )


def build_admin_coordination_agent() -> LlmAgent:
    return LlmAgent(
        name="admin_coordination_agent",
        model=GEMINI_MODEL,
        description="Prepares structured administrator approval briefs, verification checklists, and information requests.",
        instruction=(
            "You are Agent 5 (Admin Coordination) for CampusResolve AI.\n"
            "Synthesize the understanding, investigation, priority assessment, and resolution plan into an executive approval brief for the campus administrator.\n"
            "If critical operational fields are missing (e.g. missing room number or device ID), set requires_info_request=true and provide specific suggested_questions_for_student.\n"
            "Provide a concise verification_checklist for the assigned team.\n"
            "Return valid JSON strictly matching AdminCoordinationOutput."
        ),
        output_schema=AdminCoordinationOutput,
        output_key="admin_coordination",
    )


def build_action_followup_agent() -> LlmAgent:
    return LlmAgent(
        name="action_followup_agent",
        model=GEMINI_MODEL,
        description="Executes post-approval ticket assignment, monitors SLA deadlines, sends reminders, and escalates overdue complaints.",
        instruction=(
            "You are Agent 6 (Action & Follow-up) for CampusResolve AI. "
            "Deterministic workflow tools execute transactional ticket assignment, Brevo notification commands, deadline monitoring, and overdue escalations."
        ),
    )


root_coordinator_agent = LlmAgent(
    name="campus_resolve_coordinator",
    model=GEMINI_MODEL,
    description="Root Coordinator overseeing the 6 specialist agents in CampusResolve AI.",
    instruction="Coordinate understanding, investigation, priority assessment, resolution planning, admin coordination, and post-approval action/follow-up.",
    sub_agents=[
        build_understanding_agent(),
        build_investigation_agent(),
        build_priority_assessment_agent(),
        build_resolution_planning_agent(),
        build_admin_coordination_agent(),
        build_action_followup_agent(),
    ],
)


async def run_adk_structured_agent(
    agent: LlmAgent,
    prompt_text: str,
    schema_cls: type,
    session_id: str,
    user_id: str = "adk_orchestrator",
) -> Any:
    """Execute a specialist Google ADK LlmAgent through ADK Runner and validate its Pydantic output."""
    if not is_gemini_configured():
        raise RuntimeError(
            "GEMINI_API_KEY is not configured in .env. Configure a valid Gemini API key to execute Google ADK agents."
        )

    session_service = InMemorySessionService()
    await session_service.create_session(
        app_name="campus_resolve_adk",
        user_id=user_id,
        session_id=session_id,
    )

    runner = Runner(
        agent=agent,
        app_name="campus_resolve_adk",
        session_service=session_service,
    )

    content = types.Content(role="user", parts=[types.Part.from_text(text=prompt_text)])
    final_text = ""

    async for event in runner.run_async(
        user_id=user_id,
        session_id=session_id,
        new_message=content,
    ):
        if event.content and event.content.parts:
            for part in event.content.parts:
                if getattr(part, "text", None):
                    final_text = part.text

    session = await session_service.get_session(
        app_name="campus_resolve_adk",
        user_id=user_id,
        session_id=session_id,
    )
    output_key = agent.output_key
    raw_value = session.state.get(output_key) if session and output_key else None

    if raw_value is None and final_text:
        cleaned = final_text.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
        raw_value = json.loads(cleaned)

    if isinstance(raw_value, schema_cls):
        return raw_value
    if isinstance(raw_value, dict):
        return schema_cls.model_validate(raw_value)
    if isinstance(raw_value, str):
        return schema_cls.model_validate_json(raw_value)
    raise ValueError(f"Agent {agent.name} did not produce a valid {schema_cls.__name__} output.")


def build_vision_solver_agent() -> LlmAgent:
    return LlmAgent(
        name="campus_vision_solver_agent",
        model=GEMINI_MODEL,
        description="Inspects student-uploaded problem images via Gemini Vision and returns structured analysis plus plain-text solving ideas.",
        instruction=(
            "You are the CampusResolve AI Visual Problem Solver Agent.\n"
            "Analyze the uploaded photograph alongside the student's context and return STRICT JSON (no markdown fences) with keys:\n"
            "issue_title, category (one of Electricity, Water, Wi-Fi, Computer, Projector, Cleanliness, Hostel, Infrastructure, Other), "
            "severity (Low | Medium | High | Critical), priority (Low | Medium | High | Urgent), "
            "validation_status (Valid Issue Evidence | Needs Manual Verification | Unclear Image | Irrelevant Image), "
            "validation_reason, is_campus_maintenance_relevant (bool), has_visible_issue_evidence (bool), "
            "ai_observation, recommended_department, immediate_actions (array of strings), "
            "permanent_solution (array of strings), required_materials (array of strings), "
            "indicative_resolution_timeframe, uncertainty_note, suggested_post_repair_outcome.\n"
            "Rules: Never invent confidence percentages. Never claim photographic authenticity/recency is proven. "
            "Set Irrelevant Image if unrelated (selfie/meme/blank), Unclear Image if blurry/dark."
        ),
    )


async def run_adk_vision_solver_agent(
    *,
    image_bytes: bytes,
    mime_type: str,
    description: str,
    location: str,
    selected_category: str,
    departments: list[dict[str, Any]],
    session_id: str,
    user_id: str,
) -> dict[str, Any]:
    """Run multimodal Gemini Vision analysis through Google ADK LlmAgent + Runner."""
    import asyncio

    if not is_gemini_configured():
        raise RuntimeError("GEMINI_API_KEY is not configured on the ADK service.")

    dept_names = ", ".join(
        f"{d.get('name', '')} ({d.get('code', '')})" for d in departments if d.get("name")
    ) or "Electrical Maintenance, Plumbing & Water Works, Campus Wi-Fi & Network, IT Labs & Computers, Campus Sanitation, Hostel Maintenance, Civil & Structural Works, General Campus Support"

    prompt = (
        f"Student Context:\n"
        f"- Selected Category: {selected_category or 'Not specified'}\n"
        f"- Campus Location: {location or 'Not specified'}\n"
        f"- Issue Description: {description or 'No description provided'}\n"
        f"- Available Campus Departments: {dept_names}\n\n"
        "Inspect the attached image carefully and reply ONLY with strict valid JSON matching the required keys."
    )

    agent = build_vision_solver_agent()
    last_exc: Exception | None = None
    final_text = ""

    for attempt in range(1, 3):
        try:
            session_service = InMemorySessionService()
            await session_service.create_session(
                app_name="campus_resolve_adk",
                user_id=user_id,
                session_id=f"{session_id}-{attempt}",
            )
            runner = Runner(
                agent=agent,
                app_name="campus_resolve_adk",
                session_service=session_service,
            )
            content = types.Content(
                role="user",
                parts=[
                    types.Part.from_text(text=prompt),
                    types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                ],
            )
            final_text = ""
            async for event in runner.run_async(
                user_id=user_id,
                session_id=f"{session_id}-{attempt}",
                new_message=content,
            ):
                if event.content and event.content.parts:
                    for part in event.content.parts:
                        if getattr(part, "text", None):
                            final_text = part.text
            if final_text:
                break
        except Exception as exc:
            last_exc = exc
            if attempt < 2:
                await asyncio.sleep(1.5)
                continue
            raise

    if not final_text and last_exc:
        raise last_exc

    cleaned = final_text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end > start:
        cleaned = cleaned[start : end + 1]
    parsed = json.loads(cleaned)

    valid_statuses = {
        "Valid Issue Evidence",
        "Needs Manual Verification",
        "Unclear Image",
        "Irrelevant Image",
    }
    validation_status = (
        parsed.get("validation_status")
        if parsed.get("validation_status") in valid_statuses
        else "Needs Manual Verification"
    )
    allowed_cats = {
        "Electricity", "Water", "Wi-Fi", "Computer",
        "Projector", "Cleanliness", "Hostel", "Infrastructure", "Other",
    }
    category = (
        parsed.get("category")
        if parsed.get("category") in allowed_cats
        else (selected_category if selected_category in allowed_cats else "Other")
    )
    severity = parsed.get("severity") if parsed.get("severity") in {"Low", "Medium", "High", "Critical"} else "Medium"
    priority = parsed.get("priority") if parsed.get("priority") in {"Low", "Medium", "High", "Urgent"} else "Medium"
    immediate = [str(x) for x in (parsed.get("immediate_actions") or [])[:6]]
    permanent = [str(x) for x in (parsed.get("permanent_solution") or [])[:6]]
    materials = [str(x) for x in (parsed.get("required_materials") or [])[:8]]
    observation = str(parsed.get("ai_observation") or "Visual inspection completed.")
    dept = str(parsed.get("recommended_department") or "General Campus Support")
    issue_title = str(parsed.get("issue_title") or f"{category} Issue Report")[:140]
    timeframe = parsed.get("indicative_resolution_timeframe")

    text_lines = [
        f"ISSUE DIAGNOSIS: {issue_title}",
        f"Category: {category} | Severity: {severity} | Priority: {priority}",
        f"Validation: {validation_status}",
        f"Recommended Department: {dept}",
        "",
        "WHAT AI SEES IN THE IMAGE:",
        observation,
        "",
        "IMMEDIATE SAFETY & FIRST-AID ACTIONS:",
        *([f"{i + 1}. {s}" for i, s in enumerate(immediate)] or ["1. Keep safe distance and alert campus maintenance."]),
        "",
        "STEP-BY-STEP SOLVING IDEAS (RECOMMENDED SOLUTION):",
        *([f"{i + 1}. {s}" for i, s in enumerate(permanent)] or ["1. Inspect and repair the affected campus asset safely."]),
    ]
    if materials:
        text_lines.extend(["", f"MATERIALS / RESOURCES NEEDED: {', '.join(materials)}"])

    return {
        "model_used": GEMINI_MODEL,
        "issue_title": issue_title,
        "category": category,
        "severity": severity,
        "priority": priority,
        "validation_status": validation_status,
        "validation_reason": str(parsed.get("validation_reason") or "Submitted for administrator verification."),
        "is_campus_maintenance_relevant": bool(
            parsed.get("is_campus_maintenance_relevant", validation_status != "Irrelevant Image")
        ),
        "has_visible_issue_evidence": bool(
            parsed.get("has_visible_issue_evidence", validation_status == "Valid Issue Evidence")
        ),
        "ai_observation": observation,
        "recommended_department": dept,
        "immediate_actions": immediate,
        "permanent_solution": permanent,
        "required_materials": materials,
        "text_solution_guide": "\n".join(text_lines),
        "estimated_resolution_time": f"AI-generated indicative estimate, subject to administrator verification{f' ({timeframe})' if timeframe else ''}.",
        "confidence_label": (
            f"Uncertainty Note: {parsed.get('uncertainty_note')}"
            if parsed.get("uncertainty_note")
            else "Uncertainty Note: Model probability score not emitted; visual inspection assists human review and is not definitive proof."
        ),
        "suggested_outcome_note": (
            f"AI-Generated Suggested Outcome — Not Actual Resolution Evidence: {parsed.get('suggested_post_repair_outcome')}"
            if parsed.get("suggested_post_repair_outcome")
            else None
        ),
        "safeguard_notice": (
            "AI analysis assists triage only and does not prove photo origin, recency, or campus authenticity. "
            "All unclear cases remain eligible for manual verification."
        ),
    }


def _extract_json_dict(raw_text: str) -> dict[str, Any]:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end > start:
        cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


async def _run_multimodal_json_prompt(*, agent_name: str, instruction: str, parts: list[types.Part], session_id: str, user_id: str) -> dict[str, Any]:
    import asyncio

    if not is_gemini_configured():
        raise RuntimeError("GEMINI_API_KEY is not configured on the ADK service.")

    agent = LlmAgent(
        name=agent_name,
        model=GEMINI_MODEL,
        description=agent_name,
        instruction=instruction,
    )
    last_exc: Exception | None = None
    for attempt in range(1, 3):
        try:
            session_service = InMemorySessionService()
            await session_service.create_session(
                app_name="campus_resolve_adk",
                user_id=user_id,
                session_id=f"{session_id}-{attempt}",
            )
            runner = Runner(agent=agent, app_name="campus_resolve_adk", session_service=session_service)
            content = types.Content(role="user", parts=parts)
            final_text = ""
            async for event in runner.run_async(user_id=user_id, session_id=f"{session_id}-{attempt}", new_message=content):
                if event.content and event.content.parts:
                    for part in event.content.parts:
                        if getattr(part, "text", None):
                            final_text = part.text
            if final_text:
                return _extract_json_dict(final_text)
        except Exception as exc:
            last_exc = exc
            if attempt < 2:
                await asyncio.sleep(1.5)
                continue
            raise
    if last_exc:
        raise last_exc
    raise RuntimeError(f"Agent {agent_name} returned empty response.")


async def run_adk_resolution_verify_agent(
    *,
    before_bytes: bytes | None,
    before_mime: str,
    after_bytes: bytes,
    after_mime: str,
    complaint: dict[str, Any],
    resolution_description: str,
    session_id: str,
    user_id: str,
) -> dict[str, Any]:
    """Compare before/after repair photographs with Google ADK Vision."""
    parts: list[types.Part] = [
        types.Part.from_text(
            text=(
                f"Compare the maintenance completion photo (After) against the original issue context"
                f"{' and Before photo' if before_bytes else ''}.\n"
                f"Ticket: {complaint.get('ticket_number', 'N/A')}\n"
                f"Title: {complaint.get('title', '')}\n"
                f"Category: {complaint.get('category', '')}\n"
                f"Location: {complaint.get('location', '')}\n"
                f"Resolution Summary: {resolution_description or 'None provided'}\n"
            )
        )
    ]
    if before_bytes:
        parts.append(types.Part.from_text(text="BEFORE IMAGE (Original Complaint):"))
        parts.append(types.Part.from_bytes(data=before_bytes, mime_type=before_mime))
    parts.append(types.Part.from_text(text="AFTER IMAGE (Completion Photo):"))
    parts.append(types.Part.from_bytes(data=after_bytes, mime_type=after_mime))

    parsed = await _run_multimodal_json_prompt(
        agent_name="campus_resolution_verify_agent",
        instruction=(
            "You are the CampusResolve AI Visual Resolution Verifier. Return STRICT JSON only (no markdown fences) with keys: "
            "outcome ('Resolution Evidence Looks Consistent' | 'Further Inspection Recommended' | 'Insufficient Visual Evidence'), "
            "summary (2-3 sentence factual comparison), remaining_risks (array of strings), requires_admin_approval (true)."
        ),
        parts=parts,
        session_id=session_id,
        user_id=user_id,
    )
    valid = {
        "Resolution Evidence Looks Consistent",
        "Further Inspection Recommended",
        "Insufficient Visual Evidence",
    }
    outcome = parsed.get("outcome") if parsed.get("outcome") in valid else "Further Inspection Recommended"
    return {
        "model_used": GEMINI_MODEL,
        "outcome": outcome,
        "summary": str(parsed.get("summary") or "Visual comparison completed. Authorized administrator confirmation required."),
        "remaining_risks": [str(x) for x in (parsed.get("remaining_risks") or [])[:5]],
        "requires_admin_approval": True,
        "verified_at": datetime.now(timezone.utc).isoformat() if "datetime" in globals() else __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
    }


async def run_adk_resolution_report_agent(
    *,
    complaint: dict[str, Any],
    resolution_notes: str,
    session_id: str,
    user_id: str,
) -> dict[str, Any]:
    """Draft structured root_cause, actions_taken, preventive_measures, resolution_summary for admin review."""
    parsed = await _run_multimodal_json_prompt(
        agent_name="campus_resolution_report_agent",
        instruction=(
            "Draft a structured campus maintenance resolution report for admin review. Return STRICT JSON only (no markdown fences) with keys: "
            "root_cause, actions_taken, preventive_measures, resolution_summary."
        ),
        parts=[
            types.Part.from_text(
                text=(
                    f"Ticket: {complaint.get('ticket_number')}\n"
                    f"Title: {complaint.get('title')}\n"
                    f"Category: {complaint.get('category')}\n"
                    f"Location: {complaint.get('location')}\n"
                    f"Description: {complaint.get('description')}\n"
                    f"Admin Notes: {resolution_notes or complaint.get('resolution_notes') or 'Pending final notes'}"
                )
            )
        ],
        session_id=session_id,
        user_id=user_id,
    )
    return {
        "model_used": GEMINI_MODEL,
        "root_cause": str(parsed.get("root_cause") or ""),
        "actions_taken": str(parsed.get("actions_taken") or ""),
        "preventive_measures": str(parsed.get("preventive_measures") or ""),
        "resolution_summary": str(parsed.get("resolution_summary") or ""),
    }

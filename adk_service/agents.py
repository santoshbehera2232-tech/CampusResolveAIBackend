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

from adk_service.schemas import (
    AdminCoordinationOutput,
    InvestigationOutput,
    PriorityAssessmentOutput,
    ResolutionPlanOutput,
    UnderstandingOutput,
)
from adk_service.workflow import post_approval_workflow, pre_approval_workflow


def test_adk_graphs_compiled():
    pre_names = [n.name for n in pre_approval_workflow.graph.nodes]
    assert "validate_and_normalize" in pre_names
    assert "complaint_understanding" in pre_names
    assert "investigation" in pre_names
    assert "duplicate_decision_gate" in pre_names
    assert "handle_duplicate_stop" in pre_names
    assert "priority_assessment" in pre_names
    assert "resolution_planning" in pre_names
    assert "admin_coordination" in pre_names
    assert "create_approval_gate" in pre_names

    post_names = [n.name for n in post_approval_workflow.graph.nodes]
    assert "verify_approval_decision" in post_names
    assert "handle_rejection" in post_names
    assert "action_and_followup" in post_names


def test_pydantic_schemas():
    u = UnderstandingOutput(
        detected_language="hi",
        normalized_category="Electricity",
        extracted_location="Hostel B Room 201",
        urgency="HIGH",
        issue_details=["Power outage since 6 PM"],
        concise_summary="Power outage reported in Hostel B Room 201.",
        confidence=0.92,
        missing_fields=[],
    )
    assert u.detected_language == "hi"

    inv = InvestigationOutput(
        matching_complaint_ids=[],
        top_match_id=None,
        duplicate_recommendation="NONE",
        similarity_rationale="No matching active complaints found.",
        confidence=0.95,
    )
    assert inv.duplicate_recommendation == "NONE"

    pa = PriorityAssessmentOutput(
        recommended_priority="HIGH",
        safety_risk_detected=True,
        impact_scope="FLOOR_OR_WING",
        target_response_hours=6,
        justification="Floor-wide electrical outage with potential hazard.",
    )
    assert pa.safety_risk_detected is True

    plan = ResolutionPlanOutput(
        proposed_department_id="11111111-1111-1111-1111-111111111111",
        proposed_department_code="ELEC",
        proposed_department_name="Electrical & Power Maintenance",
        department_available=True,
        recommended_priority="HIGH",
        resolution_steps=["Inspect floor breaker", "Restore supply"],
        rationale="Primary electrical unit available with capacity.",
    )
    assert plan.department_available is True

    coord = AdminCoordinationOutput(
        approval_brief="Assign floor electrical outage to ELEC with 6h SLA.",
        recommended_department_id="11111111-1111-1111-1111-111111111111",
        recommended_priority="HIGH",
        requires_info_request=False,
        suggested_questions_for_student=[],
        verification_checklist=["Confirm breaker restored", "Test hallway lights"],
    )
    assert coord.requires_info_request is False

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class UnderstandingOutput(BaseModel):
    detected_language: Literal["en", "hi", "or"] = Field(
        description="Language of the complaint: en (English), hi (Hindi), or or (Odia)."
    )
    normalized_category: Literal[
        "Electricity",
        "Water",
        "Wi-Fi",
        "Computer",
        "Projector",
        "Cleanliness",
        "Hostel",
        "Infrastructure",
        "Other",
    ] = Field(description="Best matching standard campus category.")
    extracted_location: str = Field(
        description="Exact location mentioned in the complaint without inventing details."
    )
    urgency: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = Field(
        description="Initial urgency cue from complaint text."
    )
    issue_details: list[str] = Field(
        default_factory=list,
        description="Key factual issue points explicitly stated in the complaint.",
    )
    concise_summary: str = Field(
        description="Concise professional English summary for campus administrators."
    )
    confidence: float = Field(ge=0.0, le=1.0, description="Model confidence between 0 and 1.")
    missing_fields: list[str] = Field(
        default_factory=list,
        description="Important operational details missing from the student report, if any.",
    )


class InvestigationOutput(BaseModel):
    matching_complaint_ids: list[str] = Field(
        default_factory=list,
        description="UUIDs of matching or related existing complaints returned by the search tool.",
    )
    top_match_id: Optional[str] = Field(
        default=None,
        description="UUID of the single closest active matching complaint, if any.",
    )
    duplicate_recommendation: Literal["NONE", "POSSIBLE_DUPLICATE", "EXACT_DUPLICATE"] = Field(
        description="Duplicate classification based on category, location, text similarity, and status."
    )
    similarity_rationale: str = Field(
        description="Clear explanation citing matched complaint ticket numbers/IDs or confirming uniqueness."
    )
    confidence: float = Field(ge=0.0, le=1.0)


class PriorityAssessmentOutput(BaseModel):
    recommended_priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = Field(
        description="Assessed operational priority level."
    )
    safety_risk_detected: bool = Field(
        description="True if electrical hazard, water flooding, structural risk, or urgent health/safety issue is present."
    )
    impact_scope: Literal["INDIVIDUAL", "ROOM_OR_LAB", "FLOOR_OR_WING", "BUILDING_OR_CAMPUS"]
    target_response_hours: int = Field(ge=1, le=168)
    justification: str = Field(description="Brief factual justification for the priority level.")


class ResolutionPlanOutput(BaseModel):
    proposed_department_id: str = Field(description="UUID of the primary responsible department.")
    proposed_department_code: str = Field(description="Code of the primary department.")
    proposed_department_name: str = Field(description="Name of the primary department.")
    department_available: bool = Field(
        description="Whether the primary department is currently available and below capacity."
    )
    alternative_department_id: Optional[str] = Field(
        default=None,
        description="Fallback department UUID when the primary department is unavailable or at capacity.",
    )
    alternative_department_name: Optional[str] = Field(default=None)
    recommended_priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    resolution_steps: list[str] = Field(
        min_length=1,
        description="Concrete operational steps for the campus technician team.",
    )
    rationale: str = Field(
        description="Why this department and priority are proposed based on operational data."
    )


class AdminCoordinationOutput(BaseModel):
    approval_brief: str = Field(
        description="Concise executive brief for the campus administrator reviewing the approval gate."
    )
    recommended_department_id: str
    recommended_priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    requires_info_request: bool = Field(
        default=False,
        description="Whether key location/device details are missing and admin may need to request more info.",
    )
    suggested_questions_for_student: list[str] = Field(default_factory=list)
    verification_checklist: list[str] = Field(default_factory=list)


class WorkflowStartRequest(BaseModel):
    complaint_id: str
    idempotency_key: str


class WorkflowResumeRequest(BaseModel):
    complaint_id: str
    approval_request_id: str
    decision: Literal["APPROVED", "REJECTED", "MODIFIED"]
    admin_id: str
    reason: Optional[str] = None
    approved_department_id: Optional[str] = None
    approved_priority: Optional[Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]] = None

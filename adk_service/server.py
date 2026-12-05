import asyncio
import base64
import hmac
import uuid
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from adk_service.agents import (
    run_adk_resolution_report_agent,
    run_adk_resolution_verify_agent,
    run_adk_vision_solver_agent,
)
from adk_service.config import (
    ADK_INTERNAL_SECRET,
    GEMINI_MODEL,
    is_gemini_configured,
    is_supabase_configured,
)
from adk_service.schemas import WorkflowResumeRequest, WorkflowStartRequest
from adk_service.tools import get_supabase, process_scheduled_followups
from adk_service.workflow import (
    post_approval_workflow,
    pre_approval_workflow,
    run_post_approval_workflow,
    run_pre_approval_workflow,
)


scheduler = AsyncIOScheduler()
_active_tasks: set[asyncio.Task] = set()


def _authorized(request: Request) -> bool:
    secret = request.headers.get("x-internal-secret", "")
    return bool(secret) and hmac.compare_digest(secret, ADK_INTERNAL_SECRET)


async def health(request: Request) -> JSONResponse:
    return JSONResponse(
        {
            "status": "ok",
            "runtime": "google-adk",
            "model": GEMINI_MODEL,
            "geminiConfigured": is_gemini_configured(),
            "supabaseConfigured": is_supabase_configured(),
            "graphs": [pre_approval_workflow.name, post_approval_workflow.name],
        }
    )


async def start_workflow(request: Request) -> JSONResponse:
    if not _authorized(request):
        return JSONResponse({"error": "Unauthorized"}, status_code=401)
    try:
        body = await request.json()
        req = WorkflowStartRequest.model_validate(body)

        async def _run():
            try:
                await run_pre_approval_workflow(req.complaint_id)
            except Exception as exc:
                print(f"[ADK Workflow Start Error] complaint={req.complaint_id}: {exc}")

        task = asyncio.create_task(_run())
        _active_tasks.add(task)
        task.add_done_callback(_active_tasks.discard)

        return JSONResponse(
            {
                "accepted": True,
                "complaint_id": req.complaint_id,
                "idempotency_key": req.idempotency_key,
            },
            status_code=202,
        )
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


async def resume_workflow(request: Request) -> JSONResponse:
    if not _authorized(request):
        return JSONResponse({"error": "Unauthorized"}, status_code=401)
    try:
        body = await request.json()
        req = WorkflowResumeRequest.model_validate(body)
        result = await run_post_approval_workflow(req)
        return JSONResponse(result, status_code=200)
    except PermissionError as exc:
        return JSONResponse({"error": str(exc)}, status_code=403)
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


async def workflow_status(request: Request) -> JSONResponse:
    if not _authorized(request):
        return JSONResponse({"error": "Unauthorized"}, status_code=401)
    complaint_id = request.path_params["complaint_id"]
    if not is_supabase_configured():
        return JSONResponse({"error": "Supabase not configured"}, status_code=503)
    sb = get_supabase()
    comp = (
        sb.table("complaints")
        .select("id, ticket_number, status, workflow_status, workflow_run_id, workflow_checkpoint")
        .eq("id", complaint_id)
        .maybe_single()
        .execute()
    )
    logs = (
        sb.table("agent_logs")
        .select("*")
        .eq("complaint_id", complaint_id)
        .order("started_at")
        .execute()
    )
    return JSONResponse(
        {
            "complaint": comp.data,
            "logs": logs.data or [],
        }
    )


async def analyze_campus_issue(request: Request) -> JSONResponse:
    """User-authenticated Google ADK Vision Solver endpoint (works directly from Vercel or local frontend)."""
    if not is_supabase_configured():
        return JSONResponse({"error": "Supabase is not configured on ADK service."}, status_code=503)
    if not is_gemini_configured():
        return JSONResponse({"error": "GEMINI_API_KEY is not configured on ADK service."}, status_code=503)

    auth_header = request.headers.get("authorization", "")
    if not auth_header.startswith("Bearer "):
        return JSONResponse({"error": "Please sign in first to use Campus AI analysis."}, status_code=401)
    token = auth_header[7:].strip()

    sb = get_supabase()
    try:
        user_resp = sb.auth.get_user(token)
        user = getattr(user_resp, "user", None)
        if not user:
            return JSONResponse({"error": "Invalid or expired session token."}, status_code=401)
    except Exception:
        return JSONResponse({"error": "Session verification failed. Please sign in again."}, status_code=401)

    try:
        body = await request.json()
    except Exception:
        return JSONResponse({"error": "Invalid JSON body."}, status_code=400)

    raw_b64 = str(body.get("imageBase64") or "").strip()
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    if not raw_b64:
        return JSONResponse({"error": "Please upload a campus issue image first."}, status_code=400)

    mime_type = str(body.get("mimeType") or "image/jpeg").lower()
    if mime_type == "image/jpg":
        mime_type = "image/jpeg"
    if mime_type not in {"image/jpeg", "image/png", "image/webp"}:
        return JSONResponse({"error": "Only JPG, PNG, and WebP images are supported."}, status_code=400)

    try:
        image_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception:
        return JSONResponse({"error": "Corrupted base64 image payload."}, status_code=400)

    if len(image_bytes) > 5 * 1024 * 1024:
        return JSONResponse({"error": "Image size exceeds 5 MB limit."}, status_code=400)

    ext_map = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
    image_path = f"{user.id}/ai-{uuid.uuid4()}.{ext_map[mime_type]}"
    signed_url = None
    try:
        sb.storage.from_("complaint-images").upload(
            image_path,
            image_bytes,
            {"content-type": mime_type, "upsert": "false"},
        )
        signed_res = sb.storage.from_("complaint-images").create_signed_url(image_path, 3600)
        if isinstance(signed_res, dict):
            signed_url = signed_res.get("signedURL") or signed_res.get("signedUrl")
    except Exception:
        image_path = None

    depts: list[dict] = []
    try:
        d_resp = sb.table("departments").select("id, code, name").order("name").execute()
        depts = d_resp.data or []
    except Exception:
        depts = []

    description = str(body.get("description") or "").strip()[:2000]
    location = str(body.get("location") or "").strip()[:180]
    category = str(body.get("category") or "").strip()[:60]

    try:
        analysis = await run_adk_vision_solver_agent(
            image_bytes=image_bytes,
            mime_type=mime_type,
            description=description,
            location=location,
            selected_category=category,
            departments=depts,
            session_id=f"vision-{uuid.uuid4()}",
            user_id=user.id,
        )
    except Exception as exc:
        return JSONResponse({"error": f"Campus AI analysis error: {exc}"}, status_code=503)

    analysis_id = None
    if image_path:
        try:
            ins = (
                sb.table("ai_image_analyses")
                .insert(
                    {
                        "user_id": user.id,
                        "image_path": image_path,
                        "user_description": description or None,
                        "campus_location": location or None,
                        "selected_category": category or None,
                        "model_used": analysis["model_used"],
                        "validation_status": analysis["validation_status"],
                        "severity": analysis["severity"],
                        "priority": analysis["priority"],
                        "recommended_department": analysis["recommended_department"],
                        "analysis_json": analysis,
                    }
                )
                .execute()
            )
            if ins.data and len(ins.data) > 0:
                analysis_id = ins.data[0].get("id")
        except Exception:
            pass

    return JSONResponse(
        {
            "analysisId": analysis_id,
            "imagePath": image_path,
            "signedImageUrl": signed_url,
            "analysis": analysis,
        }
    )


async def _authenticate_user(request: Request, *, require_admin: bool = False):
    if not is_supabase_configured():
        return None, None, None, JSONResponse({"error": "Supabase is not configured on ADK service."}, status_code=503)
    auth_header = request.headers.get("authorization", "")
    if not auth_header.startswith("Bearer "):
        return None, None, None, JSONResponse({"error": "Authentication required."}, status_code=401)
    token = auth_header[7:].strip()
    sb = get_supabase()
    try:
        user_resp = sb.auth.get_user(token)
        user = getattr(user_resp, "user", None)
        if not user:
            return None, None, None, JSONResponse({"error": "Invalid or expired session token."}, status_code=401)
    except Exception:
        return None, None, None, JSONResponse({"error": "Session verification failed."}, status_code=401)

    prof = None
    try:
        p_resp = sb.table("profiles").select("id, email, full_name, role").eq("id", user.id).maybe_single().execute()
        prof = p_resp.data
    except Exception:
        prof = None

    if require_admin and (not prof or prof.get("role") not in {"admin", "super_admin"}):
        return None, None, None, JSONResponse({"error": "Administrator privileges required."}, status_code=403)
    return sb, user, prof, None


def _decode_image_b64(body: dict, field_name: str = "imageBase64", mime_field: str = "mimeType"):
    raw_b64 = str(body.get(field_name) or "").strip()
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    if not raw_b64:
        return None, None, JSONResponse({"error": "Please attach an image (JPG, PNG, or WebP)."}, status_code=400)
    mime_type = str(body.get(mime_field) or "image/jpeg").lower()
    if mime_type == "image/jpg":
        mime_type = "image/jpeg"
    if mime_type not in {"image/jpeg", "image/png", "image/webp"}:
        return None, None, JSONResponse({"error": "Only JPG, PNG, and WebP images are supported."}, status_code=400)
    try:
        image_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception:
        return None, None, JSONResponse({"error": "Corrupted base64 image payload."}, status_code=400)
    if len(image_bytes) > 5 * 1024 * 1024:
        return None, None, JSONResponse({"error": "Image size exceeds 5 MB limit."}, status_code=400)
    return image_bytes, mime_type, None


async def admin_resolution_verify(request: Request) -> JSONResponse:
    sb, user, _prof, err_resp = await _authenticate_user(request, require_admin=True)
    if err_resp:
        return err_resp

    complaint_id = request.path_params["complaint_id"]
    try:
        body = await request.json()
    except Exception:
        return JSONResponse({"error": "Invalid JSON payload."}, status_code=400)

    after_bytes, after_mime, img_err = _decode_image_b64(body, "imageBase64", "mimeType")
    if img_err:
        return img_err

    c_resp = sb.table("complaints").select("*").eq("id", complaint_id).maybe_single().execute()
    complaint = c_resp.data
    if not complaint:
        return JSONResponse({"error": "Complaint not found."}, status_code=404)

    ext_map = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
    after_path = f"{complaint_id}/after-{uuid.uuid4()}.{ext_map[after_mime]}"
    sb.storage.from_("resolution-images").upload(
        after_path, after_bytes, {"content-type": after_mime, "upsert": "false"}
    )

    before_bytes = None
    if complaint.get("image_path"):
        try:
            before_bytes = sb.storage.from_("complaint-images").download(complaint["image_path"])
        except Exception:
            before_bytes = None

    res_desc = str(body.get("resolution_description") or complaint.get("resolution_notes") or "").strip()
    mark_resolved = bool(body.get("mark_resolved"))

    verification = None
    if is_gemini_configured():
        try:
            verification = await run_adk_resolution_verify_agent(
                before_bytes=before_bytes,
                before_mime="image/webp",
                after_bytes=after_bytes,
                after_mime=after_mime,
                complaint=complaint,
                resolution_description=res_desc,
                session_id=f"verify-{uuid.uuid4()}",
                user_id=user.id,
            )
        except Exception as exc:
            verification = {
                "outcome": "Insufficient Visual Evidence",
                "summary": f"Automated visual comparison unavailable ({exc}). Administrator review required.",
                "remaining_risks": [],
                "requires_admin_approval": True,
                "verified_at": datetime.now(timezone.utc).isoformat(),
            }

    now_iso = datetime.now(timezone.utc).isoformat()
    patch = {
        "after_image_path": after_path,
        "after_image_uploaded_at": now_iso,
        "after_image_uploaded_by": user.id,
        "before_after_verification": verification,
        "resolution_notes": res_desc or complaint.get("resolution_notes"),
    }
    if mark_resolved:
        patch["status"] = "RESOLVED"
        patch["resolved_at"] = now_iso
        patch["next_follow_up_at"] = None
        patch["overdue_escalated"] = False

    upd = sb.table("complaints").update(patch).eq("id", complaint_id).select("*, department:departments(id, code, name, sla_hours)").single().execute()
    updated = upd.data

    try:
        outcome_note = f" [AI Check: {verification['outcome']}]" if verification else ""
        sb.table("complaint_history").insert(
            {
                "complaint_id": complaint_id,
                "actor_id": user.id,
                "actor_role": "admin",
                "event_type": "RESOLUTION_VERIFIED_AND_RESOLVED" if mark_resolved else "RESOLUTION_EVIDENCE_UPLOADED",
                "from_status": complaint.get("status"),
                "to_status": updated.get("status"),
                "note": f"{res_desc or 'Completion photo uploaded.'}{outcome_note}",
                "is_internal": False,
            }
        ).execute()
    except Exception:
        pass

    signed_after = None
    try:
        s_res = sb.storage.from_("resolution-images").create_signed_url(after_path, 3600)
        if isinstance(s_res, dict):
            signed_after = s_res.get("signedURL") or s_res.get("signedUrl")
    except Exception:
        pass

    return JSONResponse(
        {
            "complaint": updated,
            "verification": verification,
            "signedAfterImageUrl": signed_after,
        }
    )


async def admin_draft_resolution_report(request: Request) -> JSONResponse:
    sb, user, _prof, err_resp = await _authenticate_user(request, require_admin=True)
    if err_resp:
        return err_resp
    if not is_gemini_configured():
        return JSONResponse({"error": "GEMINI_API_KEY is not configured on ADK service."}, status_code=503)

    complaint_id = request.path_params["complaint_id"]
    c_resp = sb.table("complaints").select("*").eq("id", complaint_id).maybe_single().execute()
    complaint = c_resp.data
    if not complaint:
        return JSONResponse({"error": "Complaint not found."}, status_code=404)

    try:
        body = await request.json()
    except Exception:
        body = {}

    try:
        draft = await run_adk_resolution_report_agent(
            complaint=complaint,
            resolution_notes=str(body.get("resolution_notes") or ""),
            session_id=f"report-{uuid.uuid4()}",
            user_id=user.id,
        )
        return JSONResponse({"draft": draft})
    except Exception as exc:
        return JSONResponse({"error": f"Failed to draft report: {exc}"}, status_code=503)


async def student_confirm_resolution(request: Request) -> JSONResponse:
    sb, user, _prof, err_resp = await _authenticate_user(request, require_admin=False)
    if err_resp:
        return err_resp

    complaint_id = request.path_params["complaint_id"]
    c_resp = sb.table("complaints").select("*").eq("id", complaint_id).maybe_single().execute()
    complaint = c_resp.data
    if not complaint:
        return JSONResponse({"error": "Complaint not found."}, status_code=404)
    if complaint.get("student_id") != user.id:
        return JSONResponse({"error": "You can only confirm resolution on your own complaints."}, status_code=403)

    try:
        body = await request.json()
    except Exception:
        body = {}
    confirmed = bool(body.get("confirmed"))
    feedback = str(body.get("feedback") or "").strip()[:1000]
    now_iso = datetime.now(timezone.utc).isoformat()

    patch = (
        {"student_confirmed_resolved": True, "student_confirmed_at": now_iso, "student_feedback": feedback or None}
        if confirmed
        else {
            "status": "REOPENED",
            "resolved_at": None,
            "student_confirmed_resolved": False,
            "student_confirmed_at": now_iso,
            "student_feedback": feedback,
            "reopened_count": (complaint.get("reopened_count") or 0) + 1,
        }
    )
    upd = sb.table("complaints").update(patch).eq("id", complaint_id).select("*").single().execute()
    return JSONResponse({"complaint": upd.data})


@asynccontextmanager
async def lifespan(app: Starlette):
    scheduler.add_job(process_scheduled_followups, "interval", seconds=60, id="adk_followup_checker", replace_existing=True)
    scheduler.start()
    try:
        yield
    finally:
        scheduler.shutdown(wait=False)


app = Starlette(
    lifespan=lifespan,
    middleware=[
        Middleware(
            CORSMiddleware,
            allow_origin_regex=".*",
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    ],
    routes=[
        Route("/health", health, methods=["GET"]),
        Route("/ai/analyze-image", analyze_campus_issue, methods=["POST"]),
        Route("/ai/admin/complaints/{complaint_id}/resolution-verify", admin_resolution_verify, methods=["POST"]),
        Route("/ai/admin/complaints/{complaint_id}/resolution-report", admin_draft_resolution_report, methods=["POST"]),
        Route("/ai/complaints/{complaint_id}/confirm-resolution", student_confirm_resolution, methods=["POST"]),
        Route("/adk/workflows/start", start_workflow, methods=["POST"]),
        Route("/adk/workflows/resume", resume_workflow, methods=["POST"]),
        Route("/adk/workflows/{complaint_id}", workflow_status, methods=["GET"]),
    ],
)

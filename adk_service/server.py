import asyncio
import base64
import hmac
import uuid
from contextlib import asynccontextmanager
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from adk_service.agents import run_adk_vision_solver_agent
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
        Route("/adk/workflows/start", start_workflow, methods=["POST"]),
        Route("/adk/workflows/resume", resume_workflow, methods=["POST"]),
        Route("/adk/workflows/{complaint_id}", workflow_status, methods=["GET"]),
    ],
)

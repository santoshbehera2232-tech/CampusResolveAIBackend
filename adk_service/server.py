import asyncio
import hmac
from contextlib import asynccontextmanager
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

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
        Route("/adk/workflows/start", start_workflow, methods=["POST"]),
        Route("/adk/workflows/resume", resume_workflow, methods=["POST"]),
        Route("/adk/workflows/{complaint_id}", workflow_status, methods=["GET"]),
    ],
)

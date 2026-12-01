import os
from pathlib import Path
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite")
EXPRESS_BACKEND_URL = (os.getenv("APP_BASE_URL") or "http://127.0.0.1:3000").rstrip("/")
ADK_INTERNAL_SECRET = os.getenv("ADK_INTERNAL_SECRET", "dev-internal-adk-secret-change-me")

if GEMINI_API_KEY and not os.getenv("GOOGLE_API_KEY"):
    os.environ["GOOGLE_API_KEY"] = GEMINI_API_KEY


def is_supabase_configured() -> bool:
    return bool(
        SUPABASE_URL
        and SUPABASE_SERVICE_ROLE_KEY
        and "your-project-ref" not in SUPABASE_URL
    )


def is_gemini_configured() -> bool:
    return bool(
        GEMINI_API_KEY
        and "your-gemini" not in GEMINI_API_KEY
    )

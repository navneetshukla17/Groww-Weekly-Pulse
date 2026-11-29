import os
import re
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATA_DIR = BASE_DIR / "data"
OUTPUTS_DIR = BASE_DIR / "outputs"
EMAIL_DRAFTS_DIR = OUTPUTS_DIR / "email_drafts"
NOTES_DOC_PATH = OUTPUTS_DIR / "notes_doc.md"
SAMPLE_CSV_PATH = DATA_DIR / "groww_reviews_sample.csv"
SOURCES_JSON_PATH = DATA_DIR / "sources.json"

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()

_GOOGLE_DOC_URL_RE = re.compile(r"/document/d/([a-zA-Z0-9_-]+)")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _extract_google_doc_id(raw: str) -> str:
    """Extract a Google Doc ID from either a full Docs URL or a raw document ID."""
    cleaned = (raw or "").strip()
    if not cleaned:
        return ""
    match = _GOOGLE_DOC_URL_RE.search(cleaned)
    if match:
        return match.group(1)
    return cleaned.strip("/")


def validate_recipient_email(email: str) -> str:
    """Validate and return a trimmed email address, raising ValueError if malformed."""
    cleaned = (email or "").strip()
    if cleaned and not _EMAIL_RE.match(cleaned):
        raise ValueError(
            f"Invalid recipient email address: '{cleaned}'. Please enter a valid email like name@example.com."
        )
    return cleaned


# Google OAuth2, Google Docs & Gmail Draft MCP targets
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
GOOGLE_REFRESH_TOKEN = os.getenv("GOOGLE_REFRESH_TOKEN", "").strip()
GOOGLE_DOC_ID = _extract_google_doc_id(os.getenv("GOOGLE_DOC_ID", ""))
GMAIL_DRAFT_TO = os.getenv("GMAIL_DRAFT_TO", "research1728@gmail.com").strip() or "research1728@gmail.com"

# Legacy / optional backward-compatible env vars
GMAIL_ACCESS_TOKEN = os.getenv("GMAIL_ACCESS_TOKEN", "").strip()
NOTION_TOKEN = os.getenv("NOTION_TOKEN", "").strip()
NOTION_PAGE_ID = os.getenv("NOTION_PAGE_ID", "").strip()

# Groww app identifiers
GROWW_PLAY_STORE_ID = "com.nextbillion.groww"
GROWW_APP_STORE_ID = "1404871703"

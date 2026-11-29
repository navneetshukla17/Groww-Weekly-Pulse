import base64
import json
from datetime import datetime
from email.message import EmailMessage
import httpx
from mcp.server.mcpserver import MCPServer

from backend.config import (
    EMAIL_DRAFTS_DIR,
    GMAIL_ACCESS_TOKEN,
    GMAIL_DRAFT_TO,
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_DOC_ID,
    GOOGLE_REFRESH_TOKEN,
    NOTES_DOC_PATH,
    OUTPUTS_DIR,
    validate_recipient_email,
)

mcp = MCPServer("milestone5-product-support-mcp")

GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_DOCS_API_BASE = "https://docs.googleapis.com/v1/documents"
GMAIL_DRAFTS_URL = "https://gmail.googleapis.com/gmail/v1/users/me/drafts"
GMAIL_DRAFTS_WEB_URL = "https://mail.google.com/mail/u/0/#drafts"


class GoogleConfigError(RuntimeError):
    """Raised when required Google OAuth or target configuration is missing."""


def _get_google_access_token() -> str:
    """Return a fresh Google OAuth access token via refresh token or legacy fallback."""
    if GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "client_id": GOOGLE_CLIENT_ID,
                    "client_secret": GOOGLE_CLIENT_SECRET,
                    "refresh_token": GOOGLE_REFRESH_TOKEN,
                    "grant_type": "refresh_token",
                },
            )
            resp.raise_for_status()
            token = resp.json().get("access_token", "").strip()
        if not token:
            raise RuntimeError("Google OAuth response did not include an access_token.")
        return token

    if GMAIL_ACCESS_TOKEN:
        return GMAIL_ACCESS_TOKEN

    raise GoogleConfigError(
        "Google OAuth credentials are not configured yet. "
        "Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REFRESH_TOKEN in .env."
    )


def _extract_error_text(response: httpx.Response) -> str:
    """Extract a concise error string from an HTTP error response."""
    try:
        data = response.json()
    except Exception:
        return response.text or ""
    if isinstance(data, dict):
        err = data.get("error")
        desc = data.get("error_description", "")
        if isinstance(err, dict):
            return f"{err.get('status', '')} {err.get('message', '')}".strip()
        return f"{err or ''} {desc}".strip()
    return str(data)


def _friendly_google_error(exc: Exception, service_name: str) -> str:
    """Translate technical Google API/OAuth exceptions into plain-English user messages."""
    if isinstance(exc, GoogleConfigError):
        return (
            f"{service_name} is not connected yet — {exc} "
            "Run `python scripts/google_oauth_setup.py` to finish setup."
        )

    if isinstance(exc, (httpx.TimeoutException, httpx.RequestError)):
        return (
            f"Could not reach {service_name} due to a network or timeout issue. "
            "Please check your internet connection and try again."
        )

    if isinstance(exc, httpx.HTTPStatusError):
        status = exc.response.status_code
        detail = _extract_error_text(exc.response).lower()

        if status == 401 or "invalid_grant" in detail:
            return (
                f"Your Google authorization for {service_name} has expired or been revoked. "
                "Please re-run `python scripts/google_oauth_setup.py` to refresh your token."
            )
        if status == 403:
            return (
                f"Google denied permission for {service_name} (403). "
                "Please ensure the API is enabled in Google Cloud Console and your account has edit/compose access."
            )
        if status == 404:
            return (
                f"The target {service_name} resource was not found (404). "
                "Please verify your GOOGLE_DOC_ID in .env."
            )
        return f"{service_name} returned an unexpected error (HTTP {status})."

    return f"{service_name} sync could not be completed ({exc})."


def _try_google_doc_append(entry_text: str) -> dict:
    """Append entry_text to the configured Google Doc using the Google Docs API."""
    if not GOOGLE_DOC_ID:
        raise GoogleConfigError("GOOGLE_DOC_ID is not set in .env.")

    access_token = _get_google_access_token()
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    doc_url_api = f"{GOOGLE_DOCS_API_BASE}/{GOOGLE_DOC_ID}"

    with httpx.Client(timeout=15.0) as client:
        doc_resp = client.get(doc_url_api, headers=headers)
        doc_resp.raise_for_status()
        doc_data = doc_resp.json()

        content = doc_data.get("body", {}).get("content", [])
        end_index = content[-1].get("endIndex", 1) if content else 1
        insert_index = max(1, end_index - 1)
        text_to_insert = f"\n\n{entry_text}" if end_index > 2 else entry_text

        batch_resp = client.post(
            f"{doc_url_api}:batchUpdate",
            headers=headers,
            json={
                "requests": [
                    {
                        "insertText": {
                            "location": {"index": insert_index},
                            "text": text_to_insert,
                        }
                    }
                ]
            },
        )
        batch_resp.raise_for_status()

    return {
        "doc_id": GOOGLE_DOC_ID,
        "doc_url": f"https://docs.google.com/document/d/{GOOGLE_DOC_ID}/edit",
        "insert_index": insert_index,
    }


def _try_gmail_draft(subject: str, body_text: str, to_email: str) -> dict:
    """Create a Gmail draft (never sent) using the Gmail API."""
    access_token = _get_google_access_token()
    msg = EmailMessage()
    if to_email:
        msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body_text)
    raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("utf-8")

    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    with httpx.Client(timeout=15.0) as client:
        resp = client.post(GMAIL_DRAFTS_URL, headers=headers, json={"message": {"raw": raw}})
        resp.raise_for_status()
        draft_id = resp.json().get("id", "unknown")

    return {
        "draft_id": draft_id,
        "draft_url": GMAIL_DRAFTS_WEB_URL,
    }


@mcp.tool()
def append_to_notes_doc(
    date: str,
    top_themes: list[str],
    weekly_pulse: str,
    identified_fee_issue: str,
    explanation_bullets: list[str],
    source_links: list[str],
) -> str:
    """Append the weekly product pulse and fee explainer to local notes_doc.md and Google Docs."""
    OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)

    record = {
        "date": date,
        "top_themes": top_themes,
        "weekly_pulse": weekly_pulse,
        "identified_fee_issue": identified_fee_issue,
        "explanation_bullets": explanation_bullets,
        "source_links": source_links,
    }

    bullets_md = "\n".join(f"- {b}" for b in explanation_bullets)
    links_md = "\n".join(f"- {u}" for u in source_links)
    themes_md = ", ".join(top_themes)

    entry_md = f"""
---

## Entry — {date}

**Top Themes:** {themes_md}

**Identified Fee Issue:** {identified_fee_issue}

### Weekly Product Pulse
{weekly_pulse}

### Fee Clarification Bullets
{bullets_md}

### Official Sources
{links_md}

```json
{json.dumps(record, indent=2, ensure_ascii=False)}
```
""".lstrip("\n")

    existing = (
        NOTES_DOC_PATH.read_text(encoding="utf-8")
        if NOTES_DOC_PATH.exists()
        else "# Weekly Product Pulse & Fee Log\n\n"
    )
    NOTES_DOC_PATH.write_text(existing + entry_md, encoding="utf-8")

    doc_url = f"https://docs.google.com/document/d/{GOOGLE_DOC_ID}/edit" if GOOGLE_DOC_ID else ""
    live_synced = False
    external_status = "Local notes_doc.md updated"

    try:
        doc_res = _try_google_doc_append(entry_md)
        live_synced = True
        doc_url = doc_res["doc_url"]
        external_status = f"{external_status}; Google Doc {doc_res['doc_id']} updated"
        user_message = "Saved to local outputs/notes_doc.md and synced to Google Docs."
    except Exception as exc:
        friendly = _friendly_google_error(exc, "Google Docs")
        external_status = f"{external_status}; Google Docs skipped ({friendly})"
        user_message = f"Saved to local outputs/notes_doc.md. {friendly}"

    payload = {
        "status": "appended",
        "target_file": str(NOTES_DOC_PATH),
        "live_synced": live_synced,
        "live_provider": "google_docs",
        "user_message": user_message,
        "external": external_status,
        "entry_markdown": entry_md,
    }
    if doc_url:
        payload["doc_url"] = doc_url

    return json.dumps(payload)


@mcp.tool()
def create_email_draft(
    subject: str,
    weekly_pulse: str,
    explanation_bullets: list[str],
    source_links: list[str],
    last_checked: str,
    to_email: str = "",
) -> str:
    """Create a local and Gmail email draft (auto-send disabled) for the Weekly Pulse & Fee Explainer."""
    recipient = validate_recipient_email((to_email or "").strip() or GMAIL_DRAFT_TO)

    EMAIL_DRAFTS_DIR.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")

    bullets_text = "\n".join(f"• {b}" for b in explanation_bullets)
    links_text = "\n".join(f"- {u}" for u in source_links)

    body_text = f"""Hi Team,

{weekly_pulse}

------------------------------------------------------------
REUSABLE CUSTOMER SUPPORT SNIPPET — FEE CLARIFICATION
------------------------------------------------------------
{bullets_text}

Official Sources:
{links_text}

Last checked: {last_checked}
"""

    eml_msg = EmailMessage()
    if recipient:
        eml_msg["To"] = recipient
    eml_msg["Subject"] = subject
    eml_msg["X-Unsent"] = "1"
    eml_msg.set_content(body_text)

    eml_path = EMAIL_DRAFTS_DIR / f"draft_{ts}.eml"
    md_path = EMAIL_DRAFTS_DIR / f"draft_{ts}.md"
    eml_path.write_bytes(eml_msg.as_bytes())
    md_path.write_text(f"To: {recipient}\nSubject: {subject}\n\n{body_text}", encoding="utf-8")

    live_synced = False
    draft_id = None
    draft_url = None
    external_status = "Saved as local .eml & .md draft (auto-send disabled)"

    try:
        gmail_res = _try_gmail_draft(subject, body_text, to_email=recipient)
        live_synced = True
        draft_id = gmail_res["draft_id"]
        draft_url = gmail_res["draft_url"]
        external_status = f"{external_status}; Gmail draft created (id={draft_id})"
        user_message = (
            f"Saved local .eml & .md draft for {recipient} (auto-send disabled) "
            "and created a Gmail draft."
        )
    except Exception as exc:
        friendly = _friendly_google_error(exc, "Gmail")
        external_status = f"{external_status}; Gmail skipped ({friendly})"
        user_message = (
            f"Saved local .eml & .md draft for {recipient} (auto-send disabled). {friendly}"
        )

    payload = {
        "status": "draft_created",
        "auto_sent": False,
        "to": recipient,
        "subject": subject,
        "eml_path": str(eml_path),
        "md_path": str(md_path),
        "live_synced": live_synced,
        "live_provider": "gmail",
        "user_message": user_message,
        "external": external_status,
        "body": body_text,
    }
    if draft_id:
        payload["draft_id"] = draft_id
    if draft_url:
        payload["draft_url"] = draft_url

    return json.dumps(payload)


if __name__ == "__main__":
    mcp.run(transport="stdio")

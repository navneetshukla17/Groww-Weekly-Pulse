import json
import os
import sys
from datetime import date, datetime
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from backend.config import BASE_DIR, GMAIL_DRAFT_TO


def _server_params() -> StdioServerParameters:
    return StdioServerParameters(
        command=sys.executable,
        args=["-m", "backend.mcp_server"],
        cwd=str(BASE_DIR),
        env=os.environ.copy(),
    )


def build_mcp_payloads(
    intelligence: dict,
    pulse: dict,
    explainer: dict,
    recipient_email: str | None = None,
) -> dict:
    """Build tool argument payloads for append_to_notes_doc and create_email_draft."""
    today = date.today().isoformat()
    top_themes = [t["name"] for t in intelligence.get("top_3_themes", [])]
    fee_issue_title = intelligence.get("identified_fee_issue", {}).get("title", "Mutual Fund Fee Issue")
    source_urls = [s["url"] for s in explainer.get("source_links", [])]
    resolved_recipient = (recipient_email or "").strip() or GMAIL_DRAFT_TO

    notes_payload = {
        "date": today,
        "top_themes": top_themes,
        "weekly_pulse": pulse.get("pulse_markdown", ""),
        "identified_fee_issue": fee_issue_title,
        "explanation_bullets": explainer.get("bullets", []),
        "source_links": source_urls,
    }

    email_payload = {
        "subject": f"Weekly Product Pulse + Customer Clarification — {today}",
        "weekly_pulse": pulse.get("pulse_markdown", ""),
        "explanation_bullets": explainer.get("bullets", []),
        "source_links": source_urls,
        "last_checked": explainer.get("last_checked", today),
        "to_email": resolved_recipient,
    }

    return {
        "append_to_notes_doc": notes_payload,
        "create_email_draft": email_payload,
    }


async def preview_mcp_actions(
    intelligence: dict,
    pulse: dict,
    explainer: dict,
    recipient_email: str | None = None,
) -> dict:
    """Discover MCP tools and return queued payloads for explicit user approval."""
    payloads = build_mcp_payloads(intelligence, pulse, explainer, recipient_email=recipient_email)
    async with stdio_client(_server_params()) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools_resp = await session.list_tools()
            tools = [
                {"name": t.name, "description": t.description or ""}
                for t in tools_resp.tools
            ]

    return {
        "mcp_server": "backend.mcp_server (stdio)",
        "approval_required": True,
        "status": "pending_approval",
        "default_recipient_email": GMAIL_DRAFT_TO,
        "discovered_tools": tools,
        "queued_calls": [
            {"tool": "append_to_notes_doc", "arguments": payloads["append_to_notes_doc"]},
            {"tool": "create_email_draft", "arguments": payloads["create_email_draft"]},
        ],
    }


async def execute_mcp_actions(
    approved: bool,
    intelligence: dict,
    pulse: dict,
    explainer: dict,
    recipient_email: str | None = None,
) -> dict:
    """Execute approval-gated MCP tools over stdio."""
    if not approved:
        raise PermissionError("MCP execution blocked: explicit user approval is required.")

    payloads = build_mcp_payloads(intelligence, pulse, explainer, recipient_email=recipient_email)
    logs: list[dict] = []

    def _log(msg: str, state: str = "info"):
        logs.append({
            "timestamp": datetime.now().strftime("%H:%M:%S"),
            "state": state,
            "message": msg,
        })

    _log("User approval confirmed. Starting MCP stdio session...", "approved")

    async with stdio_client(_server_params()) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            _log("MCP ClientSession initialized with backend.mcp_server", "info")

            _log("Calling MCP tool: append_to_notes_doc", "running")
            notes_res = await session.call_tool(
                "append_to_notes_doc",
                arguments=payloads["append_to_notes_doc"],
            )
            notes_text = notes_res.content[0].text if notes_res.content else "{}"
            notes_data = json.loads(notes_text)
            _log(f"append_to_notes_doc completed ({notes_data.get('external', 'ok')})", "success")

            _log("Calling MCP tool: create_email_draft", "running")
            email_res = await session.call_tool(
                "create_email_draft",
                arguments=payloads["create_email_draft"],
            )
            email_text = email_res.content[0].text if email_res.content else "{}"
            email_data = json.loads(email_text)
            _log(f"create_email_draft completed ({email_data.get('external', 'ok')})", "success")

    return {
        "status": "executed",
        "logs": logs,
        "notes_result": notes_data,
        "email_result": email_data,
    }

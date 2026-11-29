import asyncio
import csv
import io
import json
import httpx
import pytest
from fastapi.testclient import TestClient

from backend.config import GMAIL_DRAFT_TO, _extract_google_doc_id
from backend.fee_explainer import generate_fee_explainer
from backend.intelligence import analyze_reviews
from backend.main import app
from backend.mcp_client import build_mcp_payloads, execute_mcp_actions, preview_mcp_actions
from backend.mcp_server import append_to_notes_doc, create_email_draft
from backend.pulse_generator import _enforce_word_limit, generate_weekly_pulse
from backend.reviews_fetcher import load_sample_csv, parse_csv_reviews


@pytest.fixture(autouse=True)
def _disable_live_gemini(monkeypatch):
    monkeypatch.setattr("backend.intelligence.GEMINI_API_KEY", "")
    monkeypatch.setattr("backend.pulse_generator.GEMINI_API_KEY", "")
    monkeypatch.setattr("backend.fee_explainer.GEMINI_API_KEY", "")


def test_sample_csv_loads():
    data = load_sample_csv()
    assert data["total_count"] >= 10
    assert len(data["reviews"]) == data["total_count"]
    assert "Google Play" in data["sources"]


def test_parse_custom_csv():
    csv_text = "review,rating,date,source\nExit load was deducted unexpectedly,1,2026-11-01,Google Play\n"
    data = parse_csv_reviews(csv_text)
    assert data["total_count"] == 1
    assert data["reviews"][0]["text"] == "Exit load was deducted unexpectedly"


def test_intelligence_and_pulse_and_explainer_constraints():
    reviews = load_sample_csv()["reviews"]
    intel = analyze_reviews(reviews)
    assert 1 <= len(intel["themes"]) <= 5
    assert len(intel["top_3_themes"]) <= 3
    assert len(intel["quotes"]) == 3
    assert intel["identified_fee_issue"]["title"]

    pulse = generate_weekly_pulse(intel)
    assert pulse["word_count"] <= 250
    assert len(pulse["pulse_markdown"].split()) <= 250

    explainer = generate_fee_explainer(intel["identified_fee_issue"])
    assert 1 <= len(explainer["bullets"]) <= 6
    assert len(explainer["source_links"]) == 2
    assert explainer["last_checked"]


def test_mcp_approval_gating_blocks_unapproved():
    reviews = load_sample_csv()["reviews"]
    intel = analyze_reviews(reviews)
    pulse = generate_weekly_pulse(intel)
    explainer = generate_fee_explainer(intel["identified_fee_issue"])

    with pytest.raises(PermissionError):
        asyncio.run(execute_mcp_actions(False, intel, pulse, explainer))

    client = TestClient(app)
    resp = client.post(
        "/api/mcp/execute",
        json={
            "approved": False,
            "intelligence": intel,
            "pulse": pulse,
            "explainer": explainer,
        },
    )
    assert resp.status_code == 403


def test_mcp_preview_discovers_real_tools():
    reviews = load_sample_csv()["reviews"]
    intel = analyze_reviews(reviews)
    pulse = generate_weekly_pulse(intel)
    explainer = generate_fee_explainer(intel["identified_fee_issue"])

    preview = asyncio.run(preview_mcp_actions(intel, pulse, explainer))
    tool_names = {t["name"] for t in preview["discovered_tools"]}
    assert "append_to_notes_doc" in tool_names
    assert "create_email_draft" in tool_names
    assert preview["approval_required"] is True


def test_sample_csv_download_and_reupload_roundtrip():
    client = TestClient(app)
    dl_resp = client.get("/api/reviews/sample/download")
    assert dl_resp.status_code == 200
    assert "text/csv" in dl_resp.headers.get("content-type", "")
    assert "groww_reviews_sample.csv" in dl_resp.headers.get("content-disposition", "")

    csv_text = dl_resp.content.decode("utf-8")
    reader = csv.DictReader(io.StringIO(csv_text))
    assert reader.fieldnames == ["date", "source", "rating", "author", "text"]
    rows = list(reader)
    assert len(rows) >= 35
    assert all(row["text"].strip() for row in rows)

    upload_resp = client.post(
        "/api/reviews/upload",
        files={"file": ("groww_reviews_sample.csv", dl_resp.content, "text/csv")},
    )
    assert upload_resp.status_code == 200
    upload_data = upload_resp.json()
    assert upload_data["mode"] == "csv_upload"
    assert upload_data["total_count"] >= 35
    assert len(upload_data["reviews"]) == upload_data["total_count"]

    intel = analyze_reviews(upload_data["reviews"])
    assert 1 <= len(intel["themes"]) <= 5
    assert intel["identified_fee_issue"]["title"]


def test_enforce_word_limit_drops_dangling_list_number():
    prefix = " ".join(["word"] * 243)
    text = f"{prefix}\n1. First action item.\n2. Second action item.\n3. Third action item that exceeds limit."
    trimmed = _enforce_word_limit(text, max_words=250)
    assert not trimmed.endswith("3.")
    assert len(trimmed.split()) <= 250


def test_extract_google_doc_id_handles_url_and_raw_id():
    assert _extract_google_doc_id("https://docs.google.com/document/d/1AbC_dEf-12345/edit") == "1AbC_dEf-12345"
    assert _extract_google_doc_id("https://docs.google.com/document/d/1AbC_dEf-12345/view?usp=sharing") == "1AbC_dEf-12345"
    assert _extract_google_doc_id("  1AbC_dEf-12345  ") == "1AbC_dEf-12345"
    assert _extract_google_doc_id("") == ""


def test_build_mcp_payloads_default_and_custom_recipient():
    intel = {"top_3_themes": [{"name": "Fees"}], "identified_fee_issue": {"title": "Exit Load"}}
    pulse = {"pulse_markdown": "Pulse summary"}
    explainer = {"bullets": ["Bullet 1"], "source_links": [{"url": "https://example.com"}], "last_checked": "2026-11-28"}

    default_payloads = build_mcp_payloads(intel, pulse, explainer)
    assert default_payloads["create_email_draft"]["to_email"] == GMAIL_DRAFT_TO

    custom_payloads = build_mcp_payloads(intel, pulse, explainer, recipient_email="support@example.com")
    assert custom_payloads["create_email_draft"]["to_email"] == "support@example.com"


def test_mcp_preview_includes_default_recipient_and_validates_email():
    reviews = load_sample_csv()["reviews"]
    intel = analyze_reviews(reviews)
    pulse = generate_weekly_pulse(intel)
    explainer = generate_fee_explainer(intel["identified_fee_issue"])

    preview = asyncio.run(preview_mcp_actions(intel, pulse, explainer))
    assert preview["default_recipient_email"] == GMAIL_DRAFT_TO

    client = TestClient(app)
    bad_preview = client.post(
        "/api/mcp/preview",
        json={"intelligence": intel, "pulse": pulse, "explainer": explainer, "recipient_email": "not-an-email"},
    )
    assert bad_preview.status_code == 400

    bad_execute = client.post(
        "/api/mcp/execute",
        json={"approved": True, "intelligence": intel, "pulse": pulse, "explainer": explainer, "recipient_email": "bad@"},
    )
    assert bad_execute.status_code == 400


def test_mcp_tools_local_fallback_when_unconfigured(monkeypatch, tmp_path):
    notes_path = tmp_path / "notes_doc.md"
    drafts_dir = tmp_path / "email_drafts"
    monkeypatch.setattr("backend.mcp_server.OUTPUTS_DIR", tmp_path)
    monkeypatch.setattr("backend.mcp_server.NOTES_DOC_PATH", notes_path)
    monkeypatch.setattr("backend.mcp_server.EMAIL_DRAFTS_DIR", drafts_dir)
    monkeypatch.setattr("backend.mcp_server.GOOGLE_CLIENT_ID", "")
    monkeypatch.setattr("backend.mcp_server.GOOGLE_CLIENT_SECRET", "")
    monkeypatch.setattr("backend.mcp_server.GOOGLE_REFRESH_TOKEN", "")
    monkeypatch.setattr("backend.mcp_server.GOOGLE_DOC_ID", "")
    monkeypatch.setattr("backend.mcp_server.GMAIL_ACCESS_TOKEN", "")

    notes_res = json.loads(
        append_to_notes_doc(
            date="2026-11-28",
            top_themes=["Exit Load"],
            weekly_pulse="Pulse text",
            identified_fee_issue="Exit Load Confusion",
            explanation_bullets=["Bullet 1"],
            source_links=["https://groww.in"],
        )
    )
    assert notes_res["status"] == "appended"
    assert notes_res["live_synced"] is False
    assert notes_res["live_provider"] == "google_docs"
    assert "outputs/notes_doc.md" in notes_res["user_message"]
    assert "not connected yet" in notes_res["user_message"].lower()
    assert notes_path.exists()

    draft_res = json.loads(
        create_email_draft(
            subject="Weekly Pulse",
            weekly_pulse="Pulse text",
            explanation_bullets=["Bullet 1"],
            source_links=["https://groww.in"],
            last_checked="2026-11-28",
            to_email="qa@example.com",
        )
    )
    assert draft_res["status"] == "draft_created"
    assert draft_res["auto_sent"] is False
    assert draft_res["to"] == "qa@example.com"
    assert draft_res["live_synced"] is False
    assert draft_res["live_provider"] == "gmail"
    assert "auto-send disabled" in draft_res["user_message"].lower()
    assert "not connected yet" in draft_res["user_message"].lower()
    assert (tmp_path / "email_drafts").exists()

    with pytest.raises(ValueError):
        create_email_draft(
            subject="Weekly Pulse",
            weekly_pulse="Pulse text",
            explanation_bullets=["Bullet 1"],
            source_links=["https://groww.in"],
            last_checked="2026-11-28",
            to_email="invalid-email",
        )


def test_mcp_tools_mocked_google_docs_and_gmail_success_and_errors(monkeypatch, tmp_path):
    monkeypatch.setattr("backend.mcp_server.OUTPUTS_DIR", tmp_path)
    monkeypatch.setattr("backend.mcp_server.NOTES_DOC_PATH", tmp_path / "notes_doc.md")
    monkeypatch.setattr("backend.mcp_server.EMAIL_DRAFTS_DIR", tmp_path / "email_drafts")
    monkeypatch.setattr("backend.mcp_server.GOOGLE_CLIENT_ID", "cid")
    monkeypatch.setattr("backend.mcp_server.GOOGLE_CLIENT_SECRET", "csec")
    monkeypatch.setattr("backend.mcp_server.GOOGLE_REFRESH_TOKEN", "rtok")
    monkeypatch.setattr("backend.mcp_server.GOOGLE_DOC_ID", "doc123")

    calls = []

    class MockSuccessClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, headers=None):
            calls.append(("GET", url))
            req = httpx.Request("GET", url)
            return httpx.Response(200, request=req, json={"body": {"content": [{"endIndex": 15}]}})

        def post(self, url, data=None, headers=None, json=None):
            calls.append(("POST", url, json))
            req = httpx.Request("POST", url)
            if "oauth2.googleapis.com/token" in url:
                return httpx.Response(200, request=req, json={"access_token": "fresh-token"})
            if ":batchUpdate" in url:
                return httpx.Response(200, request=req, json={"documentId": "doc123"})
            if "gmail.googleapis.com" in url:
                return httpx.Response(200, request=req, json={"id": "draft-999"})
            raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr("backend.mcp_server.httpx.Client", MockSuccessClient)

    notes_res = json.loads(
        append_to_notes_doc(
            date="2026-11-28",
            top_themes=["Exit Load"],
            weekly_pulse="Pulse text",
            identified_fee_issue="Exit Load Confusion",
            explanation_bullets=["Bullet 1"],
            source_links=["https://groww.in"],
        )
    )
    assert notes_res["live_synced"] is True
    assert notes_res["doc_url"] == "https://docs.google.com/document/d/doc123/edit"
    assert "synced to Google Docs" in notes_res["user_message"]

    batch_call = [c for c in calls if c[0] == "POST" and ":batchUpdate" in c[1]][0]
    insert_req = batch_call[2]["requests"][0]["insertText"]
    assert insert_req["location"]["index"] == 14
    assert insert_req["text"].startswith("\n\n")

    draft_res = json.loads(
        create_email_draft(
            subject="Weekly Pulse",
            weekly_pulse="Pulse text",
            explanation_bullets=["Bullet 1"],
            source_links=["https://groww.in"],
            last_checked="2026-11-28",
            to_email="team@example.com",
        )
    )
    assert draft_res["live_synced"] is True
    assert draft_res["draft_id"] == "draft-999"
    assert draft_res["draft_url"] == "https://mail.google.com/mail/u/0/#drafts"
    assert "created a Gmail draft" in draft_res["user_message"]

    class Mock403Client(MockSuccessClient):
        def get(self, url, headers=None):
            req = httpx.Request("GET", url)
            return httpx.Response(403, request=req, json={"error": {"message": "Insufficient Permission"}})

    monkeypatch.setattr("backend.mcp_server.httpx.Client", Mock403Client)
    err_res = json.loads(
        append_to_notes_doc(
            date="2026-11-28",
            top_themes=["Exit Load"],
            weekly_pulse="Pulse text",
            identified_fee_issue="Exit Load Confusion",
            explanation_bullets=["Bullet 1"],
            source_links=["https://groww.in"],
        )
    )
    assert err_res["live_synced"] is False
    assert "403" in err_res["user_message"]
    assert "Saved to local outputs/notes_doc.md" in err_res["user_message"]

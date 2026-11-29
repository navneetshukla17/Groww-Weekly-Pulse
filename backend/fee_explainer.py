import json
import re
from datetime import date
from google import genai
from google.genai import types

from backend.config import GEMINI_API_KEY, GEMINI_MODEL, SOURCES_JSON_PATH


def _load_sources() -> list[dict]:
    return json.loads(SOURCES_JSON_PATH.read_text(encoding="utf-8"))


def _select_top_sources(fee_issue: dict, sources: list[dict], top_k: int = 2) -> list[dict]:
    query_text = " ".join([
        fee_issue.get("title", ""),
        fee_issue.get("description", ""),
        " ".join(fee_issue.get("keywords", [])),
    ]).lower()

    scored = []
    for src in sources:
        score = 0
        for topic in src.get("topics", []):
            if topic.lower() in query_text:
                score += 3
        for word in re.findall(r"[a-z0-9]+", query_text):
            if len(word) > 2 and word in " ".join(src.get("facts", [])).lower():
                score += 1
        scored.append((score, src))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [s for _, s in scored[:top_k]]


def generate_fee_explainer(fee_issue: dict) -> dict:
    sources = _load_sources()
    top_sources = _select_top_sources(fee_issue, sources, top_k=2)

    source_links = [
        {"title": s["title"], "url": s["url"], "publisher": s["publisher"]}
        for s in top_sources
    ]
    grounded_facts = []
    for s in top_sources:
        grounded_facts.extend(s.get("facts", []))

    last_checked = date.today().isoformat()

    if not GEMINI_API_KEY:
        bullets = grounded_facts[:6]
        return {
            "engine": "deterministic_fallback",
            "fee_issue_title": fee_issue.get("title", "Mutual Fund Fee Clarification"),
            "bullets": bullets,
            "source_links": source_links,
            "last_checked": last_checked,
        }

    prompt = f"""You are writing a standardized customer-support clarification for a recurring mutual fund fee confusion.

Identified Fee Issue:
Title: {fee_issue.get("title")}
Description: {fee_issue.get("description")}

Verified Official Facts (use ONLY these facts, do NOT invent numbers or give financial advice):
{json.dumps(grounded_facts, indent=2)}

Return a strict JSON object with a single key "bullets": an array of MAX 6 short, clear bullet strings (<= 25 words each).
Tone: Neutral, facts-only, empathetic but strictly informational. No marketing language.
"""

    try:
        client = genai.Client(api_key=GEMINI_API_KEY, http_options={"api_version": "v1beta"})
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
        raw_text = (response.text or "").strip()
        raw_text = re.sub(r"^```json\s*|\s*```$", "", raw_text)
        data = json.loads(raw_text)
        bullets = [str(b).strip().lstrip("-• ") for b in (data.get("bullets") or []) if str(b).strip()][:6]
        if not bullets:
            bullets = grounded_facts[:6]
        engine = GEMINI_MODEL
    except Exception:
        bullets = grounded_facts[:6]
        engine = "deterministic_fallback"

    return {
        "engine": engine,
        "fee_issue_title": fee_issue.get("title", "Mutual Fund Fee Clarification"),
        "bullets": bullets,
        "source_links": source_links,
        "last_checked": last_checked,
    }

import re

from google import genai
from google.genai import types

from backend.config import GEMINI_API_KEY, GEMINI_MODEL


def _count_words(text: str) -> int:
    return len(text.split())


def _enforce_word_limit(text: str, max_words: int = 250) -> str:
    if max_words <= 0:
        return ""
    matches = list(re.finditer(r"\S+", text))
    if len(matches) <= max_words:
        return text.strip()
    cutoff = matches[max_words - 1].end()
    trimmed = text[:cutoff].strip()

    # Prefer cutting at the end of a complete line or sentence (avoiding list numbers like "3.")
    last_nl = trimmed.rfind("\n")
    sentence_ends = [m.end() for m in re.finditer(r"(?<!\b\d)[.!?](?=\s|$)", trimmed)]
    last_sent = sentence_ends[-1] if sentence_ends else -1
    best_break = max(last_nl, last_sent)
    if best_break > len(trimmed) * 0.5:
        trimmed = trimmed[:best_break].strip()

    # Strip any trailing dangling list marker (e.g. "3.", "-") or empty heading
    lines = trimmed.splitlines()
    while lines:
        tail = lines[-1].strip()
        if not tail or re.fullmatch(r"(?:[-*+]|\d+\.?)", tail) or re.fullmatch(r"(?:#{1,4}\s+.*|\*\*[^*]+?\*\*:?)", tail):
            lines.pop()
        else:
            break
    return "\n".join(lines).strip()


def _fallback_pulse(intelligence: dict) -> str:
    top_3 = intelligence.get("top_3_themes", [])
    quotes = intelligence.get("quotes", [])
    fee_issue = intelligence.get("identified_fee_issue", {})

    themes_lines = "\n".join(
        f"- {t['name']} ({t['count']} mentions, {t['sentiment']}): {t['summary'][:100].rstrip()}"
        for t in top_3[:3]
    )
    quotes_lines = "\n".join(
        f'- "{q["quote"][:80].rstrip()}" ({q.get("source", "User")})'
        for q in quotes[:3]
    )
    fee_desc = fee_issue.get(
        "description",
        "Users are surprised by exit load and statutory deductions on mutual fund redemptions.",
    )[:150].rstrip()
    pulse = f"""### Weekly Product Pulse — Groww Mutual Funds

**Top Themes:**
{themes_lines}

**Supporting User Quotes:**
{quotes_lines}

**Key Observation:**
{fee_issue.get("title", "Fee confusion")}: {fee_desc}

**Action Ideas for Product Team:**
1. Show estimated AMC exit load (with SIP FIFO eligibility) pre-redemption.
2. Clarify "0% Groww commission" vs. AMC exit load, stamp duty, and STT.
3. Add tooltips for 7-day liquid fund exit loads and 10% free-exit limits."""
    return _enforce_word_limit(pulse, 250)


def generate_weekly_pulse(intelligence: dict) -> dict:
    if not GEMINI_API_KEY:
        md = _fallback_pulse(intelligence)
        return {
            "engine": "deterministic_fallback",
            "pulse_markdown": md,
            "word_count": _count_words(md),
            "max_words": 250,
        }

    prompt = f"""Write a concise internal **Weekly Product Pulse** in Markdown for the Groww Mutual Funds product team based ONLY on these insights.

STRICT CONSTRAINTS:
- Total length MUST be <= 220 words (hard limit: 250 words).
- Include these 4 sections:
  1. **Top Themes** (summary of the top 3 themes)
  2. **Supporting User Quotes** (the 3 user quotes)
  3. **Key Observation** (what is going wrong / trending)
  4. **3 Action Ideas for Product Team** (numbered 1-3)
- Neutral, crisp internal product memo tone. No fluff or filler.

Insights:
Top 3 Themes: {intelligence.get("top_3_themes")}
Quotes: {intelligence.get("quotes")}
Fee Issue: {intelligence.get("identified_fee_issue")}
"""

    try:
        client = genai.Client(api_key=GEMINI_API_KEY, http_options={"api_version": "v1beta"})
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.2),
        )
        md = (response.text or "").strip()
        if not md:
            md = _fallback_pulse(intelligence)
        else:
            md = _enforce_word_limit(md, 250)
        return {
            "engine": GEMINI_MODEL,
            "pulse_markdown": md,
            "word_count": _count_words(md),
            "max_words": 250,
        }
    except Exception:
        md = _fallback_pulse(intelligence)
        return {
            "engine": "deterministic_fallback",
            "pulse_markdown": md,
            "word_count": _count_words(md),
            "max_words": 250,
        }

import json
import re
from collections import Counter
from google import genai
from google.genai import types
from pydantic import BaseModel

from backend.config import GEMINI_API_KEY, GEMINI_MODEL


class _ThemeItem(BaseModel):
    name: str
    count: int
    sentiment: str
    summary: str


class _QuoteItem(BaseModel):
    quote: str
    source: str
    date: str
    rating: int


class _FeeIssue(BaseModel):
    title: str
    description: str
    affected_mentions: int
    keywords: list[str]


class _IntelligenceOutput(BaseModel):
    themes: list[_ThemeItem]
    top_3_themes: list[_ThemeItem]
    quotes: list[_QuoteItem]
    identified_fee_issue: _FeeIssue


def _fallback_intelligence(reviews: list[dict]) -> dict:
    theme_rules = [
        ("Exit Load & Redemption Fee Confusion", ["exit load", "1%", "10%", "redeem", "redemption", "deduct", "graded"], "Negative"),
        ("Zero-Fee vs Statutory Charge Misunderstanding", ["zero", "0%", "stamp duty", "stt", "fee", "charges", "hidden"], "Negative"),
        ("SIP Mandate & Autopay Friction", ["sip", "mandate", "autopay", "upi", "installment", "lock-in"], "Mixed"),
        ("Support & App UX Delays", ["support", "chat", "bot", "freeze", "nav", "reply", "days"], "Negative"),
        ("Portfolio Tracking & Direct Plan Experience", ["ui", "smooth", "best", "xirr", "direct", "easy", "beginner"], "Positive"),
    ]

    counts: Counter = Counter()
    theme_samples: dict[str, list[dict]] = {name: [] for name, _, _ in theme_rules}

    for r in reviews:
        txt = r["text"].lower()
        matched = False
        for name, kws, _ in theme_rules:
            if any(kw in txt for kw in kws):
                counts[name] += 1
                theme_samples[name].append(r)
                matched = True
                break
        if not matched:
            counts["Portfolio Tracking & Direct Plan Experience"] += 1
            theme_samples["Portfolio Tracking & Direct Plan Experience"].append(r)

    themes = []
    for name, _, sentiment in theme_rules:
        c = counts[name]
        if c > 0:
            themes.append({
                "name": name,
                "count": c,
                "sentiment": sentiment,
                "summary": f"{c} review(s) mentioned issues or feedback related to {name.lower()}.",
            })

    themes.sort(key=lambda x: x["count"], reverse=True)
    themes = themes[:5]
    top_3_themes = themes[:3]

    # Pick 3 verbatim quotes prioritizing fee/charge reviews
    quote_candidates = []
    for t in top_3_themes:
        quote_candidates.extend(theme_samples.get(t["name"], []))
    if len(quote_candidates) < 3:
        quote_candidates.extend(reviews)

    seen_ids = set()
    quotes = []
    for r in quote_candidates:
        if r["id"] in seen_ids:
            continue
        seen_ids.add(r["id"])
        quotes.append({
            "quote": r["text"],
            "source": r.get("source", "Review"),
            "date": r.get("date", ""),
            "rating": r.get("rating", 0),
        })
        if len(quotes) == 3:
            break

    fee_mentions = counts["Exit Load & Redemption Fee Confusion"] + counts["Zero-Fee vs Statutory Charge Misunderstanding"]
    return {
        "engine": "deterministic_fallback",
        "themes": themes,
        "top_3_themes": top_3_themes,
        "quotes": quotes,
        "identified_fee_issue": {
            "title": "Exit Load & Statutory Charge Confusion on Mutual Fund Redemptions",
            "description": (
                "Users expect ₹0 total charges due to '0% commission' messaging, but encounter unexpected "
                "AMC exit loads (1% within 12 months / FIFO per SIP installment / 7-day liquid fund graded load) "
                "and statutory stamp duty (0.005%) / STT deductions at redemption."
            ),
            "affected_mentions": max(fee_mentions, 1),
            "keywords": ["exit load", "stamp duty", "stt", "zero commission", "sip fifo", "redemption"],
        },
    }


def analyze_reviews(reviews: list[dict]) -> dict:
    if not reviews:
        raise ValueError("Cannot analyze an empty list of reviews.")

    if not GEMINI_API_KEY:
        return _fallback_intelligence(reviews)

    compact_reviews = [
        {
            "id": r.get("id"),
            "source": r.get("source"),
            "date": r.get("date"),
            "rating": r.get("rating"),
            "text": r.get("text", "")[:400],
        }
        for r in reviews[:50]
    ]

    prompt = f"""You are a Product & Support Intelligence analyst for Groww (specifically focusing on Mutual Funds / Axis Mutual Fund investor experience).

Analyze the following {len(compact_reviews)} customer reviews and return a strict JSON object with these exact keys:
1. "themes": array of MAX 5 theme objects, each with:
   - "name": concise theme name
   - "count": integer number of reviews in this theme
   - "sentiment": "Negative" | "Mixed" | "Positive"
   - "summary": 1 concise factual sentence summarizing this theme
2. "top_3_themes": array of the top 3 themes from "themes" ranked by count/impact (same object shape).
3. "quotes": array of EXACTLY 3 real verbatim user quotes copied directly from the input reviews, each with:
   - "quote": exact verbatim quote from a review
   - "source": source from that review
   - "date": date from that review
   - "rating": integer rating from that review
4. "identified_fee_issue": object highlighting 1 recurring fee/charge confusion from the reviews:
   - "title": concise fee issue title (e.g., "Exit Load Confusion on Mutual Fund SIP Redemptions")
   - "description": 1-2 factual sentences explaining what users are confused about
   - "affected_mentions": integer count of reviews mentioning this fee confusion
   - "keywords": array of 4-6 lowercase keywords for official doc lookup (e.g., ["exit load", "stamp duty", "sip", "redemption"])

Reviews JSON:
{json.dumps(compact_reviews, ensure_ascii=False)}
"""

    try:
        client = genai.Client(api_key=GEMINI_API_KEY, http_options={"api_version": "v1beta"})
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=_IntelligenceOutput,
                temperature=0.2,
            ),
        )
        raw_text = (response.text or "").strip()
        raw_text = re.sub(r"^```json\s*|\s*```$", "", raw_text)
        data = json.loads(raw_text)

        themes = (data.get("themes") or [])[:5]
        top_3 = (data.get("top_3_themes") or themes[:3])[:3]
        quotes = (data.get("quotes") or [])[:3]
        fee_issue = data.get("identified_fee_issue") or {}

        if not themes or not quotes or not fee_issue.get("title"):
            return _fallback_intelligence(reviews)

        return {
            "engine": GEMINI_MODEL,
            "themes": themes,
            "top_3_themes": top_3,
            "quotes": quotes,
            "identified_fee_issue": fee_issue,
        }
    except Exception:
        return _fallback_intelligence(reviews)

import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Any
import httpx
from google_play_scraper import Sort, reviews as gp_reviews

from backend.config import (
    GROWW_APP_STORE_ID,
    GROWW_PLAY_STORE_ID,
    SAMPLE_CSV_PATH,
)

MF_FEE_KEYWORDS = [
    "mutual fund", "sip", "exit load", "expense ratio", "ter",
    "stamp duty", "nav", "elss", "axis", "amc", "redemption",
    "redeem", "withdraw", "withdrawal", "charge", "charges", "fee",
    "fees", "deduct", "deducted", "stt", "lock-in", "mandate", "autopay",
]


def _parse_date(val: Any) -> datetime | None:
    if isinstance(val, datetime):
        return val.replace(tzinfo=None)
    if not val:
        return None
    s = str(val).strip()
    for fmt in (
        "%Y-%m-%d",
        "%Y-%m-%dT%H:%M:%S",
        "%Y-%m-%d %H:%M:%S",
        "%d-%m-%Y",
        "%d/%m/%Y",
        "%m/%d/%Y",
    ):
        try:
            return datetime.strptime(s[:19], fmt)
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).replace(tzinfo=None)
    except ValueError:
        return None


def _matches_mf_keywords(text: str) -> bool:
    lower = text.lower()
    return any(kw in lower for kw in MF_FEE_KEYWORDS)


def _fetch_google_play(weeks: int = 12, limit: int = 120, lang: str = "en") -> list[dict]:
    cutoff = datetime.now() - timedelta(weeks=weeks)
    results, _ = gp_reviews(
        GROWW_PLAY_STORE_ID,
        lang=lang or "en",
        country="in",
        sort=Sort.NEWEST,
        count=limit,
    )
    items = []
    for idx, r in enumerate(results):
        dt = _parse_date(r.get("at"))
        if dt and dt < cutoff:
            continue
        text = (r.get("content") or "").strip()
        if not text:
            continue
        items.append({
            "id": f"gp_{r.get('reviewId', idx)}",
            "source": "Google Play",
            "rating": int(r.get("score") or 0),
            "date": dt.strftime("%Y-%m-%d") if dt else datetime.now().strftime("%Y-%m-%d"),
            "author": (r.get("userName") or "Anonymous").strip(),
            "app_version": (r.get("reviewCreatedVersion") or "").strip(),
            "text": text,
        })
    return items


def _fetch_app_store(weeks: int = 12, pages: int = 2) -> list[dict]:
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(weeks=weeks)
    items = []
    with httpx.Client(timeout=15.0) as client:
        for page in range(1, pages + 1):
            url = (
                f"https://itunes.apple.com/in/rss/customerreviews/"
                f"page={page}/id={GROWW_APP_STORE_ID}/sortBy=mostRecent/json"
            )
            resp = client.get(url)
            if resp.status_code != 200:
                continue
            feed = resp.json().get("feed", {})
            entries = feed.get("entry", [])
            if isinstance(entries, dict):
                entries = [entries]
            for idx, entry in enumerate(entries):
                # First entry can be app metadata without im:rating
                if "im:rating" not in entry:
                    continue
                content = (entry.get("content", {}) or {}).get("label", "").strip()
                if not content:
                    continue
                updated_raw = (entry.get("updated", {}) or {}).get("label", "")
                dt = _parse_date(updated_raw)
                if dt and dt < cutoff:
                    continue
                author = ((entry.get("author", {}) or {}).get("name", {}) or {}).get("label", "Anonymous")
                rating = int((entry.get("im:rating", {}) or {}).get("label", 0) or 0)
                entry_id = (entry.get("id", {}) or {}).get("label", f"{page}_{idx}")
                app_ver = (entry.get("im:version", {}) or {}).get("label", "")
                items.append({
                    "id": f"ios_{entry_id}",
                    "source": "App Store",
                    "rating": rating,
                    "date": dt.strftime("%Y-%m-%d") if dt else datetime.now().strftime("%Y-%m-%d"),
                    "author": author.strip(),
                    "app_version": str(app_ver).strip(),
                    "text": content,
                })
    return items


def fetch_live_reviews(
    weeks: int = 8,
    start_date: str | None = None,
    end_date: str | None = None,
    ratings: list[int] | None = None,
    language: str = "en",
    app_version: str | None = None,
    include_play_store: bool = True,
    include_app_store: bool = True,
    mutual_fund_focus: bool = True,
    max_reviews: int = 60,
) -> dict:
    collected: list[dict] = []
    errors: list[str] = []

    effective_weeks = weeks
    if start_date:
        parsed_start = _parse_date(start_date)
        if parsed_start:
            days_back = max(1, (datetime.now() - parsed_start).days + 1)
            effective_weeks = max(effective_weeks, (days_back + 6) // 7)

    if include_play_store:
        try:
            collected.extend(_fetch_google_play(weeks=effective_weeks, lang=language or "en"))
        except Exception as exc:
            errors.append(f"Google Play fetch warning: {exc}")

    if include_app_store:
        try:
            collected.extend(_fetch_app_store(weeks=effective_weeks))
        except Exception as exc:
            errors.append(f"App Store fetch warning: {exc}")

    if start_date:
        collected = [r for r in collected if (r.get("date") or "") >= start_date]
    if end_date:
        collected = [r for r in collected if (r.get("date") or "") <= end_date]
    if ratings:
        allowed_ratings = set(ratings)
        collected = [r for r in collected if r.get("rating") in allowed_ratings]
    if app_version and app_version.strip():
        ver_needle = app_version.strip().lower()
        collected = [
            r for r in collected
            if ver_needle in (r.get("app_version") or "").lower()
        ]

    # Sort newest first
    collected.sort(key=lambda x: x.get("date", ""), reverse=True)

    filter_applied = False
    if mutual_fund_focus and collected:
        mf_matched = [r for r in collected if _matches_mf_keywords(r["text"])]
        if len(mf_matched) >= 5:
            collected = mf_matched
            filter_applied = True

    final_reviews = collected[:max_reviews]
    return _build_reviews_response(
        final_reviews,
        mode="live_fetch",
        extra={
            "weeks": weeks,
            "mutual_fund_filter_applied": filter_applied,
            "warnings": errors,
        },
    )


def parse_csv_reviews(csv_text: str) -> dict:
    reader = csv.DictReader(io.StringIO(csv_text.lstrip("\ufeff")))
    if not reader.fieldnames:
        raise ValueError("CSV file has no header row.")

    field_map = {f.lower().strip(): f for f in reader.fieldnames}

    def _pick(row: dict, candidates: list[str], default: str = "") -> str:
        for cand in candidates:
            if cand in field_map:
                val = row.get(field_map[cand])
                if val is not None and str(val).strip():
                    return str(val).strip()
        return default

    reviews: list[dict] = []
    for idx, row in enumerate(reader):
        text = _pick(row, ["text", "review", "content", "comment", "feedback", "body"])
        if not text:
            continue
        rating_raw = _pick(row, ["rating", "score", "stars"], "0")
        try:
            rating = int(float(rating_raw))
        except ValueError:
            rating = 0
        dt = _parse_date(_pick(row, ["date", "created_at", "timestamp", "at"]))
        reviews.append({
            "id": _pick(row, ["id", "review_id"], f"csv_{idx + 1}"),
            "source": _pick(row, ["source", "platform", "store"], "CSV Upload"),
            "rating": rating,
            "date": dt.strftime("%Y-%m-%d") if dt else "",
            "author": _pick(row, ["author", "user", "username", "name"], "User"),
            "text": text,
        })

    if not reviews:
        raise ValueError("No valid review rows found in CSV (expected a 'text' or 'review' column).")

    return _build_reviews_response(reviews, mode="csv_upload")


def load_sample_csv() -> dict:
    csv_text = SAMPLE_CSV_PATH.read_text(encoding="utf-8")
    resp = parse_csv_reviews(csv_text)
    resp["mode"] = "sample_csv"
    return resp


def _build_reviews_response(reviews: list[dict], mode: str, extra: dict | None = None) -> dict:
    sources: dict[str, int] = {}
    dates = [r["date"] for r in reviews if r.get("date")]
    for r in reviews:
        src = r.get("source") or "Unknown"
        sources[src] = sources.get(src, 0) + 1

    payload = {
        "mode": mode,
        "total_count": len(reviews),
        "sources": sources,
        "date_range": {
            "from": min(dates) if dates else "",
            "to": max(dates) if dates else "",
        },
        "reviews": reviews,
    }
    if extra:
        payload.update(extra)
    return payload

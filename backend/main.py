from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.config import BASE_DIR, SAMPLE_CSV_PATH, validate_recipient_email
from backend.fee_explainer import generate_fee_explainer
from backend.intelligence import analyze_reviews
from backend.mcp_client import execute_mcp_actions, preview_mcp_actions
from backend.pulse_generator import generate_weekly_pulse
from backend.reviews_fetcher import (
    fetch_live_reviews,
    load_sample_csv,
    parse_csv_reviews,
)

app = FastAPI(title="Groww Mutual Fund — Product & Support Workflow (Milestone 5)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class LiveFetchRequest(BaseModel):
    weeks: int = 8
    start_date: str | None = None
    end_date: str | None = None
    ratings: list[int] | None = None
    language: str = "en"
    app_version: str | None = None
    include_play_store: bool = True
    include_app_store: bool = True
    mutual_fund_focus: bool = True
    max_reviews: int = 40


class ReviewsPayload(BaseModel):
    reviews: list[dict]


class IntelligencePayload(BaseModel):
    intelligence: dict


class FeeIssuePayload(BaseModel):
    fee_issue: dict


class McpPreviewPayload(BaseModel):
    intelligence: dict
    pulse: dict
    explainer: dict
    recipient_email: str = ""


class McpExecutePayload(BaseModel):
    approved: bool
    intelligence: dict
    pulse: dict
    explainer: dict
    recipient_email: str = ""


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/reviews/fetch")
def api_fetch_live_reviews(req: LiveFetchRequest):
    try:
        return fetch_live_reviews(
            weeks=req.weeks,
            start_date=req.start_date,
            end_date=req.end_date,
            ratings=req.ratings,
            language=req.language,
            app_version=req.app_version,
            include_play_store=req.include_play_store,
            include_app_store=req.include_app_store,
            mutual_fund_focus=req.mutual_fund_focus,
            max_reviews=req.max_reviews,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/reviews/upload")
async def api_upload_csv(file: UploadFile = File(...)):
    try:
        raw = await file.read()
        if len(raw) > 5 * 1024 * 1024:
            raise ValueError("File size exceeds the 5 MB maximum limit.")
        text = raw.decode("utf-8", errors="replace")
        return parse_csv_reviews(text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/reviews/sample")
def api_sample_csv():
    try:
        return load_sample_csv()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/reviews/sample/download")
def api_download_sample_csv():
    if not SAMPLE_CSV_PATH.exists():
        raise HTTPException(status_code=404, detail="Sample CSV file not found.")
    return FileResponse(
        SAMPLE_CSV_PATH,
        media_type="text/csv; charset=utf-8",
        filename="groww_reviews_sample.csv",
    )


@app.post("/api/intelligence")
def api_intelligence(payload: ReviewsPayload):
    try:
        return analyze_reviews(payload.reviews)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/pulse")
def api_pulse(payload: IntelligencePayload):
    try:
        return generate_weekly_pulse(payload.intelligence)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/explainer")
def api_explainer(payload: FeeIssuePayload):
    try:
        return generate_fee_explainer(payload.fee_issue)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/mcp/preview")
async def api_mcp_preview(payload: McpPreviewPayload):
    try:
        validated_email = validate_recipient_email(payload.recipient_email)
        return await preview_mcp_actions(
            payload.intelligence,
            payload.pulse,
            payload.explainer,
            recipient_email=validated_email,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/mcp/execute")
async def api_mcp_execute(payload: McpExecutePayload):
    if not payload.approved:
        raise HTTPException(status_code=403, detail="User approval is required before executing MCP tools.")
    try:
        validated_email = validate_recipient_email(payload.recipient_email)
        return await execute_mcp_actions(
            approved=payload.approved,
            intelligence=payload.intelligence,
            pulse=payload.pulse,
            explainer=payload.explainer,
            recipient_email=validated_email,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# Serve built React frontend in production
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path:
            dist_root = FRONTEND_DIST.resolve()
            candidate = (FRONTEND_DIST / full_path).resolve()
            if candidate.is_relative_to(dist_root) and candidate.is_file():
                return FileResponse(candidate)
        index_file = FRONTEND_DIST / "index.html"
        if index_file.exists():
            return FileResponse(index_file)
        raise HTTPException(status_code=404, detail="Frontend not built")

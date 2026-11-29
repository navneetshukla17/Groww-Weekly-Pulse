# Groww Weekly Pulse — Product & Support AI Workflow

[![Live Demo](https://img.shields.io/badge/Live%20App-groww--weekly--pulse.onrender.com-176B45?style=for-the-badge&logo=render&logoColor=white)](https://groww-weekly-pulse.onrender.com)
[![Design System](https://img.shields.io/badge/UI-Material%20Design%203-0F9D58?style=for-the-badge)](https://m3.material.io/)
[![MCP](https://img.shields.io/badge/MCP-stdio%20Server-1B1C18?style=for-the-badge)](https://modelcontextprotocol.io/)
[![Tests](https://img.shields.io/badge/Tests-12%20Passed-176B45?style=for-the-badge)](tests/test_workflow.py)

An end-to-end **RAG & Context Engineering** workflow for **Groww (Mutual Funds)** that turns 8–12 weeks of raw app reviews into a **≤250-word Weekly Product Pulse**, a **facts-only Fee Explainer** grounded in official SEBI/AMFI/AMC/Groww sources, and **approval-gated MCP actions** that append to **Google Docs** and create a **Gmail Draft** (no auto-send).

> **Try it live:** **[https://groww-weekly-pulse.onrender.com](https://groww-weekly-pulse.onrender.com)** *(desktop & mobile M3 responsive)*

---

## Preview

| Step 1 — Clean M3 Entry | Step 5 — Approval-Gated Sync Complete |
| :---: | :---: |
| ![Intro Screen](docs/assets/intro-screen.png) | ![Workflow Complete](docs/assets/final-step.gif) |

---

## Architecture

```mermaid
flowchart LR
    A["1. Public Reviews<br/>Play Store · App Store · CSV"] --> B["2. Intelligence Layer<br/>Top 3 Themes · Quotes · Fee Signal"]
    B --> C["3. Output Generators<br/>≤250w Pulse + ≤6-Bullet Fee Explainer"]
    C --> D{"4. Human Approval Gate<br/>Editable To: Email + Confirm"}
    D -- "Approved (HTTP 200)" --> E["MCP Client → stdio Server<br/>backend/mcp_server.py"]
    D -- "Unapproved" --> F["Blocked (HTTP 403)"]
    E --> G["append_to_notes_doc<br/>Google Docs + notes_doc.md"]
    E --> H["create_email_draft<br/>Gmail Drafts + .eml/.md (No Send)"]
```

---

## How to Use (4-Step Flow)

| Step | What Happens | Output |
| :--- | :--- | :--- |
| **1. Add Reviews** | Fetch live Groww reviews (Play Store & App Store) or upload a CSV / load the 8–12 week sample. | Normalized review dataset |
| **2. Review Insights** | Clusters feedback into ≤5 themes, ranks Top 3, extracts 3 verbatim quotes, and flags 1 fee confusion. | Structured JSON insights |
| **3. Pulse & Fee Note** | Drafts a **≤250-word Weekly Product Pulse** and a **≤6-bullet Fee Explainer** with 2 official links + `Last checked`. | Internal update + reusable support snippet |
| **4. Approve & Sync** | Review payloads, set recipient email (defaults to `research1728@gmail.com`), and confirm before MCP executes. | Appended Google Doc + Gmail Draft (with local fallback) |

---

## Assignment Highlights

- **Identified Fee Issue:** **Exit Load & Statutory Charge Confusion on Mutual Fund Redemptions** — users seeing *"0% commission"* expect ₹0 deductions on redemption, but encounter AMC exit loads (e.g., 1% within 12 months, FIFO per SIP installment, 7-day graded exit load on Liquid Funds) plus statutory stamp duty (0.005%) and STT (0.001%).
- **Where MCP Approval Happens:**
  - **UI:** [Step5McpApproval.jsx](frontend/src/components/Step5McpApproval.jsx) previews both MCP tool calls (`append_to_notes_doc` & `create_email_draft`), lets you customize the `To:` email, and requires explicit checkbox + button confirmation.
  - **Backend:** [backend/main.py](backend/main.py) (`POST /api/mcp/execute`) and [backend/mcp_client.py](backend/mcp_client.py) enforce `approved == True` and return `HTTP 403` / `PermissionError` otherwise.

---

<details>
<summary><b>🚀 Quick Start — Run Locally</b></summary>

```bash
# 1. Python environment
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Add GEMINI_API_KEY in .env (deterministic fallback works even without it)

# 2. Build frontend (optional if frontend/dist already exists)
cd frontend && npm install && npm run build && cd ..

# 3. Start single-server app
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Open **http://localhost:8000** and run tests anytime with:
```bash
.venv/bin/python -m pytest -v
```

</details>

<details>
<summary><b>🔐 Optional — Live Google Docs & Gmail Draft OAuth Setup</b></summary>

Both MCP tools always save locally first (`outputs/notes_doc.md` and `outputs/email_drafts/`). To enable live Google Docs appending and Gmail Draft creation:

1. In [Google Cloud Console](https://console.cloud.google.com/), enable **Google Docs API** and **Gmail API**.
2. Configure **OAuth consent screen** (External) and add your Gmail under **Test users**.
3. Create an **OAuth Client ID** (**Desktop app**) and add to `.env`:
   ```env
   GOOGLE_DOC_ID=https://docs.google.com/document/d/YOUR_DOC_ID/edit
   GOOGLE_CLIENT_ID=your_client_id
   GOOGLE_CLIENT_SECRET=your_client_secret
   GMAIL_DRAFT_TO=research1728@gmail.com
   ```
4. Run the one-time OAuth helper to save `GOOGLE_REFRESH_TOKEN` into `.env`:
   ```bash
   .venv/bin/python scripts/google_oauth_setup.py
   ```

</details>

<details>
<summary><b>☁️ Deploy on Render (Free) + Keep-Alive</b></summary>

- Includes a multi-stage [Dockerfile](Dockerfile) and [render.yaml](render.yaml) (`healthCheckPath: /api/health`).
- Add `GEMINI_API_KEY`, `GOOGLE_DOC_ID`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REFRESH_TOKEN` as Environment Variables on Render.
- Point a free 10-minute `GET` ping on [cron-job.org](https://cron-job.org) to `/api/health` to prevent free-tier spin-down.

</details>

<details>
<summary><b>📦 Deliverables & Project Structure</b></summary>

- [data/groww_reviews_sample.csv](data/groww_reviews_sample.csv) — Sample 8–12 week public reviews CSV
- [sources.md](sources.md) — Official SEBI / AMFI / Axis MF / Groww source URLs
- [outputs/notes_doc.md](outputs/notes_doc.md) — Local appended Notes/Doc log
- [outputs/email_drafts/](outputs/email_drafts/) — Local `.eml` & `.md` email drafts (auto-send disabled)
- [backend/mcp_server.py](backend/mcp_server.py) — Python `mcp` stdio server (`append_to_notes_doc`, `create_email_draft`)
- [tests/test_workflow.py](tests/test_workflow.py) — 12 automated pytest checks

</details>

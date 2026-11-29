# Milestone 5 — Groww Mutual Fund Feedback & Support Workflow

An end-to-end AI workflow for **Groww (Axis Mutual Fund)** that transforms recent public user reviews (last 8–12 weeks) into a **≤250-word Weekly Product Pulse**, a **facts-only Fee Explainer** grounded in official SEBI/AMFI/AMC/Groww sources, and **approval-gated MCP actions** to log the output to Notes/Doc and create an Email Draft.

---

## Workflow Overview (5-Step UI)

1. **Step 1 — Load Public Reviews**
   - **Mode 1 (Live Fetch):** Fetches recent Groww reviews (last 8–12 weeks) from Google Play Store (`com.nextbillion.groww`) and Apple App Store (`1404871703`).
   - **Mode 2 (Manual CSV Upload):** Upload any reviews `.csv` or load the included `data/groww_reviews_sample.csv`.
2. **Step 2 — Review Intelligence Layer**
   - Clusters reviews into **≤5 themes**, ranks the **Top 3 themes**, extracts **3 verbatim user quotes**, and identifies **1 recurring fee/charge confusion**.
3. **Step 3 — Weekly Product Pulse**
   - Generates a **≤250-word** internal product note (Top Themes, Supporting Quotes, Key Observation, and 3 Action Ideas).
4. **Step 4 — Fee Explainer**
   - Generates **≤6 neutral, facts-only bullet points**, **2 official source links**, and a `Last checked` date.
5. **Step 5 — MCP Approval & Execution**
   - Connects to `backend/mcp_server.py` over `stdio` using the official Python `mcp` SDK.
   - Displays discovered tools, queued JSON payloads, and requires explicit **Approve & Execute** confirmation before running:
     - `append_to_notes_doc` → Appends to `outputs/notes_doc.md` (and syncs to **Google Docs** when `GOOGLE_DOC_ID` & Google OAuth are configured).
     - `create_email_draft` → Saves `.eml` & `.md` draft in `outputs/email_drafts/` (and creates a **Gmail Draft** when Google OAuth is configured; **never auto-sends**).

---

## Identified Fee Issue from Reviews

- **Issue:** **Exit Load & Statutory Charge Confusion on Mutual Fund Redemptions**
- **Root Cause:** Users see "0% commission" on Groww and expect ₹0 total deductions on redemption, but encounter AMC exit loads (e.g., 1% within 12 months, FIFO per SIP installment, 7-day graded exit load on Liquid Funds) as well as statutory stamp duty (0.005% on purchase) and STT (0.001% on equity redemption).

---

## Where MCP Approval Happens

- **UI:** Step 5 (`frontend/src/components/Step5McpApproval.jsx`) displays the exact MCP tool names and JSON payloads queued for execution, with **Approve & Execute MCP Actions** and **Reject** buttons.
- **Backend:** `backend/main.py` (`POST /api/mcp/execute`) and `backend/mcp_client.py` (`execute_mcp_actions`) strictly enforce `approved == True` and return HTTP `403` / `PermissionError` if unapproved.

---

## How to Run Locally

### 1. Backend Setup
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Add your GEMINI_API_KEY in .env (optional: app also includes a deterministic fallback if unset)
```

### 2. Optional: Google Docs + Gmail Draft OAuth Setup
Both MCP tools always save locally first (`outputs/notes_doc.md` and `outputs/email_drafts/`), and will sync live to Google Docs and Gmail Drafts when configured:

1. In Google Cloud Console, enable the **Google Docs API** and **Gmail API**, and create an **OAuth 2.0 Client ID** (Desktop or Web app with `http://localhost:8080` as an authorized redirect URI).
2. Add the following to `.env`:
   ```env
   GOOGLE_CLIENT_ID=your_client_id
   GOOGLE_CLIENT_SECRET=your_client_secret
   GOOGLE_DOC_ID=https://docs.google.com/document/d/YOUR_DOC_ID/edit
   GMAIL_DRAFT_TO=research1728@gmail.com
   ```
   *(You can paste either the full Google Docs URL or just the document ID into `GOOGLE_DOC_ID`.)*
3. Run the one-time OAuth helper to generate and save `GOOGLE_REFRESH_TOKEN` in `.env`:
   ```bash
   .venv/bin/python scripts/google_oauth_setup.py
   ```

### 3. Frontend Build (already built into `frontend/dist/`)
```bash
cd frontend
npm install
npm run build
cd ..
```

### 4. Start the App (Single Server)
```bash
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```
Open **http://localhost:8000** in your browser.

### 5. Run Tests
```bash
.venv/bin/python -m pytest -v
```

---

## Deliverables Included

- `data/groww_reviews_sample.csv` — Sample 8–12 week reviews CSV
- `sources.md` — 6 official SEBI / AMFI / Axis MF / Groww URLs
- `outputs/notes_doc.md` — Appended Notes/Doc output (generated upon Step 5 approval)
- `outputs/email_drafts/` — Email draft `.eml` & `.md` (generated upon Step 5 approval)

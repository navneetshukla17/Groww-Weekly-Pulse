import React, { useRef, useState } from "react";
import MarkdownPreview from "./MarkdownPreview.jsx";
import OfficialSourcesList from "./OfficialSourcesList.jsx";
import WorkflowProgressModal from "./WorkflowProgressModal.jsx";
import useStickyTabs from "../hooks/useStickyTabs.js";
import { copyToClipboard } from "../utils/clipboard.js";

const DEFAULT_RECIPIENT_EMAIL = "research1728@gmail.com";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Step5McpApproval({
  intelligence,
  pulse,
  explainer,
  mcpPreview,
  mcpResult,
  setMcpResult,
  loading,
  setLoading,
  setError,
  onBack,
  onRestart,
}) {
  const { sentinelRef, isStuck } = useStickyTabs();
  const abortRef = useRef(null);
  const [activeTab, setActiveTab] = useState("notes");
  const [showFullPulse, setShowFullPulse] = useState(false);
  const [showAllBullets, setShowAllBullets] = useState(false);
  const [modalStage, setModalStage] = useState("none"); // "none" | "approve" | "running"
  const [runPhase, setRunPhase] = useState(0); // 1 = notes running, 2 = email running, 3 = done
  const [confirmed, setConfirmed] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [previewArtifact, setPreviewArtifact] = useState(null); // "notes" | "email" | null

  const queuedCalls = mcpPreview?.queued_calls || [];
  const notesCall = queuedCalls.find((c) => c.tool === "append_to_notes_doc")?.arguments || {};
  const emailCall = queuedCalls.find((c) => c.tool === "create_email_draft")?.arguments || {};

  const initialRecipient =
    emailCall.to_email || mcpPreview?.default_recipient_email || DEFAULT_RECIPIENT_EMAIL;
  const [recipientEmail, setRecipientEmail] = useState(initialRecipient);

  const trimmedRecipient = recipientEmail.trim();
  const isRecipientValid = trimmedRecipient === "" || EMAIL_REGEX.test(trimmedRecipient);
  const resolvedRecipient = trimmedRecipient || DEFAULT_RECIPIENT_EMAIL;

  const dateVal = notesCall.date || new Date().toISOString().slice(0, 10);
  const topThemes = notesCall.top_themes || (intelligence?.top_3_themes || []).map((t) => t.name);
  const weeklyPulseText = notesCall.weekly_pulse || pulse?.pulse_markdown || "";
  const pulseWordCount =
    pulse?.word_count || (weeklyPulseText ? weeklyPulseText.trim().split(/\s+/).length : 0);
  const feeIssue =
    notesCall.identified_fee_issue || intelligence?.identified_fee_issue?.title || "—";
  const bullets = notesCall.explanation_bullets || explainer?.bullets || [];
  const sourceLinks =
    notesCall.source_links || (explainer?.source_links || []).map((s) => s.url);

  const emailSubject =
    emailCall.subject || `Weekly Product Pulse + Customer Clarification — ${dateVal}`;
  const emailBullets = emailCall.explanation_bullets || bullets;
  const emailSources = emailCall.source_links || sourceLinks;
  const emailLastChecked = emailCall.last_checked || explainer?.last_checked || dateVal;

  const emailBodyWithoutSources = [
    weeklyPulseText,
    "---",
    "### Customer Clarification / Reusable Support Snippet",
    `**Fee Issue:** ${feeIssue}  \n**Last checked:** ${emailLastChecked}`,
    emailBullets.map((b, i) => `${i + 1}. ${b}`).join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");

  const emailMarkdown = [
    emailBodyWithoutSources,
    `**Official Sources:**\n${emailSources.map((u) => `- [${u}](${u})`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const visibleBullets = showAllBullets ? bullets : bullets.slice(0, 3);
  const pulseExcerpt =
    weeklyPulseText
      .replace(/^#+\s*/gm, "")
      .replace(/\*\*/g, "")
      .split("\n")
      .filter((l) => l.trim() && !/^(1\.|top themes|weekly)/i.test(l.trim()))
      .slice(0, 2)
      .join(" ")
      .slice(0, 220) + "...";

  async function handleCopyEmail() {
    const ok = await copyToClipboard(emailMarkdown);
    if (ok) {
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    }
  }

  async function handleApproveAndRun() {
    if (!isRecipientValid) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setModalStage("running");
    setRunPhase(1);
    setLoading(true);
    setError("");
    setRejected(false);
    try {
      const executePromise = fetch("/api/mcp/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          approved: true,
          recipient_email: resolvedRecipient,
          intelligence,
          pulse,
          explainer,
        }),
      }).then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "MCP execution failed");
        return data;
      });

      await new Promise((r) => setTimeout(r, 650));
      if (controller.signal.aborted) return;
      setRunPhase(2);

      const [data] = await Promise.all([
        executePromise,
        new Promise((r) => setTimeout(r, 650)),
      ]);
      if (controller.signal.aborted) return;
      setRunPhase(3);
      await new Promise((r) => setTimeout(r, 350));
      if (controller.signal.aborted) return;

      setMcpResult(data);
      setModalStage("none");
      setRunPhase(0);
    } catch (e) {
      if (e.name !== "AbortError") {
        setError(e.message);
      }
      setModalStage("none");
      setRunPhase(0);
    } finally {
      abortRef.current = null;
      setLoading(false);
    }
  }

  function handleCancelRun() {
    abortRef.current?.abort();
    setModalStage("none");
    setRunPhase(0);
    setLoading(false);
  }

  function handleReject() {
    setRejected(true);
    setConfirmed(false);
    setModalStage("none");
  }

  // Revamped Workflow Complete Screen (7 · Scalloped hero + refined outputs)
  if (mcpResult?.status === "executed") {
    const notesResult = mcpResult.notes_result || {};
    const emailResult = mcpResult.email_result || {};
    const notesLiveSynced = notesResult.live_synced === true;
    const emailLiveSynced = emailResult.live_synced === true;
    const completedRecipient = emailResult.to || resolvedRecipient;

    return (
      <div className="m3-complete-wrap">
        <div className="m3-complete-shell">
          <div className="m3-complete-hero">
            <div className="m3-scallop-wrap">
              <div className="m3-scallop-ck">
                <div className="m3-scallop-bth">
                  <svg width="100" height="100" viewBox="0 0 100 100" aria-hidden="true">
                    <path
                      d="M97.2 50.0 L96.9 51.6 L96.0 53.2 L94.7 54.7 L93.2 56.1 L91.8 57.4 L90.5 58.6 L89.7 59.9 L89.3 61.3 L89.4 62.8 L89.8 64.5 L90.5 66.4 L91.1 68.3 L91.5 70.2 L91.4 72.0 L90.9 73.6 L89.8 74.9 L88.3 75.8 L86.4 76.4 L84.4 76.9 L82.5 77.3 L80.8 77.7 L79.4 78.4 L78.4 79.4 L77.7 80.8 L77.3 82.5 L76.9 84.4 L76.4 86.4 L75.8 88.3 L74.9 89.8 L73.6 90.9 L72.0 91.4 L70.2 91.5 L68.3 91.1 L66.4 90.5 L64.5 89.8 L62.8 89.4 L61.3 89.3 L59.9 89.7 L58.6 90.5 L57.4 91.8 L56.1 93.2 L54.7 94.7 L53.2 96.0 L51.6 96.9 L50.0 97.2 L48.4 96.9 L46.8 96.0 L45.3 94.7 L43.9 93.2 L42.6 91.8 L41.4 90.5 L40.1 89.7 L38.7 89.3 L37.2 89.4 L35.5 89.8 L33.6 90.5 L31.7 91.1 L29.8 91.5 L28.0 91.4 L26.4 90.9 L25.1 89.8 L24.2 88.3 L23.6 86.4 L23.1 84.4 L22.7 82.5 L22.3 80.8 L21.6 79.4 L20.6 78.4 L19.2 77.7 L17.5 77.3 L15.6 76.9 L13.6 76.4 L11.7 75.8 L10.2 74.9 L9.1 73.6 L8.6 72.0 L8.5 70.2 L8.9 68.3 L9.5 66.4 L10.2 64.5 L10.6 62.8 L10.7 61.3 L10.3 59.9 L9.5 58.6 L8.2 57.4 L6.8 56.1 L5.3 54.7 L4.0 53.2 L3.1 51.6 L2.8 50.0 L3.1 48.4 L4.0 46.8 L5.3 45.3 L6.8 43.9 L8.2 42.6 L9.5 41.4 L10.3 40.1 L10.7 38.7 L10.6 37.2 L10.2 35.5 L9.5 33.6 L8.9 31.7 L8.5 29.8 L8.6 28.0 L9.1 26.4 L10.2 25.1 L11.7 24.2 L13.6 23.6 L15.6 23.1 L17.5 22.7 L19.2 22.3 L20.6 21.6 L21.6 20.6 L22.3 19.2 L22.7 17.5 L23.1 15.6 L23.6 13.6 L24.2 11.7 L25.1 10.2 L26.4 9.1 L28.0 8.6 L29.8 8.5 L31.7 8.9 L33.6 9.5 L35.5 10.2 L37.2 10.6 L38.7 10.7 L40.1 10.3 L41.4 9.5 L42.6 8.2 L43.9 6.8 L45.3 5.3 L46.8 4.0 L48.4 3.1 L50.0 2.8 L51.6 3.1 L53.2 4.0 L54.7 5.3 L56.1 6.8 L57.4 8.2 L58.6 9.5 L59.9 10.3 L61.3 10.7 L62.8 10.6 L64.5 10.2 L66.4 9.5 L68.3 8.9 L70.2 8.5 L72.0 8.6 L73.6 9.1 L74.9 10.2 L75.8 11.7 L76.4 13.6 L76.9 15.6 L77.3 17.5 L77.7 19.2 L78.4 20.6 L79.4 21.6 L80.8 22.3 L82.5 22.7 L84.4 23.1 L86.4 23.6 L88.3 24.2 L89.8 25.1 L90.9 26.4 L91.4 28.0 L91.5 29.8 L91.1 31.7 L90.5 33.6 L89.8 35.5 L89.4 37.2 L89.3 38.7 L89.7 40.1 L90.5 41.4 L91.8 42.6 L93.2 43.9 L94.7 45.3 L96.0 46.8 L96.9 48.4Z"
                      fill="currentColor"
                    />
                    <g transform="translate(26 26)">
                      <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
                        <path
                          className="m3-scallop-dl"
                          pathLength="1"
                          d="M12 25l8 8 16-18"
                          stroke="currentColor"
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </g>
                  </svg>
                </div>
              </div>
            </div>

            <div className="m3-complete-fu m3-complete-head">
              <h1 className="m3-complete-title">Workflow complete</h1>
              <p className="m3-complete-subtitle">
                Your notes entry was appended and your email draft is ready for review. Nothing has
                been sent.
              </p>
            </div>
          </div>

          <div className="m3-complete-fu m3-complete-outputs">
            <div className="m3-complete-row">
              <span className="m3-complete-icon" aria-hidden="true">
                <span className="material-symbols-outlined">description</span>
              </span>
              <div className="m3-complete-row-text">
                <div className="m3-complete-row-head">
                  <div className="m3-complete-row-title">Notes entry appended</div>
                  <span className={`m3-chip m3-complete-chip ${notesLiveSynced ? "success" : "warning"}`}>
                    <span className="m3-chip-full">
                      {notesLiveSynced ? "Synced to Google Docs" : "Saved locally"}
                    </span>
                    <span className="m3-chip-compact">
                      {notesLiveSynced ? "✓ Docs" : "Local"}
                    </span>
                  </span>
                </div>
                <div className="m3-complete-row-sub">
                  {notesLiveSynced
                    ? `Synced to Google Docs · ${dateVal}`
                    : `Saved to ${notesResult.file_path || "outputs/notes_doc.md"} · ${dateVal}`}
                </div>
              </div>
              <div className="m3-complete-row-actions">
                {notesLiveSynced && notesResult.doc_url && (
                  <a
                    href={notesResult.doc_url}
                    target="_blank"
                    rel="noreferrer"
                    className="m3-complete-action-btn"
                  >
                    <span>Open Google Doc</span>
                    <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">
                      open_in_new
                    </span>
                  </a>
                )}
                <button
                  type="button"
                  className={`m3-complete-action-btn ${notesLiveSynced && notesResult.doc_url ? "tonal" : ""}`}
                  onClick={() => setPreviewArtifact("notes")}
                >
                  <span>Open notes</span>
                  <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">
                    visibility
                  </span>
                </button>
              </div>
            </div>

            {notesResult.live_synced === false && (
              <div className="m3-sync-banner" role="status">
                <span className="material-symbols-outlined" aria-hidden="true">
                  info
                </span>
                <span>
                  {notesResult.user_message ||
                    "Google Docs live sync was unavailable, so your notes were saved locally to outputs/notes_doc.md so you can still copy and use them."}
                </span>
              </div>
            )}

            <div className="m3-complete-row m3-complete-row-divider">
              <span className="m3-complete-icon" aria-hidden="true">
                <span className="material-symbols-outlined">mail</span>
              </span>
              <div className="m3-complete-row-text">
                <div className="m3-complete-row-head">
                  <div className="m3-complete-row-title">Email draft created</div>
                  <span className={`m3-chip m3-complete-chip ${emailLiveSynced ? "success" : "warning"}`}>
                    <span className="m3-chip-full">
                      {emailLiveSynced ? "Synced to Gmail Drafts" : "Saved locally"}
                    </span>
                    <span className="m3-chip-compact">
                      {emailLiveSynced ? "✓ Gmail" : "Local"}
                    </span>
                  </span>
                </div>
                <div className="m3-complete-row-sub">
                  To: {completedRecipient} · Saved to Drafts · not sent
                </div>
              </div>
              <div className="m3-complete-row-actions">
                {emailLiveSynced && emailResult.draft_url && (
                  <a
                    href={emailResult.draft_url}
                    target="_blank"
                    rel="noreferrer"
                    className="m3-complete-action-btn"
                  >
                    <span>Open in Gmail</span>
                    <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">
                      open_in_new
                    </span>
                  </a>
                )}
                <button
                  type="button"
                  className={`m3-complete-action-btn ${emailLiveSynced && emailResult.draft_url ? "tonal" : ""}`}
                  onClick={() => setPreviewArtifact("email")}
                >
                  <span>Open draft</span>
                  <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">
                    visibility
                  </span>
                </button>
              </div>
            </div>

            {emailResult.live_synced === false && (
              <div className="m3-sync-banner" role="status">
                <span className="material-symbols-outlined" aria-hidden="true">
                  info
                </span>
                <span>
                  {emailResult.user_message ||
                    "Gmail draft live sync was unavailable, so your draft was saved locally to outputs/email_drafts/ so you can still copy and use it."}
                </span>
              </div>
            )}
          </div>

          <div className="m3-complete-fu m3-complete-actions">
            <button
              type="button"
              className="m3-btn m3-btn-filled m3-complete-primary-btn"
              onClick={onRestart}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                add_circle
              </span>
              <span>Start new weekly pulse</span>
            </button>
            <button
              type="button"
              className="m3-complete-done-btn"
              onClick={onRestart}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                check
              </span>
              <span>Done</span>
            </button>
          </div>
        </div>

        {previewArtifact && (
          <div className="m3-modal-backdrop" onClick={() => setPreviewArtifact(null)}>
            <div
              className="m3-modal m3-modal-preview"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="m3-card-head" style={{ marginBottom: 12 }}>
                <div>
                  <div className="m3-overline">
                    {previewArtifact === "notes" ? "Saved Notes / Doc" : "Saved Email Draft"}
                  </div>
                  <h2 className="m3-card-title">
                    {previewArtifact === "notes" ? `Notes Entry (${dateVal})` : emailSubject}
                  </h2>
                </div>
                <button
                  type="button"
                  className="m3-text-btn"
                  onClick={() => setPreviewArtifact(null)}
                >
                  Close
                </button>
              </div>

              {previewArtifact === "email" && (
                <div className="m3-item-body" style={{ fontSize: 13, marginBottom: 6 }}>
                  <strong>To:</strong> {completedRecipient}
                </div>
              )}

              <div className="m3-item-body" style={{ fontSize: 12, marginBottom: 12 }}>
                File:{" "}
                <code>
                  {previewArtifact === "notes"
                    ? notesResult.file_path || "outputs/notes_doc.md"
                    : emailResult.file_path || "outputs/email_drafts/"}
                </code>
                {previewArtifact === "notes" && notesLiveSynced && notesResult.doc_url && (
                  <>
                    {" · "}
                    <a href={notesResult.doc_url} target="_blank" rel="noreferrer">
                      Open Google Doc
                    </a>
                  </>
                )}
                {previewArtifact === "email" && emailLiveSynced && emailResult.draft_url && (
                  <>
                    {" · "}
                    <a href={emailResult.draft_url} target="_blank" rel="noreferrer">
                      Open in Gmail
                    </a>
                  </>
                )}
              </div>

              <div className="m3-markdown-box">
                <MarkdownPreview
                  markdown={previewArtifact === "notes" ? weeklyPulseText : emailMarkdown}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="m3-ws-head">
        <h1 className="m3-ws-title">Review &amp; Execute</h1>
        <p className="m3-ws-subtitle">
          Preview your weekly Doc note and email draft below before saving.
        </p>
      </div>

      {/* Centered Pill Tabs (Sticky Navbar on Scroll) */}
      <div ref={sentinelRef} style={{ height: 1 }} aria-hidden="true" />
      <div className={`m3-tabs-sticky ${isStuck ? "is-stuck" : ""}`}>
        <div className="m3-pill-tabs" role="tablist" aria-label="Approval payload preview">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "notes"}
            className={`m3-pill-tab ${activeTab === "notes" ? "active" : ""}`}
            onClick={() => setActiveTab("notes")}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
              description
            </span>
            <span>Notes entry</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "email"}
            className={`m3-pill-tab ${activeTab === "email" ? "active" : ""}`}
            onClick={() => setActiveTab("email")}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
              mail
            </span>
            <span>Email draft</span>
          </button>
        </div>
      </div>

      <section className="m3-card">
        {activeTab === "notes" && (
          <div>
            <div className="m3-kv-grid-row">
              <span className="m3-kv-label">Date</span>
              <span>{dateVal}</span>
            </div>

            <div className="m3-kv-grid-row">
              <span className="m3-kv-label">Top themes</span>
              <div className="m3-chip-row">
                {topThemes.map((t) => (
                  <span key={t} className="m3-chip primary">
                    {t}
                  </span>
                ))}
              </div>
            </div>

            <div className="m3-kv-grid-row">
              <span className="m3-kv-label">Identified fee issue</span>
              <span style={{ fontWeight: 600 }}>{feeIssue}</span>
            </div>

            <div className="m3-kv-grid-row">
              <span className="m3-kv-label">Weekly pulse</span>
              <div>
                <div style={{ marginBottom: 10 }}>
                  <span className="m3-chip success">{pulseWordCount} words</span>
                </div>
                <div className="m3-markdown-box">
                  {showFullPulse ? (
                    <MarkdownPreview markdown={weeklyPulseText} />
                  ) : (
                    <div style={{ fontSize: 14, lineHeight: "21px" }}>{pulseExcerpt}</div>
                  )}
                </div>
                <button
                  type="button"
                  className="m3-expand-btn"
                  onClick={() => setShowFullPulse((v) => !v)}
                >
                  <span>{showFullPulse ? "Hide full pulse" : "View full pulse"}</span>
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                    {showFullPulse ? "expand_less" : "expand_more"}
                  </span>
                </button>
              </div>
            </div>

            <div className="m3-kv-grid-row">
              <span className="m3-kv-label">Explanation bullets ({bullets.length})</span>
              <div>
                <div className="m3-mint-list" style={{ background: "transparent", border: "none", padding: 0 }}>
                  {visibleBullets.map((b, idx) => (
                    <div key={idx} className="m3-mint-item" style={{ padding: "8px 0", borderBottom: "none" }}>
                      <span className="m3-mint-num">{idx + 1}</span>
                      <span>{b}</span>
                    </div>
                  ))}
                </div>
                {bullets.length > 3 && (
                  <button
                    type="button"
                    className="m3-expand-btn"
                    onClick={() => setShowAllBullets((v) => !v)}
                  >
                    <span>
                      {showAllBullets ? "Show fewer" : `Show ${bullets.length - 3} more`}
                    </span>
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                      {showAllBullets ? "expand_less" : "expand_more"}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="m3-kv-grid-row">
              <span className="m3-kv-label">Source links ({sourceLinks.length})</span>
              <OfficialSourcesList
                sources={sourceLinks}
                metadataList={explainer?.source_links || []}
              />
            </div>
          </div>
        )}

        {activeTab === "email" && (
          <div>
            <div className="m3-kv-grid-row">
              <label htmlFor="mcp-recipient-email" className="m3-kv-label" style={{ paddingTop: 10 }}>
                Recipient Email (To:)
              </label>
              <div>
                <input
                  id="mcp-recipient-email"
                  type="email"
                  className={`m3-outlined-input ${!isRecipientValid ? "is-invalid" : ""}`}
                  placeholder={DEFAULT_RECIPIENT_EMAIL}
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  disabled={loading}
                  aria-invalid={!isRecipientValid}
                  aria-describedby="mcp-recipient-helper"
                />
                {!isRecipientValid ? (
                  <div className="m3-field-error" role="alert">
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                      error
                    </span>
                    <span>
                      Please enter a valid email address (e.g. name@example.com) or leave blank for
                      the default.
                    </span>
                  </div>
                ) : (
                  <div id="mcp-recipient-helper" className="m3-field-helper">
                    Leave blank to use the default ({DEFAULT_RECIPIENT_EMAIL}). Creates a draft only
                    — never auto-sends.
                  </div>
                )}
              </div>
            </div>

            <div className="m3-kv-grid-row">
              <span className="m3-kv-label">Subject</span>
              <span style={{ fontWeight: 600 }}>{emailSubject}</span>
            </div>

            <div className="m3-kv-grid-row">
              <span className="m3-kv-label">Auto-send</span>
              <div>
                <span className="m3-chip">Disabled (draft only)</span>
              </div>
            </div>

            <div style={{ paddingTop: 16 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <span className="m3-kv-label">Email preview</span>
                  <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)", marginTop: 2 }}>
                    To: <strong>{isRecipientValid ? resolvedRecipient : recipientEmail.trim()}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  className={`m3-btn m3-btn-tonal m3-btn-sm m3-copy-btn ${copiedEmail ? "copied" : ""}`}
                  onClick={handleCopyEmail}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                    {copiedEmail ? "check" : "content_copy"}
                  </span>
                  <span>{copiedEmail ? "Copied!" : "Copy markdown"}</span>
                </button>
              </div>
              <div className="m3-markdown-box" style={{ width: "100%" }}>
                <MarkdownPreview markdown={emailBodyWithoutSources} />
                {emailSources.length > 0 && (
                  <div style={{ marginTop: 16 }}>
                    <div className="m3-overline" style={{ marginBottom: 8 }}>
                      Official Sources ({emailSources.length})
                    </div>
                    <OfficialSourcesList
                      sources={emailSources}
                      metadataList={explainer?.source_links || []}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {rejected && (
        <div
          className="m3-observation-box"
          style={{ marginTop: 14, textAlign: "center" }}
          role="status"
        >
          Approval rejected — no MCP actions were run.
        </div>
      )}

      <div className="m3-actions-footer m3-step-actions">
        <button
          type="button"
          className="m3-btn m3-btn-outlined"
          onClick={onBack}
          disabled={loading}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            arrow_back
          </span>
          <span>Back</span>
        </button>

        <button
          type="button"
          className="m3-btn m3-btn-filled"
          disabled={loading}
          onClick={() => {
            setRejected(false);
            setModalStage("approve");
          }}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            play_arrow
          </span>
          <span>Execute workflow</span>
        </button>
      </div>

      {/* Images 5 & 6: Approve Two Actions Modal */}
      {modalStage === "approve" && (
        <div className="m3-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="approve-modal-title">
          <div className="m3-modal">
            <div className="m3-modal-header">
              <span
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 999,
                  backgroundColor: "var(--md-sys-color-primary-container)",
                  color: "var(--md-sys-color-on-primary-container)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 4,
                }}
                aria-hidden="true"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 24 }}>
                  cloud_upload
                </span>
              </span>
              <h2 id="approve-modal-title" className="m3-modal-title">
                Save to Google Docs &amp; Gmail?
              </h2>
              <p className="m3-modal-sub">
                Your Doc note will be saved and a Gmail draft created. No email is sent automatically.
              </p>
            </div>

            <div className="m3-modal-action-card">
              <span className="m3-mint-num">1</span>
              <div>
                <div className="m3-item-title" style={{ fontSize: 14, marginBottom: 2 }}>
                  Save to Google Docs
                </div>
                <div className="m3-item-body" style={{ fontSize: 13 }}>
                  Adds this week's summary, fee note, and source links.
                </div>
              </div>
            </div>

            <div className="m3-modal-action-card">
              <span className="m3-mint-num">2</span>
              <div>
                <div className="m3-item-title" style={{ fontSize: 14, marginBottom: 2 }}>
                  Create Gmail draft
                </div>
                <div className="m3-item-body" style={{ fontSize: 13 }}>
                  To: <strong>{isRecipientValid ? resolvedRecipient : recipientEmail.trim()}</strong> ·
                  Saves a ready-to-send draft in Gmail (never auto-sends).
                </div>
                {!isRecipientValid && (
                  <div className="m3-field-error" role="alert" style={{ marginTop: 6 }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                      error
                    </span>
                    <span>
                      Invalid recipient email. Close this dialog and fix or clear the To: field in
                      the Email draft tab.
                    </span>
                  </div>
                )}
              </div>
            </div>

            <label className="m3-checkbox-label" style={{ fontSize: 13, marginTop: 14 }}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>I've reviewed the Doc note and email draft.</span>
            </label>

            <div className="m3-modal-footer">
              <button
                type="button"
                className="m3-text-btn"
                style={{ color: "var(--md-sys-color-primary)", fontWeight: 600 }}
                onClick={handleReject}
              >
                Not yet
              </button>
              <button
                type="button"
                className="m3-btn m3-btn-filled m3-btn-sm"
                style={{ borderRadius: 999, padding: "10px 20px", minHeight: 42 }}
                disabled={!confirmed || !isRecipientValid}
                onClick={handleApproveAndRun}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                  check
                </span>
                <span>Confirm &amp; save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Running Workflow Modal with Continuous Loop M3 Progress & Cancel */}
      <WorkflowProgressModal
        open={modalStage === "running"}
        title="Saving your updates"
        subtitle="Keep this window open for a moment. No email will be sent."
        onCancel={handleCancelRun}
        steps={[
          {
            title: "Save to Google Docs",
            detail: runPhase >= 2 ? "Saved to Google Docs" : "Adding your weekly note...",
            status: runPhase >= 2 ? "done" : "active",
          },
          {
            title: "Create Gmail draft",
            detail:
              runPhase >= 3
                ? "Draft created"
                : runPhase === 2
                ? "Creating draft..."
                : "Waiting...",
            status: runPhase >= 3 ? "done" : runPhase === 2 ? "active" : "pending",
          },
        ]}
      />
    </div>
  );
}

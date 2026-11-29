import React, { useMemo, useState } from "react";
import MarkdownPreview from "./MarkdownPreview.jsx";
import OfficialSourcesList from "./OfficialSourcesList.jsx";
import useStickyTabs from "../hooks/useStickyTabs.js";
import { copyToClipboard } from "../utils/clipboard.js";

function parsePulseSections(markdown = "") {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const sections = [];
  let current = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    // Skip top-level document title like "# Weekly Product Pulse..."
    if (/^#\s+/.test(line)) {
      continue;
    }
    const headingMatch = line.match(/^#{2,4}\s+(.+)$/) || line.match(/^\*\*(.+?)\*\*$/);
    if (headingMatch) {
      if (current && current.lines.length > 0) sections.push(current);
      current = { title: headingMatch[1].replace(/^\d+[\.\)]\s*/, ""), lines: [] };
    } else if (current) {
      const cleaned = stripBulletPrefix(line);
      if (cleaned) {
        current.lines.push(line);
      }
    }
  }
  if (current && current.lines.length > 0) sections.push(current);
  return sections;
}

function stripBulletPrefix(line) {
  return line.replace(/^([-*+]|\d+\.)\s*/, "").trim();
}

function renderBoldInline(text) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? (
      <strong key={i}>{p.slice(2, -2)}</strong>
    ) : (
      <React.Fragment key={i}>{p}</React.Fragment>
    )
  );
}

export default function Step3Outputs({ pulse, explainer, loading, onBack, onNext }) {
  const { sentinelRef, isStuck } = useStickyTabs();
  const [activeTab, setActiveTab] = useState("pulse");
  const [copiedPulse, setCopiedPulse] = useState(false);
  const [copiedExplainer, setCopiedExplainer] = useState(false);

  const sections = useMemo(
    () => parsePulseSections(pulse?.pulse_markdown || ""),
    [pulse?.pulse_markdown]
  );

  if (!pulse || !explainer) return null;

  const bullets = explainer.bullets || [];
  const sources = explainer.source_links || [];

  function buildStructuredPulseMarkdown() {
    if (sections.length < 2) {
      return (pulse.pulse_markdown || "").trim();
    }
    const blocks = ["# Weekly Product Pulse", ""];
    sections.forEach((sec, idx) => {
      const low = sec.title.toLowerCase();
      const isObservation = low.includes("observation");
      const isQuote = low.includes("quote");
      blocks.push(`## ${idx + 1}. ${sec.title}`);
      if (isObservation) {
        blocks.push(sec.lines.map(stripBulletPrefix).join(" "));
      } else if (isQuote) {
        sec.lines.forEach((line) => {
          blocks.push(`> ${stripBulletPrefix(line)}`);
        });
      } else {
        sec.lines.forEach((line, i) => {
          blocks.push(`${i + 1}. ${stripBulletPrefix(line)}`);
        });
      }
      blocks.push("");
    });
    return blocks.join("\n").trim();
  }

  function buildStructuredExplainerMarkdown() {
    const blocks = [
      `# ${explainer.fee_issue_title}`,
      "",
      `**Last checked:** ${explainer.last_checked}`,
      "",
      "## Key Points",
      ...bullets.map((b, i) => `${i + 1}. ${b}`),
      "",
      `## Official Sources (${sources.length})`,
      ...sources.map((s) => `- [${s.publisher}: ${s.title}](${s.url})`),
    ];
    return blocks.join("\n").trim();
  }

  async function handleCopyPulse() {
    const ok = await copyToClipboard(buildStructuredPulseMarkdown());
    if (ok) {
      setCopiedPulse(true);
      setTimeout(() => setCopiedPulse(false), 2000);
    }
  }

  async function handleCopyExplainer() {
    const ok = await copyToClipboard(buildStructuredExplainerMarkdown());
    if (ok) {
      setCopiedExplainer(true);
      setTimeout(() => setCopiedExplainer(false), 2000);
    }
  }

  return (
    <div>
      <div className="m3-ws-head">
        <h1 className="m3-ws-title">Product Summary &amp; Fee Explainer</h1>
        <p className="m3-ws-subtitle">
          A short weekly product summary and a clear, fee explanation backed by official sources
        </p>
      </div>

      {/* 2 Underline Tabs (Sticky Navbar on Scroll) */}
      <div ref={sentinelRef} style={{ height: 1 }} aria-hidden="true" />
      <div className={`m3-tabs-sticky ${isStuck ? "is-stuck" : ""}`}>
        <div className="m3-underline-tabs" role="tablist" aria-label="Generated outputs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "pulse"}
          className={`m3-underline-tab ${activeTab === "pulse" ? "active" : ""}`}
          onClick={() => setActiveTab("pulse")}
        >
          <span className="material-symbols-outlined m3-tab-icon" aria-hidden="true">article</span>
          <span>Weekly pulse</span>
          <span className="m3-tab-badge">{pulse.word_count} words</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "explainer"}
          className={`m3-underline-tab ${activeTab === "explainer" ? "active" : ""}`}
          onClick={() => setActiveTab("explainer")}
        >
          <span className="material-symbols-outlined m3-tab-icon" aria-hidden="true">paid</span>
          <span>Fee explainer</span>
          <span className="m3-tab-badge">{bullets.length} points</span>
        </button>
        </div>
      </div>

      {activeTab === "pulse" && (
        <section className="m3-card">
          <div className="m3-card-head" style={{ alignItems: "center" }}>
            <div className="m3-card-head-main">
              <h2 className="m3-card-title">Weekly Product Pulse</h2>
            </div>

            <button
              type="button"
              className={`m3-btn m3-btn-tonal m3-btn-sm m3-copy-btn ${copiedPulse ? "copied" : ""}`}
              onClick={handleCopyPulse}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                {copiedPulse ? "check" : "content_copy"}
              </span>
              <span>{copiedPulse ? "Copied!" : "Copy markdown"}</span>
            </button>
          </div>

          {sections.length >= 2 ? (
            <div>
              {sections.map((sec, idx) => {
                const low = sec.title.toLowerCase();
                const isObservation = low.includes("observation");
                const isQuote = low.includes("quote");
                return (
                  <div key={idx} className="m3-pulse-section">
                    <div className="m3-overline" style={{ marginBottom: 8 }}>
                      {idx + 1} · {sec.title}
                    </div>
                    {isObservation ? (
                      <div className="m3-observation-box">
                        {renderBoldInline(sec.lines.map(stripBulletPrefix).join(" "))}
                      </div>
                    ) : (
                      <div className="m3-mint-list">
                        {sec.lines.map((line, i) => (
                          <div key={i} className="m3-mint-item">
                            <span className="m3-mint-num" aria-hidden="true">
                              {isQuote ? (
                                <span className="material-symbols-outlined m3-quote-icon">
                                  format_quote
                                </span>
                              ) : (
                                i + 1
                              )}
                            </span>
                            <span>{renderBoldInline(stripBulletPrefix(line))}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="m3-markdown-box">
              <MarkdownPreview markdown={pulse.pulse_markdown} />
            </div>
          )}
        </section>
      )}

      {activeTab === "explainer" && (
        <section className="m3-card">
          <div className="m3-card-head">
            <div className="m3-card-head-main">
              <h2 className="m3-card-title">{explainer.fee_issue_title}</h2>
              <div>
                <span className="m3-chip">Last checked: {explainer.last_checked}</span>
              </div>
            </div>

            <button
              type="button"
              className={`m3-btn m3-btn-tonal m3-btn-sm m3-copy-btn ${copiedExplainer ? "copied" : ""}`}
              onClick={handleCopyExplainer}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                {copiedExplainer ? "check" : "content_copy"}
              </span>
              <span>{copiedExplainer ? "Copied!" : "Copy markdown"}</span>
            </button>
          </div>

          <div className="m3-mint-list" style={{ marginBottom: 20 }}>
            {bullets.map((b, i) => (
              <div key={i} className="m3-mint-item">
                <span className="m3-mint-num">{i + 1}</span>
                <span>{b}</span>
              </div>
            ))}
          </div>

          <div>
            <div className="m3-overline" style={{ marginBottom: 10 }}>
              Official Sources ({sources.length || 2})
            </div>
            <OfficialSourcesList sources={sources} />
          </div>
        </section>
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
          onClick={onNext}
          disabled={loading}
        >
          <span>{loading ? "Generating drafts..." : "Generate Doc & email draft"}</span>
          <span className="material-symbols-outlined" aria-hidden="true">
            {loading ? "hourglass_top" : "forward_to_inbox"}
          </span>
        </button>
      </div>
    </div>
  );
}

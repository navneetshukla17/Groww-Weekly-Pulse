import React, { useMemo, useState } from "react";
import useStickyTabs from "../hooks/useStickyTabs.js";

const PAGE_SIZE = 6;

function getSentimentClass(sentiment = "") {
  const low = sentiment.toLowerCase();
  if (low.includes("mix") || low.includes("neutral")) return "m3-sentiment-pill mixed";
  if (low.includes("pos")) return "m3-sentiment-pill positive";
  return "m3-sentiment-pill";
}

function getRatingChipClass(rating) {
  if (!rating) return "m3-chip";
  if (rating >= 4) return "m3-chip success";
  if (rating === 3) return "m3-chip";
  return "m3-chip warning";
}

export default function Step2Intelligence({
  intelligence,
  reviewsData,
  loading,
  onBack,
  onNext,
}) {
  const { sentinelRef, isStuck } = useStickyTabs();
  const [activeTab, setActiveTab] = useState("themes");
  const [storeFilter, setStoreFilter] = useState("all");
  const [page, setPage] = useState(1);

  const allReviews = reviewsData?.reviews || [];
  const filteredReviews = useMemo(() => {
    if (storeFilter === "all") return allReviews;
    return allReviews.filter((r) => {
      const src = (r.source || "").toLowerCase();
      if (storeFilter === "play") return src.includes("play");
      if (storeFilter === "app") return src.includes("app");
      return true;
    });
  }, [allReviews, storeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const pageReviews = filteredReviews.slice(startIndex, startIndex + PAGE_SIZE);

  if (!intelligence) return null;

  const themes = intelligence.themes || [];
  const quotes = intelligence.quotes || [];
  const topNames = new Set((intelligence.top_3_themes || []).map((t) => t.name));
  const fee = intelligence.identified_fee_issue || {};
  const maxMentions = Math.max(1, ...themes.map((t) => Number(t.count) || 0));

  return (
    <div>
      <div className="m3-ws-head">
        <h1 className="m3-ws-title">Feedback summary</h1>
        <p className="m3-ws-subtitle">
          Top themes, user quotes, and common fee questions from your selected reviews.
        </p>
      </div>

      {/* 4 Underline Tabs (Sticky Navbar on Scroll) */}
      <div ref={sentinelRef} style={{ height: 1 }} aria-hidden="true" />
      <div className={`m3-tabs-sticky ${isStuck ? "is-stuck" : ""}`}>
        <div className="m3-underline-tabs" role="tablist" aria-label="Feedback analysis sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "themes"}
          className={`m3-underline-tab ${activeTab === "themes" ? "active" : ""}`}
          onClick={() => setActiveTab("themes")}
        >
          <span className="material-symbols-outlined m3-tab-icon" aria-hidden="true">category</span>
          <span>Themes</span>
          <span className="m3-tab-badge">{themes.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "quotes"}
          className={`m3-underline-tab ${activeTab === "quotes" ? "active" : ""}`}
          onClick={() => setActiveTab("quotes")}
        >
          <span className="material-symbols-outlined m3-tab-icon" aria-hidden="true">format_quote</span>
          <span>Quotes</span>
          <span className="m3-tab-badge">{quotes.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "fee"}
          className={`m3-underline-tab ${activeTab === "fee" ? "active" : ""}`}
          onClick={() => setActiveTab("fee")}
        >
          <span className="material-symbols-outlined m3-tab-icon" aria-hidden="true">receipt_long</span>
          <span>Fee confusion</span>
          <span className="m3-tab-badge">1</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "sources"}
          className={`m3-underline-tab ${activeTab === "sources" ? "active" : ""}`}
          onClick={() => setActiveTab("sources")}
        >
          <span className="material-symbols-outlined m3-tab-icon" aria-hidden="true">table_rows</span>
          <span>Sources</span>
          <span className="m3-tab-badge">{allReviews.length}</span>
        </button>
        </div>
      </div>

      <section className="m3-card">
        {activeTab === "themes" && (
          <div className="m3-theme-list">
            {themes.map((t) => {
              const isHighlighted = topNames.has(t.name);
              const pct = Math.max(12, Math.round(((Number(t.count) || 0) / maxMentions) * 100));
              return (
                <div
                  key={t.name}
                  className={`m3-theme-row ${isHighlighted ? "highlighted" : ""}`}
                >
                  <div>
                    <div className="m3-theme-title-line">
                      <span className="m3-theme-name">{t.name}</span>
                      <span className={getSentimentClass(t.sentiment)}>{t.sentiment}</span>
                    </div>
                    <div className="m3-theme-desc">{t.summary}</div>
                  </div>

                  <div className="m3-mention-col">
                    <span className="m3-mention-label">
                      {t.count} {Number(t.count) === 1 ? "MENTION" : "MENTIONS"}
                    </span>
                    <div className="m3-mention-track" aria-hidden="true">
                      <div className="m3-mention-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === "quotes" && (
          <div className="m3-mint-list">
            {quotes.map((q, idx) => (
              <div key={idx} className="m3-mint-item" style={{ flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                  <span className="m3-mint-num" aria-hidden="true">
                    <span className="material-symbols-outlined m3-quote-icon">format_quote</span>
                  </span>
                  <span style={{ fontSize: 15, lineHeight: "22px" }}>&ldquo;{q.quote}&rdquo;</span>
                </div>
                <div
                  style={{
                    paddingLeft: 36,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12,
                    color: "var(--md-sys-color-on-surface-variant)",
                  }}
                >
                  <span>
                    — {q.source} {q.date ? `(${q.date})` : ""}
                  </span>
                  {q.rating ? (
                    <span className={getRatingChipClass(q.rating)}>{q.rating}/5</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "fee" && (
          <div>
            <div className="m3-card-head">
              <div>
                <div className="m3-overline">Detected Fee Confusion</div>
                <h2 className="m3-card-title">{fee.title}</h2>
              </div>
              <span className="m3-chip warning">{fee.affected_mentions || 0} mentions</span>
            </div>
            <div className="m3-observation-box">{fee.description}</div>
          </div>
        )}

        {activeTab === "sources" && (
          <div>
            <div className="m3-card-head" style={{ marginBottom: 12 }}>
              <div className="m3-filter-row" role="group" aria-label="Filter source reviews">
                <button
                  type="button"
                  className={`m3-filter-chip ${storeFilter === "all" ? "active" : ""}`}
                  onClick={() => {
                    setStoreFilter("all");
                    setPage(1);
                  }}
                >
                  All ({allReviews.length})
                </button>
                <button
                  type="button"
                  className={`m3-filter-chip ${storeFilter === "play" ? "active" : ""}`}
                  onClick={() => {
                    setStoreFilter("play");
                    setPage(1);
                  }}
                >
                  Google Play
                </button>
                <button
                  type="button"
                  className={`m3-filter-chip ${storeFilter === "app" ? "active" : ""}`}
                  onClick={() => {
                    setStoreFilter("app");
                    setPage(1);
                  }}
                >
                  App Store
                </button>
              </div>
            </div>

            <div className="m3-table-wrap">
              <table className="m3-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Source</th>
                    <th>Rating</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {pageReviews.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: "center", padding: 20 }}>
                        No reviews match this store filter.
                      </td>
                    </tr>
                  ) : (
                    pageReviews.map((r) => (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: "nowrap" }}>{r.date || "—"}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{r.source}</td>
                        <td>
                          <span className={getRatingChipClass(r.rating)}>
                            {r.rating ? `${r.rating}/5` : "—"}
                          </span>
                        </td>
                        <td>{r.text}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="m3-actions-footer" style={{ marginTop: 14 }}>
              <span style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)" }}>
                {filteredReviews.length === 0
                  ? "0 rows"
                  : `Showing ${startIndex + 1}–${Math.min(startIndex + PAGE_SIZE, filteredReviews.length)} of ${filteredReviews.length}`}
              </span>
              <div style={{ display: "inline-flex", gap: 8 }}>
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined m3-btn-sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="m3-btn m3-btn-outlined m3-btn-sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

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
          <span>{loading ? "Creating summary & fee note..." : "Create summary & fee note"}</span>
          <span className="material-symbols-outlined" aria-hidden="true">
            {loading ? "hourglass_top" : "arrow_forward"}
          </span>
        </button>
      </div>
    </div>
  );
}

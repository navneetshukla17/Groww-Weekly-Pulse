import React from "react";
import OfficialSourcesList from "./OfficialSourcesList.jsx";

export default function Step4Explainer({ explainer, loading, onBack, onNext }) {
  if (!explainer) return null;

  const sources = explainer.source_links || [];

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Explain the Fee</h1>
        <p className="page-subtitle">
          Generate a clear customer-facing fee explanation.
        </p>
      </div>

      <section className="card">
        <div className="card-header">
          <div className="section-label" style={{ marginBottom: 0 }}>
            {explainer.fee_issue_title}
          </div>
          <span className="badge">Last checked: {explainer.last_checked}</span>
        </div>

        <div className="section-block">
          <ol style={{ margin: 0, paddingLeft: 20 }}>
            {(explainer.bullets || []).map((b, i) => (
              <li key={i} style={{ marginBottom: 8, fontSize: 14 }}>
                {b}
              </li>
            ))}
          </ol>
        </div>

        <div className="section-block" style={{ marginBottom: 0 }}>
          <div className="section-label">Official sources ({sources.length || 2})</div>
          <OfficialSourcesList sources={sources} />
        </div>
      </section>

      <div className="actions-row">
        <button type="button" className="btn" onClick={onBack} disabled={loading}>
          ← Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onNext} disabled={loading}>
          {loading ? "Preparing approval..." : "Review and approve"}
        </button>
      </div>
    </div>
  );
}

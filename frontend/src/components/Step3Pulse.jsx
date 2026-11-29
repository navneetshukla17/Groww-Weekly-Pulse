import React, { useState } from "react";

export default function Step3Pulse({ pulse, loading, onBack, onNext }) {
  const [copied, setCopied] = useState(false);
  if (!pulse) return null;

  function handleCopy() {
    navigator.clipboard.writeText(pulse.pulse_markdown || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Product Update</h1>
        <p className="page-subtitle">
          Generate the weekly internal product report.
        </p>
      </div>

      <section className="card">
        <div className="card-header">
          <span className="badge approved">
            {pulse.word_count} / {pulse.max_words} words
          </span>
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            {copied ? "Copied" : "Copy markdown"}
          </button>
        </div>

        <div className="prose-box">{pulse.pulse_markdown}</div>
      </section>

      <div className="actions-row">
        <button type="button" className="btn" onClick={onBack} disabled={loading}>
          ← Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onNext} disabled={loading}>
          {loading ? "Generating..." : "Generate fee explainer"}
        </button>
      </div>
    </div>
  );
}

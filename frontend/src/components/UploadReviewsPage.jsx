import React, { useEffect, useRef, useState } from "react";
import "../m3-intro.css";
import ReviewSourceSwitcher from "./ReviewSourceSwitcher.jsx";

const MAX_FILE_SIZE_MB = 5;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

const SAMPLE_FORMAT_ROWS = [
  {
    date: "2026-11-10",
    source: "Google Play",
    rating: 2,
    author: "Rohan M",
    text: "Exit load was deducted when I redeemed my mutual fund within 6 months. Please show this charge clearly before confirming redemption.",
  },
  {
    date: "2026-11-12",
    source: "App Store",
    rating: 3,
    author: "Priya S",
    text: "SIP autopay worked well, but I was confused about stamp duty deducted on my lump sum investment.",
  },
  {
    date: "2026-11-15",
    source: "Google Play",
    rating: 5,
    author: "Ananya K",
    text: "Clean UI for tracking direct mutual fund XIRR and switching from regular plans.",
  },
];

export default function UploadReviewsPage({
  reviewsData,
  setReviewsData,
  loading,
  setLoading,
  error,
  setError,
  onBack,
  onSwitchToFetch,
  onAnalyze,
}) {
  const fileInputRef = useRef(null);
  const dragCounter = useRef(0);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState("");
  const [formatOpen, setFormatOpen] = useState(false);

  async function uploadFile(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Unsupported file type. Please upload a .csv file.");
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError(`File is too large. Maximum allowed size is ${MAX_FILE_SIZE_MB} MB.`);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/reviews/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "CSV upload failed");
      setFileName(file.name);
      setReviewsData(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    function hasFiles(e) {
      return e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes("Files");
    }

    function onWindowDragEnter(e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCounter.current += 1;
      setDragActive(true);
    }

    function onWindowDragOver(e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
    }

    function onWindowDragLeave(e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCounter.current = Math.max(0, dragCounter.current - 1);
      if (dragCounter.current === 0) {
        setDragActive(false);
      }
    }

    function onWindowDrop(e) {
      e.preventDefault();
      dragCounter.current = 0;
      setDragActive(false);
      const file = e.dataTransfer?.files?.[0];
      if (file && !loading) {
        uploadFile(file);
      }
    }

    window.addEventListener("dragenter", onWindowDragEnter);
    window.addEventListener("dragover", onWindowDragOver);
    window.addEventListener("dragleave", onWindowDragLeave);
    window.addEventListener("drop", onWindowDrop);

    return () => {
      window.removeEventListener("dragenter", onWindowDragEnter);
      window.removeEventListener("dragover", onWindowDragOver);
      window.removeEventListener("dragleave", onWindowDragLeave);
      window.removeEventListener("drop", onWindowDrop);
    };
  }, [loading]);

  useEffect(() => {
    if (!formatOpen) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setFormatOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formatOpen]);

  const hasCsvReviews =
    reviewsData?.mode === "csv_upload" && Boolean(reviewsData?.reviews?.length);

  return (
    <main className="m3-intro-canvas">
      <div className="m3-intro-container">
        <div className="m3-back-row">
          <button
            type="button"
            className="m3-text-btn"
            onClick={onBack}
            disabled={loading}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              arrow_back
            </span>
            <span>Back</span>
          </button>
        </div>

        <h1 className="m3-intro-title">Upload reviews</h1>

        <p className="m3-page-subtitle">
          Add a Groww customer reviews CSV file to review top themes and fee questions.
        </p>

        {onSwitchToFetch && (
          <ReviewSourceSwitcher
            active="upload"
            onSelect={(mode) => {
              if (mode === "live") onSwitchToFetch();
            }}
            disabled={loading}
          />
        )}

        {error && (
          <div className="m3-error-banner" role="alert">
            <span className="material-symbols-outlined" aria-hidden="true">
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        <div className="m3-dropzone-wrap">
          <div
            role="button"
            tabIndex={0}
            aria-label="Drop CSV file here or click to upload"
            className={`m3-dropzone ${dragActive ? "drag-active" : ""} ${hasCsvReviews ? "has-file" : ""}`}
            onClick={() => !loading && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !loading) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <svg className="m3-dropzone-border-svg" aria-hidden="true">
              <rect
                className="m3-dropzone-border-rect"
                x="1"
                y="1"
                width="calc(100% - 2px)"
                height="calc(100% - 2px)"
                rx="10"
                ry="10"
              />
            </svg>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="file-input-hidden"
              onChange={(e) => uploadFile(e.target.files?.[0])}
              disabled={loading}
            />

            <div className="m3-dropzone-icon" aria-hidden="true">
              <span className="material-symbols-outlined">
                {hasCsvReviews ? "check_circle" : "cloud_upload"}
              </span>
            </div>

            <div className="m3-dropzone-title">
              {loading
                ? "Uploading CSV..."
                : hasCsvReviews
                ? "CSV ready for analysis"
                : "Drop CSV file here or click to upload"}
            </div>

            {hasCsvReviews && (
              <div className="m3-file-chip" style={{ position: "relative", zIndex: 1 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                  description
                </span>
                <span>
                  {fileName || "Uploaded CSV"} • {reviewsData.total_count} reviews
                </span>
              </div>
            )}
          </div>

          <div className="m3-dropzone-meta">
            <span>Supported formats: CSV</span>
            <span>Maximum size: {MAX_FILE_SIZE_MB}MB</span>
          </div>
        </div>

        <section className="m3-sample-banner" aria-label="Sample CSV file">
          <div className="m3-sample-banner-left">
            <div className="m3-sample-badge" aria-hidden="true">
              <span className="material-symbols-outlined">lightbulb</span>
            </div>
            <div>
              <div className="m3-sample-banner-title">Try with sample data</div>
              <div className="m3-sample-banner-sub">Download a sample CSV to test.</div>
            </div>
          </div>

          <div className="m3-sample-banner-actions">
            <button
              type="button"
              className="m3-btn m3-btn-outlined"
              onClick={() => setFormatOpen(true)}
              disabled={loading}
            >
              <span>View file format</span>
            </button>
            <a
              href="/api/reviews/sample/download"
              download="groww_reviews_sample.csv"
              className="m3-btn m3-btn-filled"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                download
              </span>
              <span>Download sample</span>
            </a>
          </div>
        </section>

        <div className="m3-fetch-actions">
          <button
            type="button"
            className="m3-btn m3-btn-filled"
            disabled={!hasCsvReviews || loading}
            onClick={onAnalyze}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {loading ? "hourglass_top" : "analytics"}
            </span>
            <span>{loading ? "Analyzing reviews..." : "Analyze reviews"}</span>
          </button>
        </div>
      </div>

      {formatOpen && (
        <div
          className="m3-dialog-scrim"
          role="dialog"
          aria-modal="true"
          aria-labelledby="csv-format-dialog-title"
          onClick={() => setFormatOpen(false)}
        >
          <div className="m3-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="m3-dialog-header">
              <div>
                <h2 id="csv-format-dialog-title" className="m3-dialog-title">
                  Expected CSV format
                </h2>
              </div>
              <button
                type="button"
                className="m3-dialog-close"
                aria-label="Close format dialog"
                onClick={() => setFormatOpen(false)}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="m3-csv-columns-card">
              <div className="m3-csv-columns-label">REQUIRED COLUMNS (5)</div>
              <div className="m3-csv-columns-list">
                <span className="m3-csv-col-chip">
                  <code>date</code>
                  <span>YYYY-MM-DD</span>
                </span>
                <span className="m3-csv-col-chip">
                  <code>source</code>
                </span>
                <span className="m3-csv-col-chip">
                  <code>rating</code>
                  <span>1–5</span>
                </span>
                <span className="m3-csv-col-chip">
                  <code>author</code>
                </span>
                <span className="m3-csv-col-chip">
                  <code>text</code>
                </span>
              </div>
            </div>

            <div className="m3-csv-table-caption">
              <span>Sample rows</span>
              <span className="m3-csv-swipe-hint">Swipe →</span>
            </div>

            <div className="m3-sample-table-wrap">
              <table className="m3-sample-table">
                <thead>
                  <tr>
                    <th>date</th>
                    <th>source</th>
                    <th>rating</th>
                    <th>author</th>
                    <th>text</th>
                  </tr>
                </thead>
                <tbody>
                  {SAMPLE_FORMAT_ROWS.map((row, idx) => (
                    <tr key={idx}>
                      <td className="m3-sample-mono m3-sample-date">{row.date}</td>
                      <td>
                        <span
                          className={`m3-source-pill ${
                            row.source === "Google Play" ? "play" : "appstore"
                          }`}
                        >
                          {row.source}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`m3-rating-pill ${
                            row.rating <= 2 ? "low" : "neutral"
                          }`}
                        >
                          {row.rating} ★
                        </span>
                      </td>
                      <td className="m3-sample-author">{row.author}</td>
                      <td className="m3-sample-text">{row.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="m3-dialog-footer">
              <span className="m3-sample-hint">Sample file includes 38 realistic reviews.</span>
              <div className="m3-dialog-actions">
                <button
                  type="button"
                  className="m3-btn m3-btn-text"
                  onClick={() => setFormatOpen(false)}
                >
                  Close
                </button>
                <a
                  href="/api/reviews/sample/download"
                  download="groww_reviews_sample.csv"
                  className="m3-btn m3-btn-filled"
                  onClick={() => setFormatOpen(false)}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                    download
                  </span>
                  <span>Download sample</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {dragActive && (
        <div className="m3-drag-overlay" aria-live="polite">
          <div className="m3-drag-icons" aria-hidden="true">
            <span className="material-symbols-outlined m3-drag-icon-left">table_chart</span>
            <span className="material-symbols-outlined m3-drag-icon-center">description</span>
            <span className="material-symbols-outlined m3-drag-icon-right">folder_open</span>
          </div>
          <div className="m3-drag-overlay-text">Drop CSV file here</div>
        </div>
      )}
    </main>
  );
}

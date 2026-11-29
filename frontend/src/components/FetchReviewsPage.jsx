import React, { useMemo, useState } from "react";
import "../m3-intro.css";
import ReviewSourceSwitcher from "./ReviewSourceSwitcher.jsx";

const TIME_RANGE_OPTIONS = [
  { id: "4", label: "4 weeks", weeks: 4 },
  { id: "8", label: "8 weeks", weeks: 8 },
  { id: "12", label: "12 weeks", weeks: 12 },
  { id: "custom", label: "Custom", weeks: null },
];

const RATING_BUCKETS = [
  { id: "low", label: "1–2 ★", stars: [1, 2] },
  { id: "mid", label: "3 ★", stars: [3] },
  { id: "high", label: "4–5 ★", stars: [4, 5] },
];

function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function defaultDateWindow(weeksBack = 8) {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - weeksBack * 7);
  return { start: toIsoDate(start), end: toIsoDate(end) };
}

export default function FetchReviewsPage({
  loading,
  error,
  onBack,
  onSwitchToUpload,
  onFetchAndAnalyze,
}) {
  const initialWindow = useMemo(() => defaultDateWindow(8), []);
  const [timeRange, setTimeRange] = useState("8");
  const [startDate, setStartDate] = useState(initialWindow.start);
  const [endDate, setEndDate] = useState(initialWindow.end);
  const [selectedBuckets, setSelectedBuckets] = useState([]); // empty => All ratings
  const [playStore, setPlayStore] = useState(true);
  const [appStore, setAppStore] = useState(true);

  const isAllRatings = selectedBuckets.length === 0;
  const isCustomRangeInvalid =
    timeRange === "custom" && (!startDate || !endDate || startDate > endDate);

  function toggleBucket(bucketId) {
    setSelectedBuckets((prev) => {
      const next = prev.includes(bucketId)
        ? prev.filter((id) => id !== bucketId)
        : [...prev, bucketId];
      // Selecting all 3 buckets is equivalent to "All ratings"
      if (next.length === RATING_BUCKETS.length) return [];
      return next;
    });
  }

  function handleSubmit() {
    const ratings = isAllRatings
      ? null
      : selectedBuckets.flatMap(
          (id) => RATING_BUCKETS.find((b) => b.id === id)?.stars || []
        );

    const selectedPreset = TIME_RANGE_OPTIONS.find((opt) => opt.id === timeRange);
    const payload = {
      weeks: selectedPreset?.weeks || 8,
      start_date: timeRange === "custom" ? startDate : null,
      end_date: timeRange === "custom" ? endDate : null,
      ratings,
      include_play_store: playStore,
      include_app_store: appStore,
      mutual_fund_focus: true,
      max_reviews: 40,
    };
    onFetchAndAnalyze(payload);
  }

  return (
    <main className="m3-intro-canvas">
      <div className="m3-intro-container m3-fetch-revamp-container">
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

        <header className="m3-intro-header">
          <h1 className="m3-intro-title m3-fetch-title">Fetch &amp; analyze reviews</h1>
          <p className="m3-page-subtitle">
            Pull recent Groww reviews from Google Play and the App Store to find top issues.
          </p>
        </header>

        {onSwitchToUpload && (
          <ReviewSourceSwitcher
            active="live"
            onSelect={(mode) => {
              if (mode === "upload") onSwitchToUpload();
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

        <section className="m3-fetch-card" aria-label="Review fetch filters">
          {/* 1. TIME RANGE (Top) */}
          <div className="m3-filter-section">
            <div className="m3-filter-label">TIME RANGE</div>
            <div className="m3-segmented-group" role="group" aria-label="Time range">
              {TIME_RANGE_OPTIONS.map((opt) => {
                const isSelected = timeRange === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={loading}
                    className={`m3-segmented-btn ${isSelected ? "selected" : ""}`}
                    onClick={() => setTimeRange(opt.id)}
                  >
                    {isSelected && (
                      <span className="material-symbols-outlined m3-seg-check" aria-hidden="true">
                        check
                      </span>
                    )}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {timeRange === "custom" && (
              <div className="m3-custom-dates-row">
                <label className="m3-outlined-field">
                  <span className="m3-outlined-label">Start date</span>
                  <input
                    type="date"
                    className="m3-outlined-input"
                    value={startDate}
                    max={endDate || initialWindow.end}
                    onChange={(e) => setStartDate(e.target.value)}
                    disabled={loading}
                  />
                </label>

                <label className="m3-outlined-field">
                  <span className="m3-outlined-label">End date</span>
                  <input
                    type="date"
                    className="m3-outlined-input"
                    value={endDate}
                    min={startDate}
                    max={initialWindow.end}
                    onChange={(e) => setEndDate(e.target.value)}
                    disabled={loading}
                  />
                </label>
              </div>
            )}
          </div>

          {/* 2. RATINGS (Second) */}
          <div className="m3-filter-section">
            <div className="m3-filter-label">RATINGS</div>
            <div className="m3-chip-row" role="group" aria-label="Ratings filter">
              <button
                type="button"
                aria-pressed={isAllRatings}
                disabled={loading}
                className={`m3-choice-chip ${isAllRatings ? "selected" : ""}`}
                onClick={() => setSelectedBuckets([])}
              >
                {isAllRatings && (
                  <span className="material-symbols-outlined m3-chip-check" aria-hidden="true">
                    check
                  </span>
                )}
                <span>All ratings</span>
              </button>

              {RATING_BUCKETS.map((bucket) => {
                const isSelected = selectedBuckets.includes(bucket.id);
                return (
                  <button
                    key={bucket.id}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={loading}
                    className={`m3-choice-chip ${isSelected ? "selected" : ""}`}
                    onClick={() => toggleBucket(bucket.id)}
                  >
                    {isSelected && (
                      <span className="material-symbols-outlined m3-chip-check" aria-hidden="true">
                        check
                      </span>
                    )}
                    <span>{bucket.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. SOURCES (Last) */}
          <div className="m3-filter-section">
            <div className="m3-filter-label">SOURCES</div>
            <div className="m3-chip-row" role="group" aria-label="App stores">
              <button
                type="button"
                aria-pressed={playStore}
                disabled={loading}
                className={`m3-choice-chip ${playStore ? "selected" : ""}`}
                onClick={() => setPlayStore((v) => !v)}
              >
                {playStore && (
                  <span className="material-symbols-outlined m3-chip-check" aria-hidden="true">
                    check
                  </span>
                )}
                <span>Google Play</span>
              </button>

              <button
                type="button"
                aria-pressed={appStore}
                disabled={loading}
                className={`m3-choice-chip ${appStore ? "selected" : ""}`}
                onClick={() => setAppStore((v) => !v)}
              >
                {appStore && (
                  <span className="material-symbols-outlined m3-chip-check" aria-hidden="true">
                    check
                  </span>
                )}
                <span>App Store</span>
              </button>
            </div>
          </div>
        </section>

        <div className="m3-fetch-actions">
          <button
            type="button"
            className="m3-btn m3-btn-filled m3-fetch-cta"
            disabled={loading || (!playStore && !appStore) || isCustomRangeInvalid}
            onClick={handleSubmit}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {loading ? "hourglass_top" : "search"}
            </span>
            <span>{loading ? "Fetching & analyzing..." : "Fetch & analyze"}</span>
          </button>
        </div>
      </div>
    </main>
  );
}

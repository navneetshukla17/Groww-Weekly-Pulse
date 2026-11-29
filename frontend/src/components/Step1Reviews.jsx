import React, { useMemo, useState } from "react";

const PAGE_SIZE = 6;

function getRatingClass(rating) {
  if (!rating) return "rating-mid";
  if (rating >= 4) return "rating-high";
  if (rating === 3) return "rating-mid";
  return "rating-low";
}

export default function Step1Reviews({
  reviewsData,
  setReviewsData,
  loading,
  setLoading,
  setError,
  onNext,
}) {
  const [mode, setMode] = useState("live");
  const [weeks, setWeeks] = useState(12);
  const [playStore, setPlayStore] = useState(true);
  const [appStore, setAppStore] = useState(true);
  const [storeFilter, setStoreFilter] = useState("all");
  const [page, setPage] = useState(1);

  async function handleLiveFetch() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/reviews/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weeks: Number(weeks),
          include_play_store: playStore,
          include_app_store: appStore,
          mutual_fund_focus: true,
          max_reviews: 40,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Live fetch failed");
      setReviewsData(data);
      setStoreFilter("all");
      setPage(1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCsvUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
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
      setReviewsData(data);
      setStoreFilter("all");
      setPage(1);
    } catch (e2) {
      setError(e2.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleLoadSample() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/reviews/sample");
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to load sample CSV");
      setReviewsData(data);
      setStoreFilter("all");
      setPage(1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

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

  const storeBreakdown = useMemo(() => {
    const entries = Object.entries(reviewsData?.sources || {});
    let playCount = 0;
    let appCount = 0;
    let otherCount = 0;
    for (const [k, v] of entries) {
      const low = k.toLowerCase();
      if (low.includes("play")) playCount += Number(v) || 0;
      else if (low.includes("app")) appCount += Number(v) || 0;
      else otherCount += Number(v) || 0;
    }
    const total = playCount + appCount + otherCount || 1;
    return {
      playCount,
      appCount,
      otherCount,
      playPct: (playCount / total) * 100,
      appPct: (appCount / total) * 100,
      otherPct: (otherCount / total) * 100,
    };
  }, [reviewsData]);

  function handleFilterChange(nextFilter) {
    setStoreFilter(nextFilter);
    setPage(1);
  }

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">
          {mode === "live" ? "Fetch Live Reviews" : "Upload Reviews"}
        </h1>
        <p className="page-subtitle">
          {mode === "live"
            ? "Pull recent Groww customer reviews from Google Play and the App Store."
            : "Upload the Groww customer reviews CSV."}
        </p>
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Review source</h2>
        </div>

        <div className="segmented-toggle" role="tablist" aria-label="Review source mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "live"}
            className={`segmented-btn ${mode === "live" ? "active" : ""}`}
            onClick={() => setMode("live")}
          >
            Live fetch from the stores
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "csv"}
            className={`segmented-btn ${mode === "csv" ? "active" : ""}`}
            onClick={() => setMode("csv")}
          >
            Upload a CSV
          </button>
        </div>

        {mode === "live" ? (
          <div className="form-row">
            <label>
              Time window
              <select value={weeks} onChange={(e) => setWeeks(e.target.value)}>
                <option value={8}>Last 8 weeks</option>
                <option value={10}>Last 10 weeks</option>
                <option value={12}>Last 12 weeks</option>
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={playStore}
                onChange={(e) => setPlayStore(e.target.checked)}
              />
              Google Play
            </label>
            <label>
              <input
                type="checkbox"
                checked={appStore}
                onChange={(e) => setAppStore(e.target.checked)}
              />
              App Store
            </label>
            <button
              type="button"
              className="btn btn-primary"
              disabled={loading || (!playStore && !appStore)}
              onClick={handleLiveFetch}
              style={{ marginLeft: "auto" }}
            >
              {loading ? "Fetching..." : "Fetch live reviews"}
            </button>
          </div>
        ) : (
          <div className="upload-zone">
            <div className="upload-zone-info">
              <span className="upload-zone-title">Import a reviews CSV file</span>
              <span className="muted-text">
                Select a CSV from your computer or load the built-in Groww sample dataset.
              </span>
            </div>
            <div className="upload-zone-actions">
              <label className="btn btn-primary" style={{ margin: 0 }}>
                <input
                  type="file"
                  accept=".csv"
                  className="file-input-hidden"
                  onChange={handleCsvUpload}
                  disabled={loading}
                />
                {loading ? "Uploading..." : "Select CSV file"}
              </label>
              <button type="button" className="btn" onClick={handleLoadSample} disabled={loading}>
                Load sample CSV (Groww 8–12 wks)
              </button>
            </div>
          </div>
        )}
      </section>

      {reviewsData && (
        <>
          <section className="metrics-grid" aria-label="Review metrics">
            <div className="metric-col">
              <span className="metric-label">Total reviews</span>
              <span className="metric-value">{reviewsData.total_count}</span>
            </div>

            <div className="metric-col">
              <span className="metric-label">By store</span>
              <div className="store-bar" aria-hidden="true">
                {storeBreakdown.playPct > 0 && (
                  <div className="store-bar-play" style={{ width: `${storeBreakdown.playPct}%` }} />
                )}
                {storeBreakdown.appPct > 0 && (
                  <div className="store-bar-app" style={{ width: `${storeBreakdown.appPct}%` }} />
                )}
                {storeBreakdown.otherPct > 0 && (
                  <div className="store-bar-other" style={{ width: `${storeBreakdown.otherPct}%` }} />
                )}
              </div>
              <div className="store-legend">
                <span className="legend-item">
                  <span className="legend-dot play" />
                  Google Play ({storeBreakdown.playCount})
                </span>
                <span className="legend-item">
                  <span className="legend-dot app" />
                  App Store ({storeBreakdown.appCount})
                </span>
                {storeBreakdown.otherCount > 0 && (
                  <span className="legend-item">
                    <span className="legend-dot other" />
                    Other ({storeBreakdown.otherCount})
                  </span>
                )}
              </div>
            </div>

            <div className="metric-col">
              <span className="metric-label">Dates of returned reviews</span>
              <span className="metric-sub">
                {reviewsData.date_range?.from
                  ? `${reviewsData.date_range.from} to ${reviewsData.date_range.to}`
                  : "—"}
              </span>
            </div>
          </section>

          <section className="card" style={{ marginTop: 16 }}>
            <div className="card-header">
              <div>
                <h2 className="card-title">Reviews</h2>
                <span className="muted-text">
                  Showing {pageReviews.length} of {filteredReviews.length}
                </span>
              </div>

              <div className="filter-pills" role="group" aria-label="Filter reviews by store">
                <button
                  type="button"
                  className={`filter-pill ${storeFilter === "all" ? "active" : ""}`}
                  onClick={() => handleFilterChange("all")}
                >
                  All stores
                </button>
                <button
                  type="button"
                  className={`filter-pill ${storeFilter === "play" ? "active" : ""}`}
                  onClick={() => handleFilterChange("play")}
                >
                  Google Play
                </button>
                <button
                  type="button"
                  className={`filter-pill ${storeFilter === "app" ? "active" : ""}`}
                  onClick={() => handleFilterChange("app")}
                >
                  App Store
                </button>
              </div>
            </div>

            <div className="table-wrap">
              <table>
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
                      <td colSpan={4} className="muted-text" style={{ textAlign: "center", padding: 24 }}>
                        No reviews match this store filter.
                      </td>
                    </tr>
                  ) : (
                    pageReviews.map((r) => (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: "nowrap" }}>{r.date || "—"}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{r.source}</td>
                        <td>
                          <span className={`rating-pill ${getRatingClass(r.rating)}`}>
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

            <div className="pagination-bar">
              <span>
                {filteredReviews.length === 0
                  ? "Rows 0 to 0 of 0"
                  : `Rows ${startIndex + 1} to ${Math.min(startIndex + PAGE_SIZE, filteredReviews.length)} of ${filteredReviews.length}`}
              </span>
              <div className="pagination-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          </section>
        </>
      )}

      <div className="actions-row">
        {reviewsData?.reviews?.length ? (
          <span className="ready-status">✓ {reviewsData.total_count} reviews ready for analysis</span>
        ) : (
          <span />
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!reviewsData?.reviews?.length || loading}
          onClick={onNext}
        >
          {loading ? "Analyzing..." : "Run review intelligence"}
        </button>
      </div>
    </div>
  );
}

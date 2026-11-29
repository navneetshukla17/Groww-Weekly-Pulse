import React from "react";

export default function ReviewSourceSwitcher({ active, onSelect, disabled = false }) {
  return (
    <div className="m3-source-switcher-wrap">
      <div
        className="m3-segmented-group m3-source-switcher"
        role="tablist"
        aria-label="Review source mode"
      >
        <button
          type="button"
          role="tab"
          aria-selected={active === "upload"}
          disabled={disabled}
          className={`m3-segmented-btn ${active === "upload" ? "selected" : ""}`}
          onClick={() => active !== "upload" && onSelect?.("upload")}
        >
          {active === "upload" && (
            <span className="material-symbols-outlined m3-seg-check" aria-hidden="true">
              check
            </span>
          )}
          <span>Upload CSV</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={active === "live"}
          disabled={disabled}
          className={`m3-segmented-btn ${active === "live" ? "selected" : ""}`}
          onClick={() => active !== "live" && onSelect?.("live")}
        >
          {active === "live" && (
            <span className="material-symbols-outlined m3-seg-check" aria-hidden="true">
              check
            </span>
          )}
          <span>Fetch live reviews</span>
        </button>
      </div>
    </div>
  );
}

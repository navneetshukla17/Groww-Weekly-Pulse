import React, { useEffect, useMemo, useState } from "react";

function buildFullWavyCirclePath() {
  const cx = 20;
  const cy = 20;
  const baseR = 13.8;
  const amp = 1.15;
  const cycles = 8; // integer cycles for a 100% seamless closed wave
  const steps = 160;
  const parts = [];

  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const r = baseR + amp * Math.sin(cycles * theta);
    const x = cx + r * Math.cos(theta);
    const y = cy + r * Math.sin(theta);
    parts.push(`${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

function buildSeamlessLinearWavePath(width = 480, wavelength = 32, amp = 4.6, cy = 8) {
  const half = wavelength / 2;
  const parts = [`M 0 ${cy}`];
  for (let x = 0; x < width; x += wavelength) {
    const xMid = x + half;
    const xEnd = x + wavelength;
    parts.push(
      `Q ${(x + half / 2).toFixed(1)} ${(cy - amp).toFixed(1)}, ${xMid.toFixed(1)} ${cy}`,
      `Q ${(xMid + half / 2).toFixed(1)} ${(cy + amp).toFixed(1)}, ${xEnd.toFixed(1)} ${cy}`
    );
  }
  return parts.join(" ");
}

function WavyCircularSpinner() {
  const wavyRingPath = useMemo(() => buildFullWavyCirclePath(), []);
  return (
    <svg
      className="m3-wavy-spinner"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      {/* Inactive circular track with clean M3 gap around the active wavy arc */}
      <circle
        className="m3-wavy-spinner-track"
        cx="20"
        cy="20"
        r="13.8"
        stroke="var(--md-sys-color-outline-variant)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        className="m3-wavy-spinner-arc"
        d={wavyRingPath}
        stroke="var(--md-sys-color-primary)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function WavyLinearProgress({ progressPct = 36 }) {
  const wavePath = useMemo(() => buildSeamlessLinearWavePath(480, 32, 4.6, 8), []);
  const isComplete = progressPct >= 100;
  const clamped = Math.max(28, Math.min(92, progressPct));

  if (isComplete) {
    return (
      <div className="m3-wavy-linear-wrap" aria-hidden="true">
        <div className="m3-wavy-linear-complete" />
      </div>
    );
  }

  return (
    <div className="m3-wavy-linear-wrap" aria-hidden="true">
      <div
        className="m3-wavy-active-window"
        style={{ width: `${clamped}%` }}
      >
        <svg
          className="m3-wavy-linear-svg"
          viewBox="0 0 480 16"
          fill="none"
          preserveAspectRatio="none"
        >
          <path
            d={wavePath}
            stroke="var(--md-sys-color-primary)"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div
        className="m3-wavy-linear-track"
        style={{ left: `calc(${clamped}% + 10px)` }}
      />
      <div className="m3-wavy-linear-dot" />
    </div>
  );
}

export default function WorkflowProgressModal({
  open,
  title,
  subtitle,
  steps = [],
  onCancel,
}) {
  const total = Math.max(1, steps.length);
  const doneCount = steps.filter((s) => s.status === "done").length;
  const allDone = steps.length > 0 && doneCount === steps.length;
  const basePct = allDone
    ? 100
    : Math.max(30, Math.round(((doneCount + 0.32) / total) * 88));

  const [visualPct, setVisualPct] = useState(basePct);

  useEffect(() => {
    if (!open) {
      setVisualPct(30);
      return undefined;
    }
    setVisualPct((prev) => Math.max(prev, basePct));
    if (allDone) return undefined;

    const ceiling = Math.min(90, Math.round(((doneCount + 0.92) / total) * 90));
    const timer = setInterval(() => {
      setVisualPct((prev) => {
        if (prev >= ceiling) return prev;
        return Math.min(ceiling, prev + 1.5);
      });
    }, 260);
    return () => clearInterval(timer);
  }, [open, basePct, allDone, doneCount, total]);

  if (!open) return null;

  return (
    <div
      className="m3-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wf-progress-title"
    >
      <div className="m3-modal">
        <WavyLinearProgress progressPct={allDone ? 100 : visualPct} />

        <div className="m3-modal-header" style={{ marginTop: 6 }}>
          <h2 id="wf-progress-title" className="m3-modal-title">
            {title}
          </h2>
          {subtitle && <p className="m3-modal-sub">{subtitle}</p>}
        </div>

        {steps.map((item, idx) => (
          <div
            key={idx}
            className="m3-modal-action-card"
            style={{ alignItems: "center" }}
          >
            {item.status === "done" ? (
              <span
                className="m3-mint-num"
                style={{
                  width: 30,
                  height: 30,
                  backgroundColor: "var(--md-sys-color-primary)",
                  color: "var(--md-sys-color-on-primary)",
                }}
                aria-hidden="true"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                  check
                </span>
              </span>
            ) : item.status === "active" ? (
              <WavyCircularSpinner />
            ) : (
              <span
                className="m3-mint-num"
                style={{
                  width: 30,
                  height: 30,
                  backgroundColor: "var(--md-sys-color-surface-container-high)",
                  color: "var(--md-sys-color-on-surface-variant)",
                }}
                aria-hidden="true"
              >
                {idx + 1}
              </span>
            )}
            <div>
              <div className="m3-item-title" style={{ fontSize: 14 }}>
                {item.title}
              </div>
              {item.detail && (
                <div className="m3-item-body" style={{ fontSize: 12.5 }}>
                  {item.detail}
                </div>
              )}
            </div>
          </div>
        ))}

        {onCancel && (
          <div className="m3-modal-footer" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="m3-btn m3-btn-outlined m3-btn-sm"
              style={{ borderRadius: 999 }}
              onClick={onCancel}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

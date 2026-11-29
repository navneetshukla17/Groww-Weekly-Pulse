import React, { useEffect, useRef, useState } from "react";
import "./m3-intro.css";
import "./m3-workflow.css";
import IntroPage from "./components/IntroPage.jsx";
import FetchReviewsPage from "./components/FetchReviewsPage.jsx";
import UploadReviewsPage from "./components/UploadReviewsPage.jsx";
import Step2Intelligence from "./components/Step2Intelligence.jsx";
import Step3Outputs from "./components/Step3Outputs.jsx";
import Step5McpApproval from "./components/Step5McpApproval.jsx";
import WorkflowProgressModal from "./components/WorkflowProgressModal.jsx";

const STEPS = [
  { id: 1, label: "Upload or Fetch Reviews", detail: "Pull store reviews or upload CSV" },
  { id: 2, label: "Analyze Feedback", detail: "Top themes, quotes & fee confusion" },
  { id: 3, label: "Pulse & Fee Explainer", detail: "Weekly pulse & fee explanation" },
  { id: 4, label: "Review & Approve", detail: "Save to Docs & draft email" },
];

function BrandMarkSvg() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
        <path
          d="M2 12H6.5L9.2 5L13.5 19L16.8 9.5L19 12H22"
          stroke="#ffffff"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export default function App() {
  const [view, setView] = useState("intro");
  const [entryMode, setEntryMode] = useState("fetch");
  const [step, setStep] = useState(1);
  const [reviewsData, setReviewsData] = useState(null);
  const [intelligence, setIntelligence] = useState(null);
  const [pulse, setPulse] = useState(null);
  const [explainer, setExplainer] = useState(null);
  const [mcpPreview, setMcpPreview] = useState(null);
  const [mcpResult, setMcpResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [progressModal, setProgressModal] = useState(null);
  const [themeMode, setThemeMode] = useState("light");
  const [isMobileRailCollapsed, setIsMobileRailCollapsed] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => {
    const onScroll = () => {
      setIsMobileRailCollapsed(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [view, step]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "light");
    try {
      localStorage.setItem("groww_pulse_theme", "light");
    } catch {
      // Ignore storage errors
    }
  }, []);

  function renderThemeSelector() {
    const options = [
      { id: "light", label: "Light", icon: "light_mode" },
      { id: "dark", label: "Dark", icon: "dark_mode" },
      { id: "system", label: "System", icon: "contrast" },
    ];
    return (
      <div className="m3-theme-bar" role="group" aria-label="Color theme">
        {options.map((opt) => {
          const active = themeMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              className={`m3-theme-seg ${active ? "active" : ""}`}
              aria-pressed={active}
              onClick={() => setThemeMode(opt.id)}
              title={`Theme: ${opt.label}`}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {opt.icon}
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  function handleCancelWorkflow() {
    abortRef.current?.abort();
    abortRef.current = null;
    setProgressModal(null);
    setLoading(false);
  }

  const maxReached = mcpResult || mcpPreview
    ? 4
    : pulse && explainer
    ? 4
    : intelligence
    ? 3
    : reviewsData
    ? 2
    : 1;

  async function runIntelligence(reviews, signal) {
    const res = await fetch("/api/intelligence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({ reviews }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Failed to analyze reviews");
    setIntelligence(data);
    setPulse(null);
    setExplainer(null);
    setMcpPreview(null);
    setMcpResult(null);
    setStep(2);
    setView("workflow");
  }

  async function handleFetchAndAnalyze(payload) {
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    setProgressModal({
      title: "Getting your reviews",
      subtitle: "Fetching store reviews and grouping top issues.",
      steps: [
        { title: "Pull store reviews", detail: "Pulling Google Play & App Store...", status: "active" },
        { title: "Spot top issues & quotes", detail: "Waiting...", status: "pending" },
      ],
    });
    try {
      const fetchRes = await fetch("/api/reviews/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });
      const fetchData = await fetchRes.json();
      if (!fetchRes.ok) throw new Error(fetchData.detail || "Live fetch failed");
      if (!fetchData.reviews?.length) {
        throw new Error("No reviews were returned for the selected stores and time window.");
      }
      setReviewsData(fetchData);
      setProgressModal({
        title: "Getting your reviews",
        subtitle: "Fetching store reviews and grouping top issues.",
        steps: [
          { title: "Pull store reviews", detail: `Found ${fetchData.total_count} reviews`, status: "done" },
          { title: "Spot top issues & quotes", detail: "Grouping common themes...", status: "active" },
        ],
      });
      await runIntelligence(fetchData.reviews, controller.signal);
    } catch (e) {
      if (e.name !== "AbortError") setError(e.message);
    } finally {
      abortRef.current = null;
      setProgressModal(null);
      setLoading(false);
    }
  }

  async function runStep2() {
    if (!reviewsData?.reviews?.length) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    setProgressModal({
      title: "Reviewing your CSV",
      subtitle: "Grouping top issues, user quotes, and fee questions.",
      steps: [
        { title: "Load uploaded CSV", detail: `${reviewsData.total_count} reviews ready`, status: "done" },
        { title: "Spot top issues & quotes", detail: "Grouping common themes...", status: "active" },
      ],
    });
    try {
      await runIntelligence(reviewsData.reviews, controller.signal);
    } catch (e) {
      if (e.name !== "AbortError") setError(e.message);
    } finally {
      abortRef.current = null;
      setProgressModal(null);
      setLoading(false);
    }
  }

  async function runStep3() {
    if (!intelligence?.identified_fee_issue) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    setProgressModal({
      title: "Writing your summary",
      subtitle: "Creating your weekly team update and clear fee answer.",
      steps: [
        { title: "Weekly team summary", detail: "Drafting short update...", status: "active" },
        { title: "Fee explanation", detail: "Checking official sources...", status: "active" },
      ],
    });
    try {
      const [pulseRes, explainerRes] = await Promise.all([
        fetch("/api/pulse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ intelligence }),
        }),
        fetch("/api/explainer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ fee_issue: intelligence.identified_fee_issue }),
        }),
      ]);
      const [pulseData, explainerData] = await Promise.all([
        pulseRes.json(),
        explainerRes.json(),
      ]);
      if (!pulseRes.ok) throw new Error(pulseData.detail || "Failed to generate pulse");
      if (!explainerRes.ok) throw new Error(explainerData.detail || "Failed to generate fee explainer");
      setPulse(pulseData);
      setExplainer(explainerData);
      setStep(3);
    } catch (e) {
      if (e.name !== "AbortError") setError(e.message);
    } finally {
      abortRef.current = null;
      setProgressModal(null);
      setLoading(false);
    }
  }

  async function runStep4Preview() {
    if (!intelligence || !pulse || !explainer) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    setProgressModal({
      title: "Preparing Doc & email",
      subtitle: "Getting your Google Doc note and Gmail draft ready to preview.",
      steps: [
        { title: "Format Doc & email preview", detail: "Putting everything together...", status: "active" },
      ],
    });
    try {
      const res = await fetch("/api/mcp/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ intelligence, pulse, explainer }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to load MCP preview");
      setMcpPreview(data);
      setMcpResult(null);
      setStep(4);
    } catch (e) {
      if (e.name !== "AbortError") setError(e.message);
    } finally {
      abortRef.current = null;
      setProgressModal(null);
      setLoading(false);
    }
  }

  const currentStepForRail = view === "fetch" || view === "upload" ? 1 : step;

  function renderLeftRail() {
    const allDone = mcpResult?.status === "executed" && view === "workflow";
    const activeStepMeta = STEPS[Math.max(0, Math.min(STEPS.length - 1, currentStepForRail - 1))];
    const progressPct = allDone ? 100 : Math.round((currentStepForRail / STEPS.length) * 100);
    return (
      <nav
        className={`m3-left-rail ${isMobileRailCollapsed ? "is-collapsed" : ""}`}
        aria-label="Workflow steps"
      >
        <div className="m3-rail-track">
          {STEPS.map((s, idx) => {
            const isActive = !allDone && currentStepForRail === s.id;
            const isCompleted = allDone || s.id < currentStepForRail;
            const isClickable = s.id <= maxReached && !loading;
            const lineDone = allDone || s.id < currentStepForRail;
            const statusLabel = isCompleted
              ? "Completed"
              : isActive
              ? "Current step"
              : "Up next";
            const statusClass = isCompleted ? "done" : isActive ? "active" : "upcoming";

            return (
              <React.Fragment key={s.id}>
                <div className="m3-rail-item">
                  <button
                    type="button"
                    aria-label={`Step ${s.id}: ${s.label} (${statusLabel})`}
                    disabled={!isClickable}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      if (!isClickable) return;
                      setError("");
                      if (s.id === 1) {
                        setView(entryMode);
                      } else {
                        if (allDone && s.id < 4) {
                          setMcpResult(null);
                        }
                        setStep(s.id);
                        setView("workflow");
                      }
                    }}
                    className={`m3-rail-node ${isActive ? "active" : ""} ${isCompleted && !isActive ? "done" : ""} ${isClickable ? "clickable" : ""}`}
                  >
                    {isCompleted && !isActive ? (
                      <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">
                        check
                      </span>
                    ) : (
                      s.id
                    )}
                  </button>
                  <div className="m3-rail-tooltip" role="tooltip">
                    <div className="m3-rail-tooltip-head">
                      <span className={`m3-rail-status ${statusClass}`}>{statusLabel}</span>
                      <span className="m3-rail-tooltip-title">
                        Step {s.id}: {s.label}
                      </span>
                    </div>
                    <div className="m3-rail-tooltip-desc">{s.detail}</div>
                  </div>
                </div>
                {idx < STEPS.length - 1 && (
                  <span className={`m3-rail-line ${lineDone ? "done" : ""}`} aria-hidden="true" />
                )}
              </React.Fragment>
            );
          })}
        </div>
        <div className="m3-mobile-progress-row">
          <div className="m3-mobile-step-caption" aria-live="polite">
            {allDone
              ? "All 4 steps completed"
              : `Step ${activeStepMeta.id} of ${STEPS.length} · ${activeStepMeta.label}`}
          </div>
          <span className="m3-mobile-progress-pct" aria-hidden="true">
            {progressPct}%
          </span>
        </div>
        <div className="m3-mobile-progress-rail" aria-hidden="true">
          <div className="m3-mobile-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </nav>
    );
  }

  if (view === "intro") {
    return (
      <IntroPage
        onSelectFetch={() => {
          setError("");
          setEntryMode("fetch");
          setView("fetch");
        }}
        onSelectUpload={() => {
          setError("");
          if (reviewsData?.mode !== "csv_upload") {
            setReviewsData(null);
          }
          setEntryMode("upload");
          setView("upload");
        }}
      />
    );
  }

  if (view === "fetch") {
    return (
      <div className="m3-app">
        {renderLeftRail()}
        <FetchReviewsPage
          loading={loading}
          error={error}
          onBack={() => {
            setError("");
            setView("intro");
          }}
          onSwitchToUpload={() => {
            setError("");
            if (reviewsData?.mode !== "csv_upload") {
              setReviewsData(null);
            }
            setEntryMode("upload");
            setView("upload");
          }}
          onFetchAndAnalyze={handleFetchAndAnalyze}
        />
        <WorkflowProgressModal
          open={Boolean(progressModal)}
          title={progressModal?.title}
          subtitle={progressModal?.subtitle}
          steps={progressModal?.steps}
          onCancel={handleCancelWorkflow}
        />
      </div>
    );
  }

  if (view === "upload") {
    return (
      <div className="m3-app">
        {renderLeftRail()}
        <UploadReviewsPage
          reviewsData={reviewsData}
          setReviewsData={(d) => {
            setReviewsData(d);
            setIntelligence(null);
            setPulse(null);
            setExplainer(null);
            setMcpPreview(null);
            setMcpResult(null);
          }}
          loading={loading}
          setLoading={setLoading}
          error={error}
          setError={setError}
          onBack={() => {
            setError("");
            setView("intro");
          }}
          onSwitchToFetch={() => {
            setError("");
            setEntryMode("fetch");
            setView("fetch");
          }}
          onAnalyze={runStep2}
        />
        <WorkflowProgressModal
          open={Boolean(progressModal)}
          title={progressModal?.title}
          subtitle={progressModal?.subtitle}
          steps={progressModal?.steps}
          onCancel={handleCancelWorkflow}
        />
      </div>
    );
  }

  function handleRestart() {
    setError("");
    setReviewsData(null);
    setIntelligence(null);
    setPulse(null);
    setExplainer(null);
    setMcpPreview(null);
    setMcpResult(null);
    setStep(1);
    setView("intro");
  }

  return (
    <div className="m3-app">
      {renderLeftRail()}

      <main className="m3-workspace">
        {error && (
          <div className="m3-error-banner" role="alert" style={{ marginBottom: 20 }}>
            <span className="material-symbols-outlined" aria-hidden="true">
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        {step === 2 && (
          <Step2Intelligence
            intelligence={intelligence}
            reviewsData={reviewsData}
            loading={loading}
            onBack={() => {
              setError("");
              setView(entryMode);
            }}
            onNext={runStep3}
          />
        )}

        {step === 3 && (
          <Step3Outputs
            pulse={pulse}
            explainer={explainer}
            loading={loading}
            onBack={() => setStep(2)}
            onNext={runStep4Preview}
          />
        )}

        {step === 4 && (
          <Step5McpApproval
            intelligence={intelligence}
            pulse={pulse}
            explainer={explainer}
            mcpPreview={mcpPreview}
            mcpResult={mcpResult}
            setMcpResult={setMcpResult}
            loading={loading}
            setLoading={setLoading}
            setError={setError}
            onBack={() => setStep(3)}
            onRestart={handleRestart}
          />
        )}
      </main>

      <WorkflowProgressModal
        open={Boolean(progressModal)}
        title={progressModal?.title}
        subtitle={progressModal?.subtitle}
        progress={progressModal?.progress}
        steps={progressModal?.steps}
      />
    </div>
  );
}

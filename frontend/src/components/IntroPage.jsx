import React, { useEffect, useState } from "react";
import "../m3-intro.css";

const WORKFLOW_STEPS = [
  {
    id: 1,
    title: "Add reviews",
    description: "Pull recent Play Store & App Store reviews or upload a CSV file.",
  },
  {
    id: 2,
    title: "Find key themes",
    description: "Group top user complaints, praise, and fee questions.",
  },
  {
    id: 3,
    title: "Draft update & fee note",
    description: "Create a weekly team summary with verified fee answers.",
  },
  {
    id: 4,
    title: "Review & share",
    description: "Approve and save directly to Google Docs or Gmail.",
  },
];

export default function IntroPage({ onSelectFetch, onSelectUpload }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return undefined;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % WORKFLOW_STEPS.length);
    }, 2600);
    return () => clearInterval(timer);
  }, [isPaused]);

  const currentStep = WORKFLOW_STEPS[activeIndex];

  return (
    <main className="m3-intro-canvas">
      <div className="m3-intro-container">
        <header className="m3-intro-header">
          <h1 className="m3-intro-title">Groww Weekly Pulse</h1>
          <p className="m3-intro-summary">
            Read customer reviews, spot top issues, and draft your weekly team update in minutes.
          </p>
        </header>

        <section
          className="m3-stepper-card"
          aria-label="4-step workflow overview"
          onMouseLeave={() => setIsPaused(false)}
        >
          <div className="m3-stepper-track" role="tablist" aria-label="Workflow steps">
            {WORKFLOW_STEPS.map((step, idx) => {
              const isActive = idx === activeIndex;
              const isDone = idx < activeIndex;
              return (
                <React.Fragment key={step.id}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Step ${step.id}: ${step.title}`}
                    className={`m3-step-node ${isActive ? "active" : ""} ${isDone ? "done" : ""}`}
                    onMouseEnter={() => {
                      setIsPaused(true);
                      setActiveIndex(idx);
                    }}
                    onClick={() => {
                      setIsPaused(true);
                      setActiveIndex(idx);
                    }}
                  >
                    {isDone ? (
                      <span className="material-symbols-outlined m3-step-check" aria-hidden="true">
                        check
                      </span>
                    ) : (
                      step.id
                    )}
                  </button>

                  {idx < WORKFLOW_STEPS.length - 1 && (
                    <span
                      className={`m3-step-connector ${idx < activeIndex ? "done" : ""}`}
                      aria-hidden="true"
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <div key={currentStep.id} className="m3-step-caption" aria-live="polite">
            <div className="m3-step-overline">
              STEP {currentStep.id} OF {WORKFLOW_STEPS.length}
            </div>
            <div className="m3-step-caption-title">{currentStep.title}</div>
            <div className="m3-step-caption-desc">{currentStep.description}</div>
          </div>
        </section>

        <section className="m3-actions-card" aria-label="Workflow entry points">
          <button
            type="button"
            className="m3-btn m3-btn-filled"
            onClick={onSelectFetch}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              search
            </span>
            <span>Fetch reviews</span>
          </button>

          <button
            type="button"
            className="m3-btn m3-btn-tonal"
            onClick={onSelectUpload}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              upload
            </span>
            <span>Upload reviews</span>
          </button>
        </section>
      </div>
    </main>
  );
}

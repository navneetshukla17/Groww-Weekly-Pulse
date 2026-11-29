import React from "react";

function formatDomain(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const path = u.pathname === "/" ? "" : u.pathname;
    const full = `${host}${path}`;
    return full.length > 52 ? `${full.slice(0, 49)}...` : full;
  } catch {
    return url;
  }
}

function inferPublisher(url, fallbackTitle) {
  const lower = String(url || "").toLowerCase();
  if (lower.includes("groww.in")) return "Groww";
  if (lower.includes("sebi.gov.in")) return "SEBI";
  if (lower.includes("amfiindia.com")) return "AMFI";
  if (fallbackTitle) return fallbackTitle.split(/[:\-—]/)[0].trim();
  try {
    return new URL(url).hostname.replace(/^www\./, "").split(".")[0].toUpperCase();
  } catch {
    return "Source";
  }
}

function normalizeSource(item, metadataList = []) {
  if (typeof item === "string") {
    const match = metadataList.find((m) => m.url === item);
    const publisher = match?.publisher || inferPublisher(item, match?.title);
    const title = match?.title || formatDomain(item);
    return { url: item, publisher, title };
  }
  const url = item?.url || "";
  const publisher = item?.publisher || inferPublisher(url, item?.title);
  const title = item?.title || formatDomain(url);
  return { url, publisher, title };
}

export default function OfficialSourcesList({ sources = [], metadataList = [] }) {
  const normalized = sources
    .map((item) => normalizeSource(item, metadataList))
    .filter((item) => item.url);

  if (normalized.length === 0) return null;

  return (
    <div className="m3-sources-list">
      {normalized.map((src) => {
        const initial = (src.publisher || "S").charAt(0).toUpperCase();
        return (
          <a
            key={src.url}
            href={src.url}
            target="_blank"
            rel="noreferrer"
            className="m3-source-tile"
          >
            <div className="m3-source-tile-left">
              <span className="m3-source-avatar" aria-hidden="true">
                {initial}
              </span>
              <div className="m3-source-tile-text">
                <div className="m3-source-tile-title">{src.title}</div>
                <div className="m3-source-tile-sub">
                  {src.publisher} · {formatDomain(src.url)}
                </div>
              </div>
            </div>
            <span
              className="material-symbols-outlined m3-source-tile-icon"
              aria-hidden="true"
            >
              open_in_new
            </span>
          </a>
        );
      })}
    </div>
  );
}

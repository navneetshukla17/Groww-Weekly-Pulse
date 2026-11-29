import { useEffect, useRef, useState } from "react";

export default function useStickyTabs() {
  const sentinelRef = useRef(null);
  const [isStuck, setIsStuck] = useState(false);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return undefined;

    const isMobile = window.innerWidth <= 1040;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsStuck(!entry.isIntersecting);
      },
      {
        threshold: 0,
        rootMargin: isMobile ? "-48px 0px 0px 0px" : "0px",
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { sentinelRef, isStuck };
}

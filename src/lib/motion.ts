import { useEffect } from "react";

/**
 * Scroll motion: sections, cards and rows fade and rise as they enter the screen (staggered),
 * and stat numbers count up once. New content (data loading in later) is picked up automatically.
 * Does nothing when the person asked their device to reduce motion.
 */
const REVEAL = [
  ".hero > *", ".section-h", ".strip .s", ".cards > *", ".rank > *", ".tile", ".panel",
  ".callout", ".stepsx > *", ".cta", ".daily", ".hand", ".vis", ".facts > *", ".errbox", "table tbody tr",
].map((s) => "main " + s).join(",");
const COUNT = ".strip b, .num b, .side .big, .cc .foot b, .tile .big";
const EASE = (t: number) => 1 - Math.pow(1 - t, 3);

function countUp(el: HTMLElement) {
  if (el.dataset.counted) return;
  el.dataset.counted = "1";
  const text = el.textContent ?? "";
  const m = text.trim().match(/^([\d,]+)(%?)$/);
  if (!m) return;
  const target = Number(m[1].replace(/,/g, ""));
  if (!target || target < 2) return;
  const commas = m[1].includes(",");
  const fmt = (v: number) => (commas ? v.toLocaleString("en-US") : String(v)) + m[2];
  const dur = Math.min(1200, 500 + target * 2);
  const t0 = performance.now();
  const step = (now: number) => {
    if (!el.isConnected) return;
    const p = Math.min(1, (now - t0) / dur);
    el.textContent = p < 1 ? fmt(Math.round(target * EASE(p))) : text;
    if (p < 1) requestAnimationFrame(step);
  };
  el.textContent = fmt(0);
  requestAnimationFrame(step);
}

export function useScrollMotion(routeKey: string) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const main = document.querySelector("main");
    if (!main) return;
    let batch = 0;
    let batchTimer = 0;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          io.unobserve(el);
          el.style.transitionDelay = `${Math.min(batch, 6) * 70}ms`;
          batch++;
          requestAnimationFrame(() => el.classList.add("rv-on"));
          el.querySelectorAll<HTMLElement>(COUNT).forEach(countUp);
          if (el.matches(COUNT)) countUp(el);
        }
        clearTimeout(batchTimer);
        batchTimer = window.setTimeout(() => (batch = 0), 120);
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    const scan = () => {
      main.querySelectorAll<HTMLElement>(REVEAL).forEach((el) => {
        if (el.dataset.rv) return;
        el.dataset.rv = "1";
        el.classList.add("rv");
        io.observe(el);
      });
    };
    scan();
    let pending = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(scan);
    });
    mo.observe(main, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      // Unmark what never revealed so the next run observes it again (StrictMode re-runs effects; same-layout route changes).
      main.querySelectorAll<HTMLElement>("[data-rv]:not(.rv-on)").forEach((el) => {
        delete el.dataset.rv;
        el.classList.remove("rv");
      });
      cancelAnimationFrame(pending);
      clearTimeout(batchTimer);
    };
  }, [routeKey]);
}

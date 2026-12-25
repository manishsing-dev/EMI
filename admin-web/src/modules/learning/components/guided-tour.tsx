import { useEffect, useState } from "react";
import { X, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import type { TourStep } from "../lib/learning-data";

export function GuidedTour({
  title,
  steps,
  active,
  onClose,
}: {
  title: string;
  steps: TourStep[];
  active: boolean;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!active) {
      setIndex(0);
      setRect(null);
      return;
    }
    const step = steps[index];
    if (!step) return;
    const findAndScroll = () => {
      const el = document.querySelector(step.target) as HTMLElement | null;
      if (!el) {
        setRect(null);
        return;
      }
      el.scrollIntoView({ behavior: "auto", block: "nearest", inline: "nearest" });
      setRect(el.getBoundingClientRect());
    };
    findAndScroll();
    const timer = window.setTimeout(findAndScroll, 80);
    window.addEventListener("resize", findAndScroll);
    window.addEventListener("scroll", findAndScroll, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", findAndScroll);
      window.removeEventListener("scroll", findAndScroll, true);
    };
  }, [active, index, steps]);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") setIndex((i) => Math.min(steps.length - 1, i + 1));
      else if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, steps.length, onClose]);

  if (!active || !steps[index]) return null;
  const step = steps[index];
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const cardWidth = Math.min(340, vw - 24);
  const topPos = rect
    ? rect.bottom + 12 + 190 < vh
      ? rect.bottom + 12
      : Math.max(16, rect.top - 196)
    : Math.max(80, vh / 2 - 90);
  const leftPos = rect
    ? Math.max(12, Math.min(vw - cardWidth - 12, rect.left))
    : Math.max(12, (vw - cardWidth) / 2);

  return (
    <div className="tour-layer" role="dialog" aria-modal="true" aria-label={title}>
      <div className="tour-backdrop" onClick={onClose} />
      {rect && (
        <div
          className="tour-spotlight"
          style={{
            top: Math.max(0, rect.top - 5),
            left: Math.max(0, rect.left - 5),
            width: rect.width + 10,
            height: rect.height + 10,
          }}
        />
      )}
      <div
        className="tour-popover"
        style={{ top: topPos, left: leftPos, width: cardWidth }}
      >
        <div className="tour-head">
          <small>
            {title} · {index + 1}/{steps.length}
          </small>
          <button type="button" aria-label="Exit tutorial" onClick={onClose}>
            <X />
          </button>
        </div>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <div className="tour-actions">
          <button type="button" className="tour-link" onClick={() => setIndex(0)} title="Restart tour">
            <RotateCcw /> Restart
          </button>
          <div className="tour-nav">
            <button
              type="button"
              className="outline"
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft /> Prev
            </button>
            {index < steps.length - 1 ? (
              <button
                type="button"
                className="primary"
                onClick={() => setIndex((i) => Math.min(steps.length - 1, i + 1))}
              >
                Next <ChevronRight />
              </button>
            ) : (
              <button type="button" className="primary" onClick={onClose}>
                Finish
              </button>
            )}
          </div>
        </div>
        <button type="button" className="tour-skip" onClick={onClose}>
          Skip tutorial
        </button>
      </div>
    </div>
  );
}

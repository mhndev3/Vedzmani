"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function CarouselTrack({
  children,
  itemCount,
  ariaLabel = "جدیدترین محصولات",
  resumeAfterInteractionIdle = false,
  interactionResumeDelayMs = 6000,
}: {
  children: ReactNode;
  itemCount: number;
  ariaLabel?: string;
  resumeAfterInteractionIdle?: boolean;
  interactionResumeDelayMs?: number;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function scroll(direction: "previous" | "next") {
    const element = viewport.current;
    if (!element) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const distance = Math.max(220, Math.round(element.clientWidth * 0.82));
    element.scrollBy({
      left: direction === "next" ? -distance : distance,
      behavior: reducedMotion ? "auto" : "smooth",
    });
    pauseAndResumeAfterInteraction();
  }

  function pauseUntilInteractionEnds() {
    paused.current = true;
    lastFrame.current = 0;
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = null;
  }

  function pauseAndResumeAfterInteraction() {
    paused.current = true;
    lastFrame.current = 0;
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => {
      resumeTimer.current = null;
      paused.current = false;
      lastFrame.current = 0;
    }, interactionResumeDelayMs);
  }

  const paused = useRef(false);
  const lastFrame = useRef(0);
  const autoDirection = useRef(-1);

  useEffect(() => {
    const element = viewport.current;
    if (!element || itemCount < 2) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduceMotion.matches) return;

    let frame = 0;
    let visible = false;
    const desktopViewport = window.matchMedia("(min-width: 768px)");

    const stopAnimation = () => {
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      lastFrame.current = 0;
    };

    const animate = (now: number) => {
      if (!paused.current && visible && document.visibilityState === "visible") {
        const delta = lastFrame.current ? Math.min(now - lastFrame.current, 50) : 0;
        const maxScroll = element.scrollWidth - element.clientWidth;

        if (delta > 0 && maxScroll > 2) {
          // Keep mobile at 50px/s; use 100px/s on desktop.
          // Move the real, clickable cards back and forth. Never create inert clones
          // or jump to an out-of-range scrollLeft value in RTL mode.
          const distance = delta * (desktopViewport.matches ? 0.1 : 0.05);
          const next = element.scrollLeft + distance * autoDirection.current;
          if (next <= -maxScroll) {
            element.scrollLeft = -maxScroll;
            autoDirection.current = 1;
          } else if (next >= 0) {
            element.scrollLeft = 0;
            autoDirection.current = -1;
          } else {
            element.scrollLeft = next;
          }
        }
      }

      lastFrame.current = now;
      frame = window.requestAnimationFrame(animate);
    };

    const startAnimation = () => {
      if (!frame && visible && document.visibilityState === "visible") {
        lastFrame.current = 0;
        frame = window.requestAnimationFrame(animate);
      }
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) startAnimation();
      else stopAnimation();
    }, { threshold: 0.05 });
    observer.observe(element);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") startAnimation();
      else stopAnimation();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      stopAnimation();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer.disconnect();
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    };
  }, [itemCount]);


  return (
    <>
      <div className="mb-3 flex justify-end gap-2">
        <button
          type="button"
          onClick={() => scroll("previous")}
          disabled={itemCount < 2}
          aria-label="محصولات قبلی"
          className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-card shadow-sm transition hover:border-primary/40 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none">
            <path d="m9.5 5 7 7-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => scroll("next")}
          disabled={itemCount < 2}
          aria-label="محصولات بعدی"
          className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-card shadow-sm transition hover:border-primary/40 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none">
            <path d="m14.5 5-7 7 7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div
        className="relative w-full min-w-0 max-w-full overflow-x-hidden [contain:paint]"
        onMouseEnter={resumeAfterInteractionIdle ? pauseAndResumeAfterInteraction : pauseUntilInteractionEnds}
        onMouseMove={resumeAfterInteractionIdle ? pauseAndResumeAfterInteraction : undefined}
        onMouseLeave={pauseAndResumeAfterInteraction}
        onTouchStart={resumeAfterInteractionIdle ? pauseAndResumeAfterInteraction : pauseUntilInteractionEnds}
        onTouchMove={resumeAfterInteractionIdle ? pauseAndResumeAfterInteraction : undefined}
        onTouchEnd={pauseAndResumeAfterInteraction}
        onTouchCancel={pauseAndResumeAfterInteraction}
        onFocusCapture={resumeAfterInteractionIdle ? pauseAndResumeAfterInteraction : pauseUntilInteractionEnds}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            pauseAndResumeAfterInteraction();
          }
        }}
      >
        <div
          ref={viewport}
          dir="rtl"
          aria-label={ariaLabel}
          className="w-full min-w-0 max-w-full overflow-x-auto overflow-y-hidden overscroll-x-contain scroll-px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <ul className="flex w-full min-w-0 snap-x snap-mandatory gap-3 pb-3 sm:gap-4">
            {children}
          </ul>
        </div>
      </div>
    </>
  );
}

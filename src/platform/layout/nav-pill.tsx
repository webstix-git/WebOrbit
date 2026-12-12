import { useLocation } from "react-router-dom";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Side-menu highlight that slides to the current link instead of jumping (MWF kit dashboard).
 * It measures the link with aria-current="page" after each navigation, and starts moving on pointer-down,
 * before the next page has loaded, so the motion is never held up by the page swap.
 * Look: .ui-nav-pill in src/index.css and the brand theme; links sit above it (z-index 1).
 */
export function NavPill({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const [pos, setPos] = useState<{ y: number; x: number; w: number; h: number } | null>(null);
  const [animate, setAnimate] = useState(false);

  const moveTo = (el: Element | null) => {
    if (!(el instanceof HTMLElement)) return setPos(null);
    setPos({ y: el.offsetTop, x: el.offsetLeft, w: el.offsetWidth, h: el.offsetHeight });
  };

  // Measure the current link after each navigation (pathname is the trigger, not read inside).
  useLayoutEffect(() => {
    const el = box.current?.querySelector('.ui-nav-link[aria-current="page"]');
    setPos(
      el instanceof HTMLElement ? { y: el.offsetTop, x: el.offsetLeft, w: el.offsetWidth, h: el.offsetHeight } : null,
    );
    // eslint-disable-next-line react/exhaustive-effect-dependencies -- re-measure when the route changes
  }, [pathname]);
  // The first placement does not slide in from the top; later ones do.
  useLayoutEffect(() => {
    const t = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(t);
  }, []);

  return (
    <div
      ref={box}
      className={className}
      style={{ position: "relative" }}
      data-pill={pos ? "" : undefined}
      onPointerDown={(e) => {
        const link = (e.target as Element).closest(".ui-nav-link");
        if (link && e.button === 0) moveTo(link);
      }}
    >
      {pos && (
        <span
          aria-hidden
          className="ui-nav-pill"
          style={{
            position: "absolute",
            left: pos.x,
            top: 0,
            width: pos.w,
            height: pos.h,
            transform: `translateY(${pos.y}px)`,
            transition: animate ? undefined : "none",
          }}
        />
      )}
      {children}
    </div>
  );
}

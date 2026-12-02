import type React from "react";

/** Pointer handler that feeds --mx/--my to a `.spotlight` element (cursor-following glow). */
export function spotlightHandlers() {
  return {
    onPointerMove(e: React.PointerEvent<HTMLElement>) {
      const r = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
      e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
    },
  };
}

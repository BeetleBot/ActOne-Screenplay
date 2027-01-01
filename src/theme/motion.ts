// Numeric timings are required by MUI's transition lifecycle.
export const motion = {
  duration: { instant: 40, fast: 60, normal: 80, smooth: 120, cinematic: 160 },
  easing: {
    glide: "cubic-bezier(0.22, 1, 0.36, 1)",
    flow: "cubic-bezier(0.65, 0, 0.35, 1)",
    release: "cubic-bezier(0.4, 0, 1, 1)",
    tactile: "cubic-bezier(0.2, 0, 0, 1)",
  },
} as const;

export const surfaceTiming = {
  enter: motion.duration.smooth,
  exit: motion.duration.normal,
};

export const popoverTiming = {
  enter: motion.duration.normal,
  exit: motion.duration.fast,
};

export const focusTransition =
  "height var(--duration-cinematic) var(--ease-flow), min-height var(--duration-cinematic) var(--ease-flow), width var(--duration-cinematic) var(--ease-flow), min-width var(--duration-cinematic) var(--ease-flow), max-width var(--duration-cinematic) var(--ease-flow), opacity var(--duration-normal) var(--ease-glide)";

/** Native scroll requests must honor the same system preference as CSS. */
export function motionScrollBehavior(): ScrollBehavior {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

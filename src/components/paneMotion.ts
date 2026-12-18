const easing = "var(--pane-duration, var(--duration-smooth)) var(--ease-glide)";

export const paneTransition = `width ${easing}, min-width ${easing}, max-width ${easing}, opacity var(--duration-normal) var(--ease-glide)`;
export const paneHandleTransition = `width ${easing}, opacity var(--duration-normal) var(--ease-glide), background-color var(--duration-fast) var(--ease-glide)`;
export const reducedPaneMotion = { "@media (prefers-reduced-motion: reduce)": { transition: "none" } };

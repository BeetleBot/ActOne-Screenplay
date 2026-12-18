import { useEffect, useState } from "react";
import { motion } from "../theme/motion";

/** Keep a closing surface mounted until its visual exit completes. */
export function useMotionPresence(open: boolean, exitMs: number = motion.duration.normal): boolean {
  const [present, setPresent] = useState(open);
  useEffect(() => {
    if (open) {
      setPresent(true);
      return;
    }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setPresent(false);
      return;
    }
    const timeout = window.setTimeout(() => setPresent(false), exitMs);
    return () => window.clearTimeout(timeout);
  }, [open, exitMs]);
  return open || present;
}

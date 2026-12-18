import { forwardRef, useEffect, useRef } from "react";
import Fade, { type FadeProps } from "@mui/material/Fade";

/** Preserve normal dismissal transitions, but release keyboard-dismissed surfaces immediately. */
export const MotionFade = forwardRef<unknown, FadeProps>(function MotionFade(props, ref) {
  const escape = useRef(false);
  useEffect(() => {
    if (!props.in) return;
    escape.current = false;
    let frame = 0;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      escape.current = true;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { escape.current = false; });
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      cancelAnimationFrame(frame);
    };
  }, [props.in]);
  return <Fade {...props} ref={ref} timeout={!props.in && escape.current ? 0 : props.timeout} />;
});

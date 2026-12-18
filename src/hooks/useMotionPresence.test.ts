import { act, renderHook } from "@testing-library/react";
import { useMotionPresence } from "./useMotionPresence";

describe("useMotionPresence", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("retains an exiting surface and cancels teardown when reopened", () => {
    const { result, rerender } = renderHook(({ open }) => useMotionPresence(open), { initialProps: { open: true } });
    rerender({ open: false });
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(100));
    rerender({ open: true });
    act(() => vi.advanceTimersByTime(200));
    expect(result.current).toBe(true);
    rerender({ open: false });
    act(() => vi.advanceTimersByTime(180));
    expect(result.current).toBe(false);
  });
});

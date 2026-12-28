import { expect, it, vi } from "vitest";
import * as Sentry from "@sentry/react";
import { captureExceptionToSentry, captureMessageToSentry, initSentry } from "./sentry";

vi.mock("@sentry/react", () => ({
  init: vi.fn(),
  withScope: vi.fn((callback) => callback({ setLevel: vi.fn(), setExtras: vi.fn() })),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

it("leaves global error capture to ActOne and preserves unrelated SDK integrations", () => {
  initSentry();
  const config = vi.mocked(Sentry.init).mock.calls[0][0]!;
  const integrations = config.integrations;
  if (typeof integrations !== "function") throw new Error("Missing integration filter");
  expect(integrations([{ name: "BrowserApiErrors" }, { name: "GlobalHandlers" }, { name: "Dedupe" }])).toEqual([
    { name: "Dedupe" },
  ]);
  expect(config.sendDefaultPii).toBe(false);
});

it("initializes once and sends exceptions and messages through the same SDK instance", () => {
  const error = new Error("Startup capture");
  captureExceptionToSentry(error, { component: "startup" });
  captureMessageToSentry("Pending panic", "fatal");
  initSentry();
  expect(Sentry.init).toHaveBeenCalledOnce();
  expect(Sentry.captureException).toHaveBeenCalledWith(error);
  expect(Sentry.captureMessage).toHaveBeenCalledWith("Pending panic");
});

import { expect, it, vi } from "vitest";
import * as Sentry from "@sentry/react";
import { initSentry } from "./sentry";

vi.mock("@sentry/react", () => ({ init: vi.fn() }));

it("leaves global error capture to ActOne and preserves unrelated SDK integrations", () => {
  initSentry();
  const config = vi.mocked(Sentry.init).mock.calls[0][0]!;
  const integrations = config.integrations;
  if (typeof integrations !== "function") throw new Error("Missing integration filter");
  expect(integrations([{ name: "BrowserApiErrors" }, { name: "GlobalHandlers" }, { name: "Dedupe" }]))
    .toEqual([{ name: "Dedupe" }]);
  expect(config.sendDefaultPii).toBe(false);
});

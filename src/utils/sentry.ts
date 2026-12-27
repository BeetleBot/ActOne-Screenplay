import * as Sentry from "@sentry/react";
import { getAppVersion } from "./errorReport";

const SENTRY_DSN = "https://7696788a5ffe5ad8624d5af614fd353d@o4512086681518080.ingest.us.sentry.io/4512086700261376";

let initialized = false;

export function initSentry(): void {
  if (initialized) return;
  Sentry.init({
    dsn: SENTRY_DSN,
    release: `actone@${getAppVersion()}`,
    environment: import.meta.env?.MODE || "production",
    sendDefaultPii: false,
    // main.tsx owns window errors and rejections, including event callbacks.
    integrations: defaults => defaults.filter(integration =>
      integration.name !== "GlobalHandlers" && integration.name !== "BrowserApiErrors"
    ),
    beforeSend(event) {
      if (import.meta.env?.DEV) {
        return null;
      }
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        delete event.request.headers;
      }
      if (event.user) {
        delete event.user.ip_address;
        delete event.user.username;
        delete event.user.email;
      }
      return event;
    },
  });
  initialized = true;
}

export function captureExceptionToSentry(err: unknown, extra?: Record<string, unknown>, level: Sentry.SeverityLevel = "error"): void {
  initSentry();
  Sentry.withScope((scope) => {
    scope.setLevel(level);
    if (extra) {
      scope.setExtras(extra);
    }
    Sentry.captureException(err);
  });
}

export function captureMessageToSentry(message: string, level: Sentry.SeverityLevel = "error", extra?: Record<string, unknown>): void {
  initSentry();
  Sentry.withScope((scope) => {
    scope.setLevel(level);
    if (extra) {
      scope.setExtras(extra);
    }
    Sentry.captureMessage(message);
  });
}

export async function sendBugReportFeedback(params: {
  message: string;
  name?: string;
  email?: string;
}): Promise<string> {
  initSentry();
  const eventId = Sentry.captureFeedback({
    message: params.message,
    name: params.name,
    email: params.email,
  });

  await Sentry.flush(3000);
  return eventId;
}

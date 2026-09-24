import { describe, expect, it } from "vitest";
import { MAX_SCHEDULED_EMAIL_ATTEMPTS, nextScheduledEmailAttempt } from "./email-retry";

describe("tentativas de e-mail agendado", () => {
  it("usa retentativa progressiva e limitada", () => {
    const now = new Date("2026-09-24T12:00:00.000Z");
    expect(nextScheduledEmailAttempt(0, now)).toMatchObject({ attemptCount: 1, terminal: false });
    expect(nextScheduledEmailAttempt(0, now).nextAttemptAt?.toISOString()).toBe("2026-09-24T12:02:00.000Z");
    expect(nextScheduledEmailAttempt(4, now)).toEqual({ attemptCount: MAX_SCHEDULED_EMAIL_ATTEMPTS, terminal: true, nextAttemptAt: null });
  });
});

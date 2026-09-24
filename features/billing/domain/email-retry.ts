export const MAX_SCHEDULED_EMAIL_ATTEMPTS = 5;

export function nextScheduledEmailAttempt(attemptsAlreadyMade: number, now = new Date()) {
  const attemptCount = attemptsAlreadyMade + 1;
  const terminal = attemptCount >= MAX_SCHEDULED_EMAIL_ATTEMPTS;
  const delayMinutes = Math.min(60, 2 ** attemptCount);
  return { attemptCount, terminal, nextAttemptAt: terminal ? null : new Date(now.getTime() + delayMinutes * 60_000) };
}

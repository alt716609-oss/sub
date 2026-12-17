export const DEPOSIT_MAIL_TIMER_SECONDS = 75; // 1 minute 15 seconds
export const DEPOSIT_CHECKING_SECONDS = 20; // 20 seconds

export function formatCountdownClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Done button stays LOCKED while the 1:15 mail timer is still counting down (> 0)
 * and unlocks once the timer finishes (=== 0) and no submission is in flight.
 */
export function canClickDepositDone(secondsRemaining: number, isSubmitting: boolean): boolean {
  return !isSubmitting && Number.isFinite(secondsRemaining) && secondsRemaining <= 0;
}

export function computeMailTimerProgressPercent(
  secondsRemaining: number,
  totalSeconds = DEPOSIT_MAIL_TIMER_SECONDS
): number {
  if (totalSeconds <= 0) return 100;
  const clamped = Math.min(totalSeconds, Math.max(0, secondsRemaining));
  return Math.round(((totalSeconds - clamped) / totalSeconds) * 100);
}

export function computeCheckingProgressPercent(
  secondsRemaining: number,
  totalSeconds = DEPOSIT_CHECKING_SECONDS
): number {
  if (totalSeconds <= 0) return 100;
  const clamped = Math.min(totalSeconds, Math.max(0, secondsRemaining));
  return Math.round(((totalSeconds - clamped) / totalSeconds) * 100);
}

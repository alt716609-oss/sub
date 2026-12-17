import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canClickDepositDone,
  computeCheckingProgressPercent,
  DEPOSIT_CHECKING_SECONDS,
  DEPOSIT_MAIL_TIMER_SECONDS,
  formatCountdownClock,
} from './depositTimer';

describe('depositTimer pure countdown helpers', () => {
  it('configures exact 1m 15s mail timer and 20s checking timer', () => {
    assert.equal(DEPOSIT_MAIL_TIMER_SECONDS, 75);
    assert.equal(DEPOSIT_CHECKING_SECONDS, 20);
  });

  it('formats countdown clocks cleanly across boundaries', () => {
    assert.equal(formatCountdownClock(75), '01:15');
    assert.equal(formatCountdownClock(60), '01:00');
    assert.equal(formatCountdownClock(59), '00:59');
    assert.equal(formatCountdownClock(5), '00:05');
    assert.equal(formatCountdownClock(0), '00:00');
    assert.equal(formatCountdownClock(-12), '00:00');
    assert.equal(formatCountdownClock(Number.NaN), '00:00');
  });

  it('locks the Done button once the 1:15 timer hits 0 or while submitting', () => {
    assert.equal(canClickDepositDone(75, false), true);
    assert.equal(canClickDepositDone(1, false), true);
    assert.equal(canClickDepositDone(0, false), false);
    assert.equal(canClickDepositDone(-5, false), false);
    assert.equal(canClickDepositDone(42, true), false);
  });

  it('computes checking progress bar percentage from 0% to 100%', () => {
    assert.equal(computeCheckingProgressPercent(20), 0);
    assert.equal(computeCheckingProgressPercent(10), 50);
    assert.equal(computeCheckingProgressPercent(5), 75);
    assert.equal(computeCheckingProgressPercent(0), 100);
    assert.equal(computeCheckingProgressPercent(-2), 100);
    assert.equal(computeCheckingProgressPercent(25), 0);
  });
});

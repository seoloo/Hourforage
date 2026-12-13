import { describe, expect, it } from 'vitest';
import { clampTargetMinutes, isValidTargetMinutes, settleGoalDay, targetOptions } from '../src';

describe('daily targets', () => {
  it('accepts 10-minute steps from 10 minutes to 12 hours', () => {
    expect(isValidTargetMinutes(10)).toBe(true);
    expect(isValidTargetMinutes(20)).toBe(true);
    expect(isValidTargetMinutes(80)).toBe(true);
    expect(isValidTargetMinutes(720)).toBe(true);
    expect(isValidTargetMinutes(0)).toBe(false);
    expect(isValidTargetMinutes(25)).toBe(false);
    expect(isValidTargetMinutes(730)).toBe(false);
    expect(isValidTargetMinutes(20.5)).toBe(false);
  });

  it('lists every step', () => {
    const all = targetOptions();
    expect(all[0]).toBe(10);
    expect(all[1]).toBe(20);
    expect(all.at(-1)).toBe(720);
    expect(all).toHaveLength(72);
  });

  it('snaps typed numbers to the nearest valid target', () => {
    expect(clampTargetMinutes(24)).toBe(20);
    expect(clampTargetMinutes(25)).toBe(30);
    expect(clampTargetMinutes(0)).toBe(10);
    expect(clampTargetMinutes(9999)).toBe(720);
    expect(clampTargetMinutes(Number.NaN)).toBe(10);
  });

  it('charges a short target one missed block when failed', () => {
    expect(settleGoalDay({ targetMinutes: 20, studiedMinutes: 0, streak: 0, maxHp: 100 }).hpDelta).toBe(-25);
    expect(settleGoalDay({ targetMinutes: 40, studiedMinutes: 10, streak: 0, maxHp: 100 }).hpDelta).toBe(-25);
  });
});

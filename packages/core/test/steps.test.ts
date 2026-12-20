import { describe, expect, it } from 'vitest';
import { clampTargetSteps, isValidTargetMinutes, minutesToSteps, stepsToMinutes } from '../src';

describe('step goals', () => {
  it('counts 100 steps as one minute, rounding down', () => {
    expect(stepsToMinutes(8000)).toBe(80);
    expect(stepsToMinutes(8043)).toBe(80);
    expect(stepsToMinutes(99)).toBe(0);
    expect(minutesToSteps(80)).toBe(8000);
  });

  it('snaps step targets to 1,000-step stages the server accepts', () => {
    expect(clampTargetSteps(8000)).toBe(8000);
    expect(clampTargetSteps(8400)).toBe(8000);
    expect(clampTargetSteps(8600)).toBe(9000);
    expect(clampTargetSteps(100)).toBe(1000);
    expect(clampTargetSteps(999999)).toBe(72000);
    expect(isValidTargetMinutes(stepsToMinutes(clampTargetSteps(12345)))).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { clampTargetKm, clampTargetSteps, isValidTargetMinutes, kmToMinutes, minutesToKm, minutesToSteps, stepsToMinutes } from '../src';

describe('exercise goals', () => {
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

  it('counts 1 km as ten minutes and snaps to whole km', () => {
    expect(kmToMinutes(10)).toBe(100);
    expect(minutesToKm(42)).toBe(4.2);
    expect(clampTargetKm(10)).toBe(10);
    expect(clampTargetKm(10.4)).toBe(10);
    expect(clampTargetKm(0)).toBe(1);
    expect(clampTargetKm(500)).toBe(72);
  });
});

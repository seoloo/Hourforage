import { BALANCE as B } from './balance';

/** Daily targets are whole 10-minute steps between the configured min and max. */
export function isValidTargetMinutes(minutes: number): boolean {
  return (
    Number.isInteger(minutes) &&
    minutes >= B.minTargetMinutes &&
    minutes <= B.maxTargetMinutes &&
    minutes % B.targetStepMinutes === 0
  );
}

export function targetOptions(): number[] {
  const out: number[] = [];
  for (let m = B.minTargetMinutes; m <= B.maxTargetMinutes; m += B.targetStepMinutes) out.push(m);
  return out;
}

/** Nearest valid target to any number typed in: rounded to the step, clamped to min..max. */
export function clampTargetMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return B.minTargetMinutes;
  const stepped = Math.round(minutes / B.targetStepMinutes) * B.targetStepMinutes;
  return Math.min(B.maxTargetMinutes, Math.max(B.minTargetMinutes, stepped));
}

/** Whole 30-minute blocks in `minutes` (overtime, missed time). */
export function blocksFor(minutes: number): number {
  return Math.floor(minutes / B.studyBlockMinutes);
}

/** Exercise goals keep their promise as minute-equivalents: 8,000 steps = 80 minutes. */
export function stepsToMinutes(steps: number): number {
  return Math.floor(steps / B.stepsPerMinute);
}

export function minutesToSteps(minutes: number): number {
  return minutes * B.stepsPerMinute;
}

/** Nearest valid step target (1,000-step stages, 1,000 .. 72,000) to any number typed in. */
export function clampTargetSteps(steps: number): number {
  return minutesToSteps(clampTargetMinutes(steps / B.stepsPerMinute));
}

/** Running goals: 1 km = 10 minute-equivalents. */
export function kmToMinutes(km: number): number {
  return Math.round((km * 1000) / B.runMetersPerMinute);
}

export function minutesToKm(minutes: number): number {
  return (minutes * B.runMetersPerMinute) / 1000;
}

/** Nearest valid weekly distance (whole km, 1 .. 72) to any number typed in. */
export function clampTargetKm(km: number): number {
  return minutesToKm(clampTargetMinutes(kmToMinutes(km)));
}

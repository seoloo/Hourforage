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

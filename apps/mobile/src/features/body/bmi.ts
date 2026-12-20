import { BALANCE } from '@rpg/core';

export function bmi(kg: number, heightCm: number): number {
  const m = heightCm / 100;
  return kg / (m * m);
}

/** Weight range of a normal BMI for this height. */
export function normalRange(heightCm: number): { min: number; max: number } {
  const m2 = (heightCm / 100) ** 2;
  return { min: BALANCE.bmiNormalMin * m2, max: BALANCE.bmiNormalMax * m2 };
}

export function bmiLabel(value: number): string {
  if (value < BALANCE.bmiNormalMin) return '저체중';
  if (value < BALANCE.bmiNormalMax) return '정상';
  if (value < 25) return '과체중';
  return '비만';
}

import { describe, expect, it } from 'vitest';
import {
  bossPlanAppliesToday,
  bossRewardXp,
  canChangeBossPlan,
  isBossEnraged,
  openBossRewardXp,
  planRewardXp,
} from '../src/boss';

describe('bossRewardXp', () => {
  it('pays 300 + 10 per planned hour, capped at 3000', () => {
    expect(bossRewardXp(10 * 60)).toBe(400);
    expect(bossRewardXp(100 * 60)).toBe(1300);
    expect(bossRewardXp(1000 * 60)).toBe(3000);
  });
});

describe('bossPlanAppliesToday', () => {
  const current = { deadline: '2027-01-10', totalMinutes: 6000 };
  it('applies the first plan today', () => {
    expect(bossPlanAppliesToday(null, current)).toBe(true);
  });
  it('applies harder plans today', () => {
    expect(bossPlanAppliesToday(current, { deadline: '2027-01-10', totalMinutes: 7200 })).toBe(true);
    expect(bossPlanAppliesToday(current, { deadline: '2027-01-05', totalMinutes: 6000 })).toBe(true);
  });
  it('delays easier plans to tomorrow', () => {
    expect(bossPlanAppliesToday(current, { deadline: '2027-01-10', totalMinutes: 3000 })).toBe(false);
    expect(bossPlanAppliesToday(current, { deadline: '2027-02-01', totalMinutes: 9000 })).toBe(false);
  });
});

describe('isBossEnraged', () => {
  const plan = { deadline: '2026-12-30', totalMinutes: 100 * 60 };
  it('stays calm more than 7 days out, even when behind', () => {
    expect(isBossEnraged({ startedOn: '2026-12-01', today: '2026-12-20', plan, damageMinutes: 0 })).toBe(false);
  });
  it('rages within 7 days when behind pace', () => {
    expect(isBossEnraged({ startedOn: '2026-12-01', today: '2026-12-25', plan, damageMinutes: 60 * 60 })).toBe(true);
  });
  it('stays calm within 7 days when on pace', () => {
    expect(isBossEnraged({ startedOn: '2026-12-01', today: '2026-12-25', plan, damageMinutes: 90 * 60 })).toBe(false);
  });
});

describe('open boss (no exam date)', () => {
  const open = { deadline: null, totalMinutes: 6000 };
  it('pays half: 150 + 5 per planned hour, capped at 1500', () => {
    expect(openBossRewardXp(10 * 60)).toBe(200);
    expect(openBossRewardXp(100 * 60)).toBe(650);
    expect(openBossRewardXp(1000 * 60)).toBe(1500);
    expect(planRewardXp(open)).toBe(650);
    expect(planRewardXp({ deadline: '2027-01-10', totalMinutes: 6000 })).toBe(1300);
  });
  it('more hours or an added exam date applies today, fewer hours tomorrow', () => {
    expect(bossPlanAppliesToday(open, { deadline: null, totalMinutes: 7200 })).toBe(true);
    expect(bossPlanAppliesToday(open, { deadline: '2027-01-10', totalMinutes: 6000 })).toBe(true);
    expect(bossPlanAppliesToday(open, { deadline: null, totalMinutes: 3000 })).toBe(false);
  });
  it('an exam boss keeps its exam date', () => {
    expect(canChangeBossPlan({ deadline: '2027-01-10', totalMinutes: 6000 }, open)).toBe(false);
    expect(canChangeBossPlan(open, { deadline: '2027-01-10', totalMinutes: 6000 })).toBe(true);
  });
  it('never rages', () => {
    expect(isBossEnraged({ startedOn: '2026-12-01', today: '2026-12-25', plan: open, damageMinutes: 0 })).toBe(false);
  });
});

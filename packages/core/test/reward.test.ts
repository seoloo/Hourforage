import { describe, expect, it } from 'vitest';
import { chargedMinutes, comboBonusXp, commitmentXp, distractionDamage, settleDay, settleGoalDay, successHpRegen } from '../src';

describe('commitmentXp', () => {
  it('pays more per block for bigger commitments', () => {
    expect(commitmentXp(30, 0)).toBe(100);
    expect(commitmentXp(60, 0)).toBe(220);
    expect(commitmentXp(90, 0)).toBe(360);
    expect(commitmentXp(120, 0)).toBe(520);
  });

  it('counts targets off the 30-minute grid as fractional blocks', () => {
    expect(commitmentXp(10, 0)).toBe(31);
    expect(commitmentXp(20, 0)).toBe(64);
    expect(commitmentXp(40, 0)).toBe(138);
    expect(commitmentXp(80, 0)).toBe(311);
  });

  it('applies a capped streak bonus', () => {
    expect(commitmentXp(30, 5)).toBe(110);
    expect(commitmentXp(30, 100)).toBe(130);
  });
});

describe('settleGoalDay', () => {
  it('rewards success and overtime', () => {
    const r = settleGoalDay({ targetMinutes: 60, studiedMinutes: 125, streak: 0, maxHp: 100 });
    expect(r.success).toBe(true);
    expect(r.overtimeBlocks).toBe(2);
    expect(r.xpDelta).toBe(220 + 2 * 50);
    expect(r.hpDelta).toBe(10);
  });

  it('pays every overtime block, past the old 8-block cap', () => {
    const r = settleGoalDay({ targetMinutes: 60, studiedMinutes: 60 + 6 * 60, streak: 0, maxHp: 100 });
    expect(r.overtimeBlocks).toBe(12);
    expect(r.xpDelta).toBe(220 + 12 * 50);
  });

  it('gives no partial credit and damages per missed block', () => {
    const r = settleGoalDay({ targetMinutes: 120, studiedMinutes: 100, streak: 3, maxHp: 100 });
    expect(r.success).toBe(false);
    expect(r.xpDelta).toBe(0);
    expect(r.missedBlocks).toBe(1);
    expect(r.hpDelta).toBe(-25);
  });

  it('hits hardest when nothing was done', () => {
    const r = settleGoalDay({ targetMinutes: 120, studiedMinutes: 0, streak: 0, maxHp: 100 });
    // -(10 + 15 * 4) = -70, capped at 30% of max HP
    expect(r.hpDelta).toBe(-30);
  });
});

describe('successHpRegen', () => {
  it('heals 10% of max HP, rounded up', () => {
    expect(successHpRegen(100)).toBe(10);
    expect(successHpRegen(120)).toBe(12);
    expect(successHpRegen(145)).toBe(15);
    expect(successHpRegen(195)).toBe(20);
    expect(successHpRegen(245)).toBe(25);
  });

  it('is what a successful day heals', () => {
    const r = settleDay({ goals: [{ targetMinutes: 60, studiedMinutes: 60 }], streak: 0, maxHp: 195 });
    expect(r.hpDelta).toBe(20);
  });
});

describe('settleDay', () => {
  it('pays one reward for all goals, on the summed target', () => {
    const r = settleDay({
      goals: [
        { targetMinutes: 60, studiedMinutes: 60 },
        { targetMinutes: 60, studiedMinutes: 95 },
        { targetMinutes: 60, studiedMinutes: 70 },
      ],
      streak: 0,
      maxHp: 100,
      comboXp: 20,
    });
    expect(r.success).toBe(true);
    // 3 hours together: 900, overtime 35 + 10 = 45 min = 1 block
    expect(r.overtimeBlocks).toBe(1);
    expect(r.xpDelta).toBe(900 + 50 + 20);
    expect(r.hpDelta).toBe(10);
  });

  it('never pays more than the largest single commitment', () => {
    const two = settleDay({
      goals: [
        { targetMinutes: 480, studiedMinutes: 480 },
        { targetMinutes: 480, studiedMinutes: 480 },
      ],
      streak: 0,
      maxHp: 100,
    });
    expect(two.xpDelta).toBe(commitmentXp(720, 0));
  });

  it('needs every goal: time on one does not cover another', () => {
    const r = settleDay({
      goals: [
        { targetMinutes: 60, studiedMinutes: 180 },
        { targetMinutes: 60, studiedMinutes: 20 },
      ],
      streak: 0,
      maxHp: 100,
      comboXp: 30,
    });
    expect(r.success).toBe(false);
    // half the promise kept: 2 hours = 520 XP, * 1/2 * 50%, no combo
    expect(r.xpDelta).toBe(130);
    expect(r.missedBlocks).toBe(2);
    // half of the promise missed: half of -(10 + 15 * 2)
    expect(r.hpDelta).toBe(-20);
  });

  it('scales the damage by the missed goals share of the promise', () => {
    const r = settleDay({
      goals: [
        { targetMinutes: 30, studiedMinutes: 30 },
        { targetMinutes: 30, studiedMinutes: 35 },
        { targetMinutes: 30, studiedMinutes: 0 },
      ],
      streak: 4,
      maxHp: 100,
    });
    // -(10 + 15) * 30 / 90 = -8.3, rounded up to 9
    expect(r.success).toBe(false);
    expect(r.hpDelta).toBe(-9);
    // two thirds kept: 3 blocks at streak 4 (+8%) = 360 * 1.08 = 389, * 2/3 * 50% = 129.6 -> 130
    expect(r.xpDelta).toBe(130);
  });

  it('keeps the full damage and no XP for a single goal', () => {
    const r = settleGoalDay({ targetMinutes: 60, studiedMinutes: 40, streak: 0, maxHp: 100 });
    expect(r.hpDelta).toBe(-25);
    expect(r.xpDelta).toBe(0);
  });

  it('charges the base damage once, with the missed blocks of all goals', () => {
    const r = settleDay({
      goals: [
        { targetMinutes: 60, studiedMinutes: 0 },
        { targetMinutes: 60, studiedMinutes: 0 },
        { targetMinutes: 60, studiedMinutes: 45 },
      ],
      streak: 0,
      maxHp: 300,
    });
    // 60 + 60 + 15 = 135 minutes missing: 5 blocks, every goal short: full damage -85
    // (a max HP high enough that the cap stays out of the way)
    expect(r.hpDelta).toBe(-(10 + 15 * 5));
  });

  it('is settleGoalDay for a single goal', () => {
    const one = settleDay({ goals: [{ targetMinutes: 120, studiedMinutes: 100 }], streak: 3, maxHp: 100 });
    expect(one).toEqual(settleGoalDay({ targetMinutes: 120, studiedMinutes: 100, streak: 3, maxHp: 100 }));
  });
});

describe('distractionDamage', () => {
  it('scales with context and caps per event', () => {
    expect(distractionDamage(5, 'in_session')).toBe(10);
    expect(distractionDamage(5, 'before_quota')).toBe(5);
    expect(distractionDamage(5, 'free')).toBe(0);
    expect(distractionDamage(500, 'in_session')).toBe(60);
  });

  it('rounds minutes instead of rounding up, at least one', () => {
    expect(chargedMinutes(61 / 60)).toBe(1);
    expect(chargedMinutes(20 / 60)).toBe(1);
    expect(chargedMinutes(100 / 60)).toBe(2);
    expect(chargedMinutes(0)).toBe(0);
    expect(distractionDamage(61 / 60, 'in_session')).toBe(2);
  });
});

describe('comboBonusXp', () => {
  it('grows by 10 per clean block in a row and caps at +50 per block', () => {
    // 4 hours clean: 0 + 10 + 20 + 30 + 40 + 50 + 50 + 50
    expect(comboBonusXp([Array<boolean>(8).fill(true)])).toBe(250);
  });

  it('resets on a distraction and does not chain across sessions', () => {
    expect(comboBonusXp([[true, true, false, true, true]])).toBe(10 + 10);
    expect(comboBonusXp([[true, true], [true, true]])).toBe(10 + 10);
    expect(comboBonusXp([[]])).toBe(0);
  });

  it('is paid only on a successful day', () => {
    expect(settleGoalDay({ targetMinutes: 60, studiedMinutes: 60, streak: 0, maxHp: 100, comboXp: 10 }).xpDelta).toBe(230);
    const failed = settleGoalDay({ targetMinutes: 60, studiedMinutes: 30, streak: 0, maxHp: 100, comboXp: 10 });
    expect(failed.xpDelta).toBe(0);
    expect(failed.comboXp).toBe(0);
  });
});

describe('failed-day damage cap', () => {
  const failed = (targetMinutes: number, maxHp: number) =>
    settleGoalDay({ targetMinutes, studiedMinutes: 0, streak: 0, comboXp: 0, maxHp }).hpDelta;

  it('never costs more than 30% of max HP, rounded up', () => {
    expect(failed(190, 135)).toBe(-41);
    expect(failed(720, 100)).toBe(-30);
  });

  it('leaves smaller penalties alone', () => {
    expect(failed(30, 100)).toBe(-25);
  });
});

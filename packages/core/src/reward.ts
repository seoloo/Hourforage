import { BALANCE as B } from './balance';
import { blocksFor } from './commitment';
import type { DayInput, DistractionContext, GoalDayInput, GoalDayResult } from './types';

/** The most one failed day can cost: a share of max HP, rounded up. */
export function failDamageCap(maxHp: number): number {
  return Math.ceil((maxHp * B.failDamageCapPercent) / 100);
}

/** HP a successful day heals: a share of max HP, rounded up. Mirrors app_private.settle_user_day. */
export function successHpRegen(maxHp: number): number {
  return Math.ceil((maxHp * B.successHpRegenPercent) / 100);
}

export function streakMultiplier(streak: number): number {
  return 1 + Math.min(streak * B.streakBonusPerDay, B.streakBonusCap);
}

/**
 * XP for hitting the committed target. Every extra 30-minute block in the
 * commitment raises the per-block reward, so bigger promises pay more. Targets
 * are counted in fractional blocks (40 minutes = 4/3 blocks), so a 30-minute
 * multiple pays exactly what whole blocks do. Mirrors app_private.settle_user_day.
 */
export function commitmentXp(targetMinutes: number, streak: number): number {
  const blocks = targetMinutes / B.studyBlockMinutes;
  const tier = 1 + B.tierBonusPerExtraBlock * (blocks - 1);
  return Math.round(B.baseXpPerBlock * blocks * tier * streakMultiplier(streak));
}

/**
 * Focus combo XP for one day. `sessions` holds, per session, whether each full
 * 30-minute block (from the session start) had no distraction. The k-th clean
 * block in a row pays comboXpPerStep * min(k-1, comboStepCap); a distraction
 * resets the chain, and chains do not carry over between sessions.
 * Mirrors app_private.combo_bonus_xp.
 */
export function comboBonusXp(sessions: readonly (readonly boolean[])[]): number {
  let bonus = 0;
  for (const blocks of sessions) {
    let chain = 0;
    for (const clean of blocks) {
      if (!clean) {
        chain = 0;
        continue;
      }
      chain += 1;
      bonus += B.comboXpPerStep * Math.min(chain - 1, B.comboStepCap);
    }
  }
  return bonus;
}

/**
 * Settles one game day for all goals at once: one reward or one penalty, however
 * many goals. Success needs every goal at its own target. The reward is the
 * commitment XP of the summed targets (at most maxTargetMinutes, so more goals
 * never pay more than one could), overtime over all goals and the day's combo.
 * A failure costs the base damage once plus the missed blocks of all goals,
 * scaled by the missed goals' share of the day's promise (their summed targets
 * over all targets, rounded up), so kept goals soften it; one goal or every goal
 * missed costs the full amount. No day costs more than failDamageCap(maxHp). The goals kept still earn partialXpPercent of the
 * commitment XP for their share of the promise (no overtime, combo, HP regen or
 * collectible). Mirrors app_private.settle_user_day.
 */
export function settleDay(input: DayInput): GoalDayResult {
  const { goals, streak } = input;
  let target = 0;
  let missing = 0;
  let failed = 0;
  let over = 0;
  for (const g of goals) {
    target += g.targetMinutes;
    missing += Math.max(g.targetMinutes - g.studiedMinutes, 0);
    if (g.studiedMinutes < g.targetMinutes) failed += g.targetMinutes;
    over += Math.max(g.studiedMinutes - g.targetMinutes, 0);
  }
  const success = missing === 0;
  const fullXp = commitmentXp(Math.min(target, B.maxTargetMinutes), streak);

  if (success) {
    const overtimeBlocks = Math.min(blocksFor(over), B.overtimeBlockCap);
    const comboXp = input.comboXp ?? 0;
    return {
      success,
      xpDelta:
        fullXp + overtimeBlocks * B.overtimeXpPerBlock + comboXp,
      hpDelta: successHpRegen(input.maxHp),
      missedBlocks: 0,
      overtimeBlocks,
      comboXp,
    };
  }

  const missedBlocks = Math.ceil(missing / B.studyBlockMinutes);
  const fullDamage = B.failBaseDamage + B.failDamagePerMissedBlock * missedBlocks;
  return {
    success,
    xpDelta: Math.round((fullXp * (target - failed) * B.partialXpPercent) / (target * 100)),
    hpDelta: -Math.min(Math.ceil((fullDamage * failed) / target), failDamageCap(input.maxHp)),
    missedBlocks,
    overtimeBlocks: 0,
    comboXp: 0,
  };
}

/** A day with this one goal only (settleDay with one goal), for previews. */
export function settleGoalDay(input: GoalDayInput): GoalDayResult {
  const { targetMinutes, studiedMinutes, streak, comboXp, maxHp } = input;
  return settleDay({ goals: [{ targetMinutes, studiedMinutes }], streak, comboXp, maxHp });
}

/**
 * Minutes charged for one activity record: rounded, at least one. Rounding up would
 * charge two minutes for the PC's ~61-second segments. Mirrors app_private.charged_minutes.
 */
export function chargedMinutes(minutes: number): number {
  return minutes <= 0 ? 0 : Math.max(1, Math.round(minutes));
}

/** HP lost for `minutes` in a distraction app. Mirrors app_private.record_activity. */
export function distractionDamage(minutes: number, context: DistractionContext): number {
  if (minutes <= 0 || context === 'free') return 0;
  const perMinute =
    context === 'in_session'
      ? B.distractionDamagePerMinuteInSession
      : B.distractionDamagePerMinuteBeforeQuota;
  return Math.min(chargedMinutes(minutes) * perMinute, B.distractionDamageCapPerEvent);
}

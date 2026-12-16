import type { BossStatus, TodayStatus } from '@rpg/api';
import type { ImageSourcePropType } from 'react-native';
import { bossName, dDayText } from '@/features/boss/bossLabels';
import { BOSS, BOSS_ENRAGED, DAILY_BOSSES, DAILY_STAGES, OVERTIME_BOSSES, SCENE, STAGE } from '@/features/art/images';

/**
 * Overtime foes after today's quota: one every OVERTIME_BOSS_MINUTES, at most
 * OVERTIME_FOES before the exam lord (without one they keep coming round). Display only; the overtime XP still comes in 30-minute blocks
 * (docs/GAME_DESIGN.md 2장: 초과 30분마다 +50 XP, 상한 없음).
 */
export const OVERTIME_BOSS_MINUTES = 20;
const OVERTIME_FOES = 8;
/**
 * Once the overtime foes are down the exam lord steps up; after this many more
 * minutes of overtime it turns enraged. Display only, like the foes: no HP, no
 * XP (the server's own rage, 7 days before a lagging exam, is separate).
 */
export const LORD_RAGE_MINUTES = 20;

export type FoeKind = 'daily' | 'raid' | 'overtime' | 'reading';

export interface Foe {
  /** stable id of this foe */
  key: string;
  /**
   * The fight it belongs to (game day + focused goal, or the reading session).
   * A new front foe in the same fight means the last one fell; a new fight
   * (another goal focused, a new day) is only a change of scene. See foeFell.
   */
  scope: string;
  kind: FoeKind;
  name: string;
  /** small line under the name */
  caption: string;
  image: ImageSourcePropType;
  /** scale of the boss box, feet kept on the ground (see Monster.size) */
  size: number;
  /** battle stage behind this foe */
  scene: ImageSourcePropType;
  enraged: boolean;
  /** display HP (study seconds x power) */
  hp: number;
  hpMax: number;
  /** banner when it falls mid-fight, if not the kind's default */
  fallLine?: string;
  /**
   * An endless foe never falls: its bar stays full and the nameplate shows the
   * damage piled up instead (display units). Null or absent for a normal foe.
   */
  endless?: number | null;
}

export interface RaidView {
  /** the foe being hit, null when there is nothing left to fight today */
  front: Foe | null;
  /** the exam boss looming behind today's boss */
  backdrop: Foe | null;
  /** today's quota is done (the daily boss is down) */
  cleared: boolean;
  hasGoals: boolean;
  /** display damage per credited study second */
  power: number;
  /** today's numbers as the server reported them (for the boss's lines) */
  today: { studiedMinutes: number; remainingMinutes: number; slackMinutes: number | null; goalTitle: string | null };
  raidDaysLeft: number | null;
  raidEnraged: boolean;
  /** today's reading so far while reading (see readingView), else null */
  readingMinutes: number | null;
}

export interface RaidClock {
  /** goal of the running session, null when resting */
  goalId: string | null;
  /** goal whose bosses are shown: the running session's, else the one picked on the home screen */
  focusGoalId: string | null;
  /** predicted seconds since the last today-status refresh (0 when resting) */
  todayExtra: number;
  /** predicted seconds since the last boss refresh (0 when resting) */
  bossExtra: number;
}

/**
 * Big idle-game numbers without touching the rules: every study second is
 * `power` damage, and every foe's HP is scaled by the same power, so the
 * study time needed never changes. Power grows with level only for show.
 */
export function damagePower(level: number): number {
  return Math.round(100 * (1 + 0.1 * Math.max(0, level - 1)));
}

/** Weekday (0 = Sunday) of the server's game day "YYYY-MM-DD". */
function weekdayOf(localDay: string): number {
  const [y, m, d] = localDay.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The lord in its enraged look, with the caption saying why. */
function enraged(foe: Foe): Foe {
  if (foe.enraged) return foe;
  return {
    ...foe,
    caption: `분노 · ${foe.caption}`,
    image: BOSS_ENRAGED,
    scene: SCENE.bossArenaEnraged,
    enraged: true,
  };
}

/**
 * Did `prev` fall when `next` took the front? Only when the fight moved on:
 * same scope, and not one daily boss swapped for another (a daily boss falls
 * only when the quota is done and the overtime foes or the lord step up).
 */
export function foeFell(prev: Foe, next: Foe | null): boolean {
  if (!next || next.key === prev.key || next.scope !== prev.scope) return false;
  return !(prev.kind === 'daily' && next.kind === 'daily');
}

function raidFoe(boss: BossStatus, clock: RaidClock, power: number, scope: string): Foe {
  const total = boss.totalMinutes * 60;
  const extra = clock.goalId === boss.goalId ? clock.bossExtra : 0;
  const damage = boss.damageMinutes * 60 + extra;
  const left = Math.max(0, total - damage);
  const dDay = dDayText(boss.daysLeft);
  // past the planned hours the lord has no HP limit: it takes every blow until the goal is finished
  // (an open lord, with no exam, falls in that day's settlement instead)
  const filled = left === 0;
  const filledCaption = boss.deadline === null ? '계획 달성, 오늘 정산 때 처치' : '계획 달성, 목표를 끝내면 클리어';
  return {
    key: filled ? `raid-${boss.goalId}-endless` : `raid-${boss.goalId}`,
    scope,
    kind: 'raid',
    name: `${bossName(boss.deadline)} · ${boss.title}`,
    caption: filled
      ? `${dDay ? `${dDay} · ` : ''}${filledCaption}`
      : `레이드${dDay ? ` ${dDay}` : ''} · ${Math.ceil(left / 3600)}시간 남음`,
    fallLine: '계획 시간 달성!',
    image: boss.enraged ? BOSS_ENRAGED : BOSS,
    size: 1,
    // the lord's throne hall; the same hall in a red storm once the exam is close and progress lags
    scene: boss.enraged ? SCENE.bossArenaEnraged : SCENE.bossArena,
    enraged: boss.enraged,
    hp: filled ? power : left * power,
    hpMax: filled ? power : Math.max(1, total) * power,
    endless: filled ? (damage - total) * power : null,
  };
}

/**
 * Who the hero fights on the home screen, for the focused goal. "Only bosses":
 * today's boss has that goal's promised study time for today as HP; the exam boss (D-Day) is a raid boss
 * behind it. Once the quota is done the overtime foes come, one per overtime XP
 * block, with the raid boss still looming behind; after the last block the raid
 * boss steps up and stays, and without one the overtime foes start over. Display only: every
 * number comes from server values plus a short prediction (see useRaidClock).
 */
export function raidView(
  today: TodayStatus | null,
  bosses: BossStatus[] | null,
  clock: RaidClock,
  level: number,
): RaidView {
  const power = damagePower(level);
  const allGoals = today?.goals ?? [];
  // Each goal has its own daily boss (its quota) and exam boss; only the focused goal's are fought.
  const focus = clock.focusGoalId;
  const goals = focus ? allGoals.filter((g) => g.goalId === focus) : allGoals;
  const boss = bosses?.find((b) => b.status === 'active' && (!focus || b.goalId === focus)) ?? null;
  const scope = `${today?.localDay ?? ''}-${focus ?? 'all'}`;
  const raid = boss ? raidFoe(boss, clock, power, scope) : null;

  let target = 0;
  let done = 0;
  let over = 0;
  for (const g of goals) {
    const studied = g.studiedMinutes * 60 + (clock.goalId === g.goalId ? clock.todayExtra : 0);
    target += g.targetMinutes * 60;
    done += Math.min(g.targetMinutes * 60, studied);
    over += Math.max(0, studied - g.targetMinutes * 60);
  }
  const hasGoals = allGoals.length > 0;
  const cleared = goals.length > 0 && done >= target;
  const focusTitle = goals.length === 1 ? goals[0]?.title : undefined;
  const facts = {
    // The day as a whole (the boss talks about all of today's quota), named after the focused goal.
    today: {
      studiedMinutes: allGoals.reduce((sum, g) => sum + g.studiedMinutes, 0),
      remainingMinutes: today?.remainingMinutes ?? 0,
      slackMinutes: today ? today.slackMinutes : null,
      goalTitle:
        focusTitle ?? (goals.find((g) => g.remainingMinutes > 0) ?? goals[0])?.title ?? boss?.title ?? null,
    },
    raidDaysLeft: boss ? boss.daysLeft : null,
    raidEnraged: boss?.enraged ?? false,
    readingMinutes: null,
  };

  if (goals.length > 0 && !cleared && today) {
    const weekday = weekdayOf(today.localDay);
    const look = DAILY_BOSSES[weekday];
    const quota = `할당량 ${Math.ceil((target - done) / 60)}분 남음`;
    return {
      front: {
        key: `daily-${scope}`,
        scope,
        kind: 'daily',
        name: look?.name ?? '오늘의 보스',
        caption: focusTitle ? `${focusTitle} · ${quota}` : `오늘의 보스 · ${quota}`,
        image: look?.image ?? BOSS,
        size: look?.size ?? 1,
        scene: DAILY_STAGES[weekday] ?? SCENE.dungeon,
        enraged: false,
        hp: (target - done) * power,
        hpMax: Math.max(1, target) * power,
      },
      backdrop: raid,
      cleared,
      hasGoals,
      power,
      ...facts,
    };
  }

  if (cleared) {
    const blockSec = OVERTIME_BOSS_MINUTES * 60;
    const block = Math.floor(over / blockSec);
    const monster = OVERTIME_BOSSES[block % Math.min(OVERTIME_FOES, OVERTIME_BOSSES.length)];
    if ((block < OVERTIME_FOES || !raid) && monster) {
      return {
        front: {
          key: `over-${scope}-${block}`,
          scope,
          kind: 'overtime',
          name: monster.name,
          caption: `추가 전투 ${raid ? `${block + 1}/${OVERTIME_FOES}` : block + 1} · ${OVERTIME_BOSS_MINUTES}분마다 한 마리`,
          image: monster.image,
          size: monster.size ?? 1,
          scene: STAGE.ink,
          enraged: false,
          hp: (blockSec - (over % blockSec)) * power,
          hpMax: blockSec * power,
        },
        // the exam lord keeps looming behind the overtime fights
        backdrop: raid,
        cleared,
        hasGoals,
        power,
        ...facts,
      };
    }
  }
  // after the overtime foes: the lord fights in front, and rages once it has stood there long enough
  const lordFrom = Math.min(OVERTIME_FOES, OVERTIME_BOSSES.length) * OVERTIME_BOSS_MINUTES * 60;
  const raging = cleared && over >= lordFrom + LORD_RAGE_MINUTES * 60;
  const front = raid && raging ? enraged(raid) : raid;
  return { front, backdrop: null, cleared, hasGoals, power, ...facts };
}

/** 1234567 -> "1.23M", 45600 -> "45.6K" (idle-game style). */
export function formatDamage(n: number): string {
  const v = Math.max(0, Math.round(n));
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e4) return `${(v / 1e3).toFixed(1)}K`;
  return v.toLocaleString('en-US');
}

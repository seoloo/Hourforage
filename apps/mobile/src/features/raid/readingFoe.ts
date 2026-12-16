import { BALANCE } from '@rpg/core';
import type { ReadingStatus } from '@rpg/api';
import { BOSS, SCENE } from '@/features/art/images';
import { formatMinutes } from '@/lib/format';
import type { RaidView } from './raidModel';

const BLOCK_S = BALANCE.readingBlockMinutes * 60;

/**
 * Reading mode turns the arena around: no promised time to drain, the exam
 * lord takes one full reading block (10 minutes) as HP, and every block read
 * fells it once and pays BALANCE.readingXpPerBlock right away (up to the daily
 * cap). Display only: the server credits the time and pays the XP.
 *
 * `extra` is the predicted reading seconds since the last server value.
 */
export function readingView(base: RaidView, status: ReadingStatus, extra: number): RaidView {
  const session = status.session;
  if (!session) return base;
  const read = session.creditedSeconds + extra;
  const block = Math.floor(read / BLOCK_S);
  const left = BLOCK_S - (read % BLOCK_S);
  const capped = status.todayBlocks >= BALANCE.readingDailyBlockCap;
  const todaySeconds = status.todaySeconds + extra;
  const total = `오늘 독서 ${formatMinutes(Math.floor(todaySeconds / 60))}`;
  return {
    ...base,
    front: {
      key: `reading-${session.id}-${block}`,
      scope: `reading-${session.id}`,
      kind: 'reading',
      name: '시험의 군주 · 독서',
      caption: capped
        ? `${total} · 오늘 독서 XP는 다 받았어요`
        : `${total} · 다음 +${BALANCE.readingXpPerBlock} XP까지 ${Math.ceil(left / 60)}분`,
      image: BOSS,
      size: 1,
      scene: SCENE.bossArena,
      enraged: false,
      hp: left * base.power,
      hpMax: BLOCK_S * base.power,
      fallLine: capped ? `독서 ${BALANCE.readingBlockMinutes}분 달성!` : `독서 +${BALANCE.readingXpPerBlock} XP!`,
    },
    backdrop: null,
    readingMinutes: Math.floor(todaySeconds / 60),
  };
}

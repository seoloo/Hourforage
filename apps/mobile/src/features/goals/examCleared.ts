import type { BossStatus } from '@rpg/api';

/**
 * Mirrors app_private.exam_cleared: the boss still stands, its exam date has
 * come and the planned hours are filled. Such a goal finished as achieved
 * leaves today at once. Only a hint for the screen; the server decides.
 */
export function examCleared(boss: BossStatus): boolean {
  return (
    boss.status === 'active' &&
    boss.daysLeft !== null &&
    boss.daysLeft <= 0 &&
    boss.damageMinutes >= boss.totalMinutes
  );
}

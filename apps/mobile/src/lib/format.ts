/** 95 -> "1시간 35분", 60 -> "1시간", 20 -> "20분". */
export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}분`;
  return r === 0 ? `${h}시간` : `${h}시간 ${r}분`;
}

/** 8043 -> "8,043보". */
export function formatSteps(steps: number): string {
  return `${Math.max(0, Math.round(steps)).toLocaleString('ko-KR')}보`;
}

/** 4.2 -> "4.2km". */
export function formatKm(km: number): string {
  return `${Math.max(0, Math.round(km * 10) / 10)}km`;
}

/**
 * A goal's amount in its own unit, from minute-equivalents: steps for a step goal
 * (x 100), km for a running goal (/ 10), time otherwise.
 */
export function formatGoalAmount(kind: string, minutes: number): string {
  if (kind === 'steps') return formatSteps(minutes * 100);
  if (kind === 'run') return formatKm(minutes / 10);
  return formatMinutes(minutes);
}

const PLATFORM_LABEL: Readonly<Record<string, string>> = {
  web: '웹',
  win: 'PC',
  ios: 'iPhone',
  android: 'Android',
};

/** "web:youtube" -> "youtube (웹)", "win:steam.exe" -> "steam (PC)". */
export function appKeyLabel(appKey: string): string {
  const i = appKey.indexOf(':');
  if (i < 0) return appKey;
  const platform = appKey.slice(0, i);
  const name = appKey.slice(i + 1).replace(/\.exe$/, '');
  return `${name} (${PLATFORM_LABEL[platform] ?? platform})`;
}

/** "2026-11-23" -> "11/23 (월)". Parsed as a calendar date, not a moment. */
export function formatDay(isoDay: string): string {
  const [y, mo, d] = isoDay.split('-').map(Number);
  if (!y || !mo || !d) return isoDay;
  const weekday = ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  return `${mo}/${d} (${weekday})`;
}

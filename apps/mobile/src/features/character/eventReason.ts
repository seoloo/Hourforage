import { BALANCE } from '@rpg/core';
import type { StatEvent, StatEventDetail } from '@rpg/api';
import { appKeyLabel, formatMinutes } from '@/lib/format';

const timeFmt = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit' });

/** Settlement of all goals at once (from 2026-12-07): "목표 3개 중 1개 미달 · 약속 3시간 중 2시간 공부 (1시간 부족)". */
function wholeDayReason(success: boolean, d: StatEventDetail): string {
  const n = d.goalCount ?? 0;
  const head = success ? (n > 1 ? `목표 ${n}개 모두 달성` : '목표 달성') : n > 1 ? `목표 ${n}개 중 ${d.failedGoals ?? 0}개 미달` : '목표 미달';
  if (d.targetMinutes == null || d.studiedMinutes == null) return head;
  const missing = d.missingMinutes ?? 0;
  const partial = !success && n > 1 && (d.failedGoals ?? 0) < n ? ' · 채운 목표만큼 XP 절반' : '';
  return `${head} · 약속 ${formatMinutes(d.targetMinutes)} 중 ${formatMinutes(d.studiedMinutes)} 공부${
    missing > 0 ? ` (${formatMinutes(missing)} 부족)` : ''
  }${partial}`;
}

/** One Korean sentence on why this XP/HP change happened, or null when there is nothing to add. */
export function eventReason(e: StatEvent): string | null {
  const d = e.detail;
  switch (e.reason) {
    case 'distraction_in_session':
    case 'distraction_before_quota':
    case 'distraction_in_detox': {
      if (!d?.appKey) return null;
      const when = d.startedAt ? `${timeFmt.format(new Date(d.startedAt))}부터 ` : '';
      const rate =
        e.reason === 'distraction_in_session'
          ? `공부 중이라 1분에 -${BALANCE.distractionDamagePerMinuteInSession}`
          : e.reason === 'distraction_in_detox'
            ? `디지털 디톡스 중이라 디톡스 안의 1분마다 -${BALANCE.detoxDamagePerMinute}`
            : `하드 모드 · 할당량을 채우기 전이라 1분에 -${BALANCE.distractionDamagePerMinuteBeforeQuota}`;
      return `${when}${appKeyLabel(d.appKey)} ${formatMinutes(d.minutes ?? 0)} 사용 · ${rate}`;
    }
    case 'signal_lost': {
      const goal = d?.goalTitle ? `'${d.goalTitle}' 공부 중 ` : '공부 중 ';
      const minutes = d?.minutes ?? Math.abs(e.hpDelta);
      return `${goal}앱 신호가 ${formatMinutes(minutes)}${d?.capped ? ' 이상' : ''} 끊김 (앱을 벗어나거나 화면이 꺼짐) · 1분에 -1 (12/2 이전 규칙)`;
    }
    case 'agent_missing':
      return `공부 중 PC 감시 앱${d?.deviceName ? `(${d.deviceName})` : ''}이 5분 넘게 응답하지 않음`;
    case 'agent_missing_detox':
      return `디지털 디톡스 중 PC 감시 앱${d?.deviceName ? `(${d.deviceName})` : ''}이 5분 넘게 응답하지 않음`;
    case 'day_fail':
    case 'day_success': {
      if (d?.goalCount) return wholeDayReason(e.reason === 'day_success', d);
      if (!d?.goalTitle) return null;
      if (d.targetMinutes == null || d.studiedMinutes == null) return `'${d.goalTitle}'`;
      const missed = d.targetMinutes - d.studiedMinutes;
      return `'${d.goalTitle}' 약속 ${formatMinutes(d.targetMinutes)} 중 ${formatMinutes(d.studiedMinutes)} 공부${
        missed > 0 ? ` (${formatMinutes(missed)} 부족)` : ''
      }`;
    }
    case 'reading':
      return `독서 모드 ${BALANCE.readingBlockMinutes}분 · 하루 최대 ${BALANCE.readingDailyBlockCap}번`;
    case 'boss_defeated':
      return d?.goalTitle ? `'${d.goalTitle}' 보스 처치` : null;
    case 'death':
      return 'HP가 0이 되어 XP 일부와 연속일을 잃고 부활';
    case 'correction':
      return '서버 규칙 오류로 잘못 깎인 HP를 돌려받음';
    case 'reset':
      return 'HP 0 · 레벨 1부터 다시 시작 · 수집품·보스·오늘 공부 시간 초기화';
    default:
      return null;
  }
}

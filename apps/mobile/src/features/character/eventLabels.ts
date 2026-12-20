/** Korean labels for stat_events.reason. Unknown reasons fall back to the raw key. */
const LABELS: Readonly<Record<string, string>> = {
  day_success: '하루 목표 달성',
  day_fail: '하루 목표 실패',
  distraction_in_session: '공부 중 딴짓',
  distraction_before_quota: '할당량 전 딴짓 (하드 모드)',
  signal_lost: '공부 신호 끊김',
  agent_missing: 'PC 감시 중단',
  distraction_in_detox: '디톡스 중 딴짓',
  agent_missing_detox: '디톡스 중 PC 감시 중단',
  death: '사망',
  boss_defeated: '보스 처치',
  reading: '독서',
  correction: '오류 보정',
  reset: '리셋',
  delivery_open: '배달앱 열기',
  delivery_free_day: '배달 없는 날',
  ability_bonus: '지력 보너스',
};

export function eventLabel(reason: string): string {
  return LABELS[reason] ?? reason;
}

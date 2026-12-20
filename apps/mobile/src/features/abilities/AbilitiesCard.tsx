import { StyleSheet, Text, View } from 'react-native';
import type { Ability, AbilityStat } from '@rpg/api';
import { BALANCE } from '@rpg/core';
import { useAbilities } from './useAbilities';

const cap = BALANCE.abilityBonusLevelCap;

const INFO: Record<AbilityStat, { name: string; color: string; how: string; bonus: (lv: number) => string | null }> = {
  int: {
    name: '지력',
    color: '#3e63dd',
    how: `공부·독서 1시간 +${BALANCE.abilityIntPerHour}, 보스 처치 +${BALANCE.abilityBossDefeated}`,
    bonus: (lv) => (lv > 0 ? `정산 XP +${Math.min(lv, cap) * BALANCE.abilityIntXpPercentPerLevel}%` : null),
  },
  str: {
    name: '무력',
    color: '#e5484d',
    how: `걷기·홈트 목표 달성 +${BALANCE.abilityStepsGoal}, 러닝 1km +${BALANCE.abilityRunPerKm}`,
    bonus: (lv) => (lv > 0 ? `보스 피해 +${Math.min(lv, cap) * BALANCE.abilityStrBossPercentPerLevel}%` : null),
  },
  lead: {
    name: '통솔',
    color: '#30a46c',
    how: `하루 목표 달성 +${BALANCE.abilityDaySuccessLead}, 딴짓 없는 세션 +${BALANCE.abilityCleanSession}, 7일 연속 +${BALANCE.abilityStreakWeek}`,
    bonus: (lv) => (lv > 0 ? `최대 HP +${Math.min(lv, cap) * BALANCE.abilityLeadHpPerLevel}` : null),
  },
  pol: {
    name: '정치',
    color: '#8e4ec6',
    how: `배달 없는 날·디톡스 완료·유튜브 금지일 지킴·딴짓 0회인 날 각 +${BALANCE.abilityPolEach}`,
    bonus: () => null,
  },
  cha: {
    name: '매력',
    color: '#f76b15',
    how: `모든 목표 달성 +${BALANCE.abilityPerfectDay}, 몸무게 기록 +${BALANCE.abilityWeightLogged}, BMI 정상(또는 정상 쪽으로) +${BALANCE.abilityBmi}`,
    bonus: () => null,
  },
};

function trend(a: Ability): string {
  if (a.recent === 0 && a.previous === 0) return '';
  if (a.recent > a.previous) return ' ▲';
  if (a.recent < a.previous) return ' ▼';
  return ' ―';
}

/** Five abilities, each with its own level and a 0..99 gauge. */
export function AbilitiesCard() {
  const { abilities, error } = useAbilities();

  return (
    <View style={styles.card}>
      <Text style={styles.title}>능력치</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {abilities?.map((a) => {
        const info = INFO[a.stat];
        const bonus = info.bonus(a.level);
        return (
          <View key={a.stat} style={styles.row}>
            <View style={styles.head}>
              <Text style={[styles.name, { color: info.color }]}>{info.name}</Text>
              <Text style={styles.level}>Lv {a.level}</Text>
              <Text style={styles.points}>
                {a.progress}/{BALANCE.abilityPointsPerLevel}
                {trend(a)}
              </Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${a.progress}%`, backgroundColor: info.color }]} />
            </View>
            <Text style={styles.how}>
              {info.how}
              {bonus ? ` · 효과: ${bonus}` : ''}
            </Text>
          </View>
        );
      })}
      <Text style={styles.note}>
        매일 정산 때 오릅니다. {BALANCE.abilityDecayAfterDays}일 넘게 오르지 않은 능력치는 하루 -{BALANCE.abilityDecay}
        (레벨은 떨어지지 않아요). ▲▼는 최근 30일과 그 전 30일 비교.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#8884', gap: 10 },
  title: { fontSize: 16, fontWeight: '700' },
  row: { gap: 4 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  name: { fontSize: 15, fontWeight: '800', width: 36 },
  level: { fontWeight: '700' },
  points: { marginLeft: 'auto', opacity: 0.8, fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, backgroundColor: '#8883', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  how: { fontSize: 12, opacity: 0.65 },
  note: { fontSize: 12, opacity: 0.6 },
  error: { color: '#d33' },
});

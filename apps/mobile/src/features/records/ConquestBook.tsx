import { Image, StyleSheet, Text, View } from 'react-native';
import { daysBetween } from '@rpg/core';
import type { Conquest } from '@rpg/api';
import { BOSS, RARITY_COLOR, RARITY_LABEL } from '@/features/art/images';
import { bossName } from '@/features/boss/bossLabels';
import { formatDay, formatMinutes } from '@/lib/format';
import { useConquests } from './useConquests';

const GOLD = '#a8875a';

/** The lord's line on a record card (시험의 군주 or 시간의 군주). */
function bossLine(c: Conquest, boss: NonNullable<Conquest['boss']>): string {
  const lord = bossName(boss.deadline);
  const plan = boss.totalMinutes !== null ? ` · 계획 ${formatMinutes(boss.totalMinutes)}` : '';
  switch (boss.status) {
    case 'defeated':
      return `${lord} 처치${plan} · +${boss.rewardXp} XP`;
    case 'fled':
      return `${lord} 도주${plan}`;
    default:
      // still standing: an achieved goal is judged by tonight's settlement
      if (c.status === 'archived') return `${lord} 전투 포기${plan}`;
      return c.finishing ? `${lord} 오늘 정산에서 판정${plan}` : `${lord} 미처치${plan}`;
  }
}

function ConquestCard({ c }: { c: Conquest }) {
  const achieved = c.status === 'achieved';
  const days = daysBetween(c.firstDay, c.lastDay);
  const defeated = c.boss?.status === 'defeated';
  return (
    <View style={[styles.card, achieved ? styles.cardAchieved : styles.cardQuit]}>
      <View style={styles.top}>
        {c.boss ? (
          <Image
            source={BOSS}
            style={[styles.boss, defeated ? null : styles.bossFaded]}
            resizeMode="contain"
            accessibilityLabel="시험의 군주"
          />
        ) : null}
        <View style={styles.main}>
          <View style={styles.titleRow}>
            <Text style={[styles.badge, achieved ? styles.badgeAchieved : styles.badgeQuit]}>
              {achieved ? '정복' : '그만둠'}
            </Text>
            <Text style={styles.title} numberOfLines={2}>
              {c.title}
            </Text>
          </View>
          <Text style={styles.period}>
            {formatDay(c.firstDay)} ~ {formatDay(c.lastDay)}
            {days !== null ? ` · ${days + 1}일` : ''}
            {c.finishing ? ' · 오늘까지 정산' : ''}
          </Text>
        </View>
      </View>

      <View style={styles.stats}>
        <Stat label="총 공부" value={formatMinutes(c.studiedMinutes)} />
        <Stat label="약속 지킨 날" value={`${c.keptDays}/${c.settledDays}일`} />
        <Stat label="최장 연속" value={`${c.bestRun}일`} />
      </View>

      {c.boss ? (
        <Text style={styles.line}>
          {bossLine(c, c.boss)}
          {defeated && c.boss.rewardName && c.boss.rewardRarity ? (
            <Text style={{ color: RARITY_COLOR[c.boss.rewardRarity], fontWeight: '700' }}>
              {` · ${RARITY_LABEL[c.boss.rewardRarity]} ${c.boss.rewardName}`}
            </Text>
          ) : null}
        </Text>
      ) : null}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/** Every finished goal as a trophy card: the hall of the exams already behind. */
export function ConquestBook() {
  const { conquests, error } = useConquests();
  return <ConquestList conquests={conquests} error={error} />;
}

export function ConquestList({ conquests, error }: { conquests: Conquest[] | null; error: string | null }) {
  if (!conquests) return <Text>{error ?? '불러오는 중...'}</Text>;

  const won = conquests.filter((c) => c.status === 'achieved');
  const minutes = conquests.reduce((sum, c) => sum + c.studiedMinutes, 0);
  return (
    <View style={styles.root}>
      <Text style={styles.summary}>
        정복 {won.length} · 끝낸 목표 {conquests.length} · 총 공부 {formatMinutes(minutes)}
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {conquests.length === 0 ? (
        <Text style={styles.empty}>
          아직 끝낸 목표가 없어요. 목표를 "합격·달성"으로 끝내면 여기에 정복 기록으로 남아요.
        </Text>
      ) : (
        conquests.map((c) => <ConquestCard key={c.goalId} c={c} />)
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  summary: { fontWeight: '600' },
  error: { color: '#d33' },
  empty: { opacity: 0.7, lineHeight: 20 },
  card: { borderWidth: 2, borderRadius: 12, padding: 12, gap: 10 },
  cardAchieved: { borderColor: GOLD, backgroundColor: '#fbf5e8' },
  cardQuit: { borderColor: '#b9b0a2', backgroundColor: '#f3eee6', opacity: 0.85 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  boss: { width: 56, height: 56 },
  bossFaded: { opacity: 0.35 },
  main: { flex: 1, minWidth: 0, gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  badgeAchieved: { backgroundColor: GOLD, color: '#1c140d' },
  badgeQuit: { backgroundColor: '#b9b0a2', color: '#2b2620' },
  title: { flex: 1, fontSize: 16, fontWeight: '800' },
  period: { fontSize: 12, opacity: 0.7 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 8, backgroundColor: '#0000000a' },
  statValue: { fontSize: 14, fontWeight: '800' },
  statLabel: { fontSize: 11, opacity: 0.65 },
  line: { fontSize: 13 },
});

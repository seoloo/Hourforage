import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { isRunGoal, isStepGoal, type BossStatus, type Goal, type TodayStatus } from '@rpg/api';
import { planRewardXp } from '@rpg/core';
import { bossName, dDayText } from '@/features/boss/bossLabels';
import { RAID_ICON, collectibleImage } from '@/features/art/images';
import { DetoxCard } from '@/features/detox/DetoxCard';
import type { DetoxState } from '@/features/detox/useDetox';
import { C, F, G, outlined } from '@/features/theme/theme';
import { GameButton } from '@/features/theme/GameButton';
import { formatDay, formatGoalAmount, formatMinutes } from '@/lib/format';
import { canStudy } from '@/features/session/pickGoal';
import { PanelRow } from './PanelRow';

export type PanelTab = 'today' | 'detox' | 'raid';

const TABS: readonly { id: PanelTab; label: string }[] = [
  { id: 'today', label: '오늘 할 일' },
  { id: 'detox', label: '디톡스' },
  { id: 'raid', label: '레이드' },
];

interface Props {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  goals: Goal[];
  /** goals paused today: not in the list, named under it */
  resting: Goal[];
  today: TodayStatus | null;
  bosses: BossStatus[] | null;
  detox: DetoxState;
  /** goal of the running session, or null when idle */
  activeGoalId: string | null;
  /** goal picked while idle; its bosses are the ones in the arena */
  selectedGoalId: string | null;
  onSelect: (goalId: string) => void;
  onStart: (goalId: string) => void;
  onEnd: () => void;
  studyPending?: boolean;
  /** reading mode is running: studying cannot start */
  reading?: boolean;
  errors: (string | null)[];
}

/** Bottom panel of the home screen: today's goals with the study button, the detox pledge, exam raids. */
export function HomePanel(props: Props) {
  const { tab, onTab, detox, errors } = props;
  return (
    <View style={styles.panel}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t.id === tab;
          return (
            <Pressable
              key={t.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => onTab(t.id)}
              style={[styles.tab, on ? styles.tabOn : null]}
            >
              <Text style={[styles.tabText, on ? styles.tabTextOn : null]}>
                {t.label}
                {t.id === 'detox' && detox.detox ? ' ●' : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.rows}>
        {tab === 'today' ? <TodayRows {...props} /> : null}
        {tab === 'detox' ? <DetoxCard state={detox} /> : null}
        {tab === 'raid' ? <RaidRows bosses={props.bosses} /> : null}
        {errors.map((e, i) => (e ? <Text key={i} style={styles.error}>{e}</Text> : null))}
      </ScrollView>
    </View>
  );
}

function TodayRows({ goals, resting, today, bosses, activeGoalId, selectedGoalId, onSelect, onStart, onEnd, studyPending, reading }: Props) {
  const router = useRouter();
  const fighting = activeGoalId !== null;
  if (goals.length === 0 && !fighting) {
    return (
      <View style={styles.empty}>
        <Text style={styles.line}>목표를 만들면 오늘의 보스와 할당량이 생깁니다.</Text>
        <GameButton label="목표 만들기" tone="green" onPress={() => router.push('/boss')} />
        <GoalsLink resting={resting} />
      </View>
    );
  }
  return (
    <>
      {goals.map((g) => {
        if (isRunGoal(g)) return <RunRow key={g.id} goal={g} today={today} />;
        const p = today?.goals.find((x) => x.goalId === g.id);
        const boss = bosses?.find((b) => b.goalId === g.id && b.status === 'active');
        const active = g.id === activeGoalId;
        const stepGoal = isStepGoal(g);
        const studyable = canStudy(g, today?.goals);
        const label = stepGoal ? '홈트' : '공부';
        const target = p?.targetMinutes ?? 0;
        const studied = p?.studiedMinutes ?? 0;
        const remaining = p?.remainingMinutes ?? 0;
        const bossTag = boss ? dDayText(boss.daysLeft) : null;
        const dDay = boss ? ` · 보스 ${bossTag ?? `${Math.ceil(Math.max(0, boss.totalMinutes - boss.damageMinutes) / 60)}시간 남음`}` : '';
        const note = !p
          ? '오늘 할당량 없음'
          : remaining > 0
            ? stepGoal
              ? `걸음 ${formatGoalAmount(g.kind, target)}${p.altMinutes !== null ? ` 또는 홈트 ${formatMinutes(p.altMinutes)}` : ''} · ${Math.min(99, Math.floor((studied / Math.max(1, target)) * 100))}%`
              : `남은 ${formatGoalAmount(g.kind, remaining)}${dDay}`
            : stepGoal
              ? '✓ 오늘 완료'
              : `✓ 오늘 완료 · 더 하면 추가 전투${dDay}`;
        return (
          <PanelRow
            key={g.id}
            icon={collectibleImage('owl_scribe')}
            tone="purple"
            title={g.title}
            side={p ? (stepGoal ? `${Math.min(100, Math.floor((studied / Math.max(1, target)) * 100))}%` : `${studied} / ${target}분`) : undefined}
            ratio={target > 0 ? studied / target : 0}
            barColor={C.green}
            note={note}
            selected={fighting ? active : g.id === selectedGoalId}
            onPress={fighting || !studyable || goals.length < 2 ? undefined : () => onSelect(g.id)}
            button={
              active ? (
                <GameButton label={label} sub="종료" tone="red" disabled={studyPending} onPress={onEnd} />
              ) : studyable ? (
                <GameButton label={label} sub="시작" tone="green" disabled={fighting || studyPending || reading} onPress={() => onStart(g.id)} />
              ) : undefined
            }
          />
        );
      })}
      {fighting && !goals.some((goal) => goal.id === activeGoalId) ? (
        <GameButton label="공부 종료" tone="red" disabled={studyPending} onPress={onEnd} />
      ) : null}
      {studyPending ? <Text accessibilityLiveRegion="polite" style={styles.line}>공부 기록을 확인하는 중…</Text> : null}
      {fighting ? (
        <View style={styles.fightLine}>
          <Text style={[styles.line, styles.flex]}>
            화면을 잠그거나 앱을 벗어난 시간은 인정되지 않아요. 딴짓 앱을 열면 HP가 깎입니다.
          </Text>
        </View>
      ) : null}
      {reading ? <Text style={styles.line}>📖 독서 중에는 공부를 시작할 수 없어요. 독서를 끝내면 시작할 수 있어요.</Text> : null}
      {today ? <DayLine today={today} /> : null}
      <GoalsLink resting={resting} />
    </>
  );
}

/** A weekly running goal: this week's distance so far, settled on Sunday. */
function RunRow({ goal, today }: { goal: Goal; today: TodayStatus | null }) {
  const r = today?.runs.find((x) => x.goalId === goal.id);
  const target = r?.weekTargetMinutes ?? null;
  const done = r?.doneMinutes ?? 0;
  return (
    <PanelRow
      icon={collectibleImage('owl_scribe')}
      tone="purple"
      title={goal.title}
      side={target !== null ? `${formatGoalAmount('run', done)} / ${formatGoalAmount('run', target)}` : undefined}
      ratio={target ? done / target : 0}
      barColor={C.green}
      note={
        target === null
          ? '다음 주 월요일부터 시작'
          : done >= target
            ? '✓ 이번 주 완료'
            : `이번 주 ${formatGoalAmount('run', target - done)} 남음 · ${r ? formatDay(r.weekEnd) : '일요일'} 정산`
      }
      selected={false}
      button={undefined}
    />
  );
}

/** Way to the goal hub (add, pause, plans), naming the goals that rest today. */
function GoalsLink({ resting }: { resting: Goal[] }) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push('/boss')} style={styles.goalsLink}>
      <Text style={[styles.line, styles.flex]} numberOfLines={1}>
        {resting.length > 0 ? `⏸ 쉬는 중: ${resting.map((g) => g.title).join(', ')}` : '목표 추가 · 일시 중단 · 보스 계획'}
      </Text>
      <Text style={styles.linkText}>목표 관리 ›</Text>
    </Pressable>
  );
}

/** How much of the day is left against the quota (all numbers from the server). */
function DayLine({ today }: { today: TodayStatus }) {
  if (today.goals.length === 0) return null;
  if (today.remainingMinutes === 0) {
    return <Text style={styles.line}>✓ 오늘 할당량 완료 · 마감까지 {formatMinutes(today.minutesLeftInDay)}</Text>;
  }
  if (today.slackMinutes < 0) {
    return <Text style={[styles.line, styles.danger]}>✗ 남은 시간보다 할당량이 많아 오늘은 실패가 확정입니다.</Text>;
  }
  return (
    <Text style={[styles.line, today.slackMinutes <= 60 ? styles.warn : null]}>
      마감까지 {formatMinutes(today.minutesLeftInDay)} · 여유 {formatMinutes(today.slackMinutes)} (이 안에 시작해야 맞출 수
      있음)
    </Text>
  );
}

function RaidRows({ bosses }: { bosses: BossStatus[] | null }) {
  const router = useRouter();
  const active = bosses?.filter((b) => b.status === 'active') ?? [];
  if (active.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.line}>필요한 총 공부 시간을 정하면 보스가 나타납니다. 시험일이 없어도 돼요.</Text>
        <GameButton label="보스 소환" tone="yellow" onPress={() => router.push('/boss')} />
      </View>
    );
  }
  return active.map((b) => {
    const left = Math.max(0, b.totalMinutes - b.damageMinutes);
    return (
      <PanelRow
        key={b.goalId}
        icon={RAID_ICON}
        tone="orange"
        title={`${bossName(b.deadline)} · ${b.title}`}
        side={dDayText(b.daysLeft) ? `시험 ${dDayText(b.daysLeft)}` : `총 ${Math.round(b.totalMinutes / 60)}시간`}
        ratio={b.totalMinutes > 0 ? left / b.totalMinutes : 0}
        barColor={C.hp}
        note={
          left > 0
            ? `남은 HP ${Math.ceil(left / 60)}시간 · ${b.rewardXp > 0 ? '처치 보상 받음' : `처치 보상 +${planRewardXp(b).toLocaleString('ko-KR')} XP`}${b.enraged ? ' · 분노' : ''}`
            : b.deadline === null
              ? '계획 시간 달성 · 오늘 정산 때 처치'
              : '계획 시간 달성 · 목표를 끝내면 클리어'
        }
        button={<GameButton label="보기" tone="yellow" onPress={() => router.push('/boss')} />}
      />
    );
  });
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    paddingTop: 10,
    paddingHorizontal: G.edge,
    gap: 10,
    backgroundColor: C.panel,
    borderTopWidth: 2,
    borderTopColor: C.gold,
  },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: {
    flex: 1,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.well,
    borderWidth: 1.5,
    borderColor: C.line,
  },
  tabOn: { backgroundColor: C.tab, borderColor: C.stroke },
  tabText: { color: C.mute, fontFamily: F.title, fontSize: 12.5, fontWeight: '800' },
  tabTextOn: { color: C.stroke },
  scroll: { flex: 1 },
  rows: { gap: G.gap, paddingTop: 2, paddingBottom: G.edge },
  flex: { flex: 1 },
  empty: { gap: G.gap, paddingVertical: 4 },
  line: { color: C.mute, fontFamily: F.body, fontSize: 11, fontWeight: '600', lineHeight: 16 },
  warn: { color: C.accent },
  danger: { color: '#e48a86' },
  fightLine: { flexDirection: 'row', alignItems: 'center', gap: G.gap },
  goalsLink: { flexDirection: 'row', alignItems: 'center', gap: G.gap, paddingVertical: 4 },
  linkText: { color: C.accent, fontFamily: F.body, fontSize: 12, fontWeight: '800' },
  error: { ...outlined(11, '700'), color: '#e48a86' },
});

import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { BALANCE } from '@rpg/core';
import { goalOpenOn, goalPausedOn, isStepGoal } from '@rpg/api';
import { examCleared } from '@/features/goals/examCleared';
import { GoalBossSlot } from '@/features/goals/GoalBossSlot';
import { GoalItem } from '@/features/goals/GoalItem';
import { NewGoalForm } from '@/features/goals/NewGoalForm';
import { goalPlan } from '@/features/goals/plan';
import { useGoalBook } from '@/features/goals/useGoalBook';
import { useBosses } from '@/features/boss/useBosses';
import { useCharacter } from '@/features/character/useCharacter';

/**
 * The goal hub: every goal with its exam boss and everything that can be
 * changed about it (daily time, plan and name, pause, close), plus adding a
 * new goal. One place, so nothing hides behind another screen.
 */
export default function GoalHubScreen() {
  const { book, error, refresh } = useGoalBook();
  const bosses = useBosses();
  const maxHp = useCharacter().character?.maxHp ?? BALANCE.baseMaxHp;
  const [adding, setAdding] = useState(false);

  const refreshBosses = bosses.refresh;
  const refreshAll = useCallback(() => {
    void refresh();
    void refreshBosses();
  }, [refresh, refreshBosses]);
  // Back from the home screen: a session or a settlement may have changed things.
  useFocusEffect(refreshAll);

  if (!book) {
    return <Text style={styles.loading}>{error ?? '불러오는 중...'}</Text>;
  }
  const open = book.goals.filter((g) => goalOpenOn(g, book.localDay));
  const working = open.filter((g) => !goalPausedOn(g, book.localDay));
  const resting = open.filter((g) => goalPausedOn(g, book.localDay));
  const past = book.goals.filter((g) => !goalOpenOn(g, book.localDay));

  const card = (g: (typeof open)[number]) => {
    const boss = bosses.bosses?.find((b) => b.goalId === g.id) ?? null;
    return (
      <GoalItem
        key={g.id}
        goal={g}
        plan={goalPlan(book.commitments, g.id, book.localDay)}
        localDay={book.localDay}
        maxHp={maxHp}
        examCleared={boss !== null && examCleared(boss)}
        boss={isStepGoal(g) ? undefined : <GoalBossSlot goal={g} boss={boss} onChanged={refreshAll} />}
        onChanged={refreshAll}
      />
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.root}>
      {adding ? (
        <View style={styles.addCard}>
          <NewGoalForm
            localDay={book.localDay}
            minutesLeftInDay={book.minutesLeftInDay}
            maxHp={maxHp}
            onCreated={refreshAll}
            onCancel={() => setAdding(false)}
          />
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setAdding(true)} style={styles.addButton}>
          <Text style={styles.addText}>＋ 새 목표 추가</Text>
          <Text style={styles.addHint}>시험일이 있으면 시험의 군주, 없으면 시간의 군주를 함께 소환해요</Text>
        </Pressable>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {bosses.error ? <Text style={styles.error}>{bosses.error}</Text> : null}

      <Text style={styles.heading}>진행 중 {working.length > 0 ? `· ${working.length}` : ''}</Text>
      {working.length === 0 ? <Text style={styles.muted}>지금 공부 중인 목표가 없어요.</Text> : null}
      {working.map(card)}

      {resting.length > 0 ? (
        <>
          <Text style={styles.heading}>⏸ 쉬는 중 · {resting.length}</Text>
          <Text style={styles.muted}>오늘 할 일과 정산에서 빠져 있어요. "다시 시작"은 다음 날부터 적용돼요.</Text>
          {resting.map(card)}
        </>
      ) : null}

      <Text style={styles.help}>
        하루 시간·일시 중단·목표 끝내기는 모두 다음 날부터 적용되고, 오늘 약속은 그대로 정산돼요. 단, 시험일이 되고
        계획 시간을 채운 목표는 "합격·달성"으로 오늘 바로 끝낼 수 있어요. 모든 목표를 채운 날에만 연속일이 이어집니다.
      </Text>

      {past.length > 0 ? (
        <View style={styles.past}>
          <Text style={styles.heading}>끝난 목표</Text>
          <Text style={styles.help}>공부 시간·약속 지킨 날·보스 결과는 도감의 "정복" 기록에서 볼 수 있어요.</Text>
          {past.map((g) => (
            <Text key={g.id} style={styles.muted}>
              {g.title} · {g.status === 'achieved' ? '합격·달성' : '그만둠'}
            </Text>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: 16, gap: 12 },
  loading: { padding: 20 },
  addButton: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#2a7',
    backgroundColor: '#2a71',
    gap: 2,
  },
  addText: { fontSize: 16, fontWeight: '800', color: '#1d7a50' },
  addHint: { fontSize: 12, opacity: 0.7 },
  addCard: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#8884', backgroundColor: '#fff' },
  heading: { fontSize: 16, fontWeight: '800', marginTop: 8 },
  help: { opacity: 0.6, fontSize: 12, marginTop: 4 },
  muted: { opacity: 0.6 },
  error: { color: '#d33' },
  past: { gap: 4 },
});

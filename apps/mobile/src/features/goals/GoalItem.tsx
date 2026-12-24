import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { addDays, commitmentXp, kmToMinutes, minutesToKm, minutesToSteps, settleGoalDay, stepsToMinutes } from '@rpg/core';
import { errorText, goalPauseOpen, goalPausedOn, isRunGoal, isStepGoal, type Goal } from '@rpg/api';
import { api } from '@/lib/api';
import { formatDay, formatGoalAmount, formatMinutes } from '@/lib/format';
import { KmTargetPicker } from './KmTargetPicker';
import { PausePanel } from './PausePanel';
import { RunPausePanel } from './RunPausePanel';
import type { GoalPlan } from './plan';
import { SmallButton } from './SmallButton';
import { StepTargetPicker } from './StepTargetPicker';
import { TargetPicker } from './TargetPicker';

type Panel = 'none' | 'time' | 'close' | 'pause';

const CLOSED_LABEL: Readonly<Record<Goal['status'], string>> = {
  active: '',
  achieved: '합격·달성',
  archived: '그만둠',
};

/**
 * One goal: its promise for today and what is scheduled, its exam boss (the
 * `boss` slot), plus the changes a player may make (daily time, pause, close).
 * All take effect from tomorrow; today stays as promised.
 */
export function GoalItem({
  goal,
  plan,
  localDay,
  maxHp,
  boss,
  examCleared = false,
  onChanged,
}: {
  goal: Goal;
  plan: GoalPlan;
  localDay: string;
  /** the character's max HP, for the failure preview */
  maxHp: number;
  /** the goal's exam boss: its card and plan editor, or the summon form */
  boss?: ReactNode;
  /** exam date reached with the planned hours filled: "achieved" finishes it today */
  examCleared?: boolean;
  onChanged: () => void;
}) {
  const [panel, setPanel] = useState<Panel>('none');
  const [target, setTarget] = useState(plan.next?.minutes ?? plan.todayMinutes ?? 60);
  const stepGoal = isStepGoal(goal);
  const runGoal = isRunGoal(goal);
  const [alt, setAlt] = useState<number | null>(plan.next ? plan.next.alt : plan.todayAlt);
  const amount = (minutes: number, altMinutes: number | null = null) =>
    formatGoalAmount(goal.kind, minutes) + (stepGoal && altMinutes !== null ? ` 또는 홈트 ${formatMinutes(altMinutes)}` : '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const closing = goal.closedFrom !== null;
  const restingToday = goalPausedOn(goal, localDay);
  const pauseOpen = goalPauseOpen(goal, localDay);
  const fromLabel = (day: string) => (day === localDay ? '오늘' : formatDay(day));

  const run = async (work: () => Promise<string>, done: (from: string) => string, failText: string) => {
    setBusy(true);
    try {
      const from = await work();
      setMessage(done(from));
      setPanel('none');
      onChanged();
    } catch (e) {
      setMessage(errorText(failText, e));
    } finally {
      setBusy(false);
    }
  };

  const saveTime = () =>
    run(
      () =>
        stepGoal
          ? api.goals.setStepTarget(goal.id, minutesToSteps(target), alt)
          : runGoal
            ? api.goals.setRunTarget(goal.id, minutesToKm(target))
            : api.goals.setDailyTarget(goal.id, target),
      (from) => `${fromLabel(from)}부터 ${runGoal ? '주' : '하루'} ${amount(target, alt)}입니다.`,
      '목표량을 바꾸지 못했습니다.',
    );
  const close = (status: 'achieved' | 'archived') =>
    run(
      () => api.goals.close(goal.id, status),
      (from) =>
        runGoal
          ? '이번 주 일요일 정산까지 하고 다음 주 월요일부터 빠집니다.'
          : from === localDay
          ? '오늘로 목표를 끝냈어요. 오늘 할 일과 정산에서 바로 빠지고 시험의 군주를 처치했습니다.'
          : `${formatDay(from)}부터 정산에서 빠집니다. 오늘 약속은 그대로예요.`,
      '목표를 끝내지 못했습니다.',
    );

  const pause = (lastDay: string | undefined) =>
    run(
      () => api.goals.pause(goal.id, lastDay),
      (from) =>
        runGoal
          ? `${formatDay(from)}부터 ${lastDay ? `${formatDay(lastDay)}까지 ` : ''}쉬어요. 이번 주 약속은 그대로예요.`
          : lastDay
          ? `${from > localDay ? `${formatDay(from)}부터 ` : ''}${formatDay(lastDay)}까지 쉬고 ${formatDay(addDays(lastDay, 1))}부터 자동으로 다시 시작해요. 오늘 약속은 그대로예요.`
          : `${formatDay(from)}부터 쉬어요. 오늘 할 일과 정산에서 빠집니다. 오늘 약속은 그대로예요.`,
      '일시 중단하지 못했습니다.',
    );
  const resume = () =>
    run(
      () => api.goals.resume(goal.id),
      (from) =>
        from === localDay
          ? '일시 중단을 취소했어요. 그대로 계속합니다.'
          : `${formatDay(from)}부터 다시 오늘 할 일과 정산에 들어갑니다.`,
      '다시 시작하지 못했습니다.',
    );

  const failHp = settleGoalDay({ targetMinutes: target, studiedMinutes: 0, streak: 0, maxHp }).hpDelta;

  return (
    <View style={[styles.card, closing && styles.cardClosing]}>
      <Text style={styles.title}>{goal.title}</Text>
      <Text>
        {runGoal ? '이번 주' : '오늘'}{' '}
        {restingToday ? '쉬는 중' : plan.todayMinutes !== null ? amount(plan.todayMinutes, plan.todayAlt) : '약속 없음'}
        {plan.next && !closing ? ` · ${formatDay(plan.next.from)}부터 ${amount(plan.next.minutes, plan.next.alt)}` : ''}
        {runGoal ? ' · 매주 일요일 정산' : ''}
      </Text>
      {!closing && goal.pause ? <PauseLine pause={goal.pause} localDay={localDay} /> : null}
      {closing ? (
        <Text style={styles.muted}>
          {CLOSED_LABEL[goal.status]} · 오늘까지 정산하고 {formatDay(goal.closedFrom ?? localDay)}부터 빠집니다
        </Text>
      ) : null}
      {closing && goal.status === 'achieved' && examCleared ? (
        <View style={styles.panel}>
          <Text>시험일이 됐고 계획 시간을 채웠어요. 오늘 바로 끝내면 오늘 할 일과 정산에서 빠지고 시험의 군주가 처치돼요.</Text>
          <View style={styles.actions}>
            <SmallButton label="오늘 바로 끝내기" primary disabled={busy} onPress={() => void close('achieved')} />
          </View>
        </View>
      ) : null}

      {boss}

      {!closing && panel === 'none' ? (
        <View style={styles.actions}>
          <SmallButton label={stepGoal ? '목표량 바꾸기' : runGoal ? '주간 거리 바꾸기' : '하루 시간 바꾸기'} onPress={() => setPanel('time')} />
          {pauseOpen ? (
            <>
              <SmallButton
                label={restingToday ? '다시 시작' : '일시 중단 취소'}
                primary
                disabled={busy}
                onPress={() => void resume()}
              />
              <SmallButton label="쉬는 기간" onPress={() => setPanel('pause')} />
            </>
          ) : (
            <SmallButton label="일시 중단" onPress={() => setPanel('pause')} />
          )}
          <SmallButton label="목표 끝내기" onPress={() => setPanel('close')} />
        </View>
      ) : null}

      {panel === 'time' ? (
        <View style={styles.panel}>
          {stepGoal ? (
            <>
              <StepTargetPicker value={minutesToSteps(target)} onChange={(steps) => setTarget(stepsToMinutes(steps))} />
              <View style={styles.actions}>
                <SmallButton label="홈트로 대신 가능" primary={alt !== null} onPress={() => setAlt(alt ?? 30)} />
                <SmallButton label="걸음 수만" primary={alt === null} onPress={() => setAlt(null)} />
              </View>
              {alt !== null ? <TargetPicker value={alt} onChange={setAlt} /> : null}
            </>
          ) : runGoal ? (
            <KmTargetPicker value={minutesToKm(target)} onChange={(km) => setTarget(kmToMinutes(km))} />
          ) : (
            <TargetPicker value={target} onChange={setTarget} />
          )}
          <Text>
            이 목표만 있을 때 성공 +{commitmentXp(target, 0)} XP · 실패 {failHp} HP
          </Text>
          <Text style={styles.muted}>
            {runGoal
              ? '바꾼 거리는 다음 주 월요일부터 적용됩니다. 이번 주 약속은 그대로예요.'
              : '바꾼 목표량은 내일부터 적용됩니다. 오늘 약속은 그대로예요.'}
          </Text>
          <View style={styles.actions}>
            <SmallButton label="저장" primary disabled={busy} onPress={() => void saveTime()} />
            <SmallButton label="취소" onPress={() => setPanel('none')} />
          </View>
        </View>
      ) : null}

      {panel === 'pause' && runGoal ? (
        <RunPausePanel
          pause={pauseOpen ? goal.pause : null}
          localDay={localDay}
          busy={busy}
          onPause={(lastDay) => void pause(lastDay)}
          onCancel={() => setPanel('none')}
        />
      ) : null}

      {panel === 'pause' && !runGoal ? (
        <PausePanel
          pause={pauseOpen ? goal.pause : null}
          localDay={localDay}
          busy={busy}
          onPause={(lastDay) => void pause(lastDay)}
          onCancel={() => setPanel('none')}
        />
      ) : null}

      {panel === 'close' ? (
        <View style={styles.panel}>
          {examCleared ? (
            <Text>
              시험일이 됐고 계획 시간을 채웠어요. "합격·달성"으로 끝내면 오늘 바로 정산·공부 목록에서 빠지고 시험의 군주가
              처치돼요. "그만둘게요"는 오늘 약속을 그대로 정산해요. 되돌릴 수 없어요.
            </Text>
          ) : (
            <Text>
              오늘 약속은 그대로 정산되고, 내일부터 이 목표는 정산·공부 목록·보스전에서 빠집니다. 되돌릴 수 없어요. 시험의 군주는 계획 시간을 채우고
              "합격·달성"으로 끝내야 처치돼요. 시험일에 계획 시간을 채웠다면 그날 바로 끝낼 수 있어요.
            </Text>
          )}
          <View style={styles.actions}>
            <SmallButton label="합격·달성했어요" primary disabled={busy} onPress={() => void close('achieved')} />
            <SmallButton label="그만둘게요" danger disabled={busy} onPress={() => void close('archived')} />
            <SmallButton label="취소" onPress={() => setPanel('none')} />
          </View>
        </View>
      ) : null}

      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

/** "12월 8일부터 쉬어요" / "쉬는 중" / "쉬는 중 · 12월 9일부터 다시"; nothing for a pause that is over. */
function PauseLine({ pause, localDay }: { pause: NonNullable<Goal['pause']>; localDay: string }) {
  const { from, until } = pause;
  if (until !== null && until <= localDay) return null; // an old pause, over
  const text =
    from > localDay
      ? until === null
        ? `${formatDay(from)}부터 쉬어요`
        : `${formatDay(from)}부터 ${formatDay(addDays(until, -1))}까지 쉬어요`
      : until === null
        ? '쉬는 중'
        : `쉬는 중 · ${formatDay(until)}부터 다시`;
  return <Text style={styles.paused}>⏸ {text}</Text>;
}

const styles = StyleSheet.create({
  card: { gap: 8, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#8884', backgroundColor: '#fff' },
  cardClosing: { opacity: 0.75 },
  title: { fontSize: 16, fontWeight: '700' },
  muted: { opacity: 0.65, fontSize: 13 },
  panel: { gap: 8, paddingTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  message: { fontWeight: '600' },
  paused: { fontWeight: '600', color: '#8a6420' },
});

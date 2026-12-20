import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BALANCE, addDays, commitmentXp, settleGoalDay, stepsToMinutes } from '@rpg/core';
import { errorText } from '@rpg/api';
import { api } from '@/lib/api';
import { bossName, rewardText } from '@/features/boss/bossLabels';
import { formatDay, formatMinutes, formatSteps } from '@/lib/format';
import { StepTargetPicker } from './StepTargetPicker';
import { TargetPicker } from './TargetPicker';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const TITLE_MAX = 80;

/**
 * The one place to add a goal: a name and a daily promise (it counts from
 * today, the server decides), and its boss in the same step: the exam boss
 * with an exam date, the open boss (시간의 군주) with total hours only, or none.
 * If the boss step fails the goal still exists and its card offers "보스 소환"
 * to retry.
 * A step goal (walking, running) takes a daily step count instead, and no boss:
 * the phone's step count arrives through the Shortcuts automation.
 */

type BossMode = 'exam' | 'open' | 'none';
type Kind = 'study' | 'steps';
export function NewGoalForm({
  localDay,
  minutesLeftInDay,
  onCreated,
  onCancel,
}: {
  localDay: string;
  minutesLeftInDay: number;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<Kind>('study');
  const stepGoal = kind === 'steps';
  const [minutes, setMinutes] = useState(60);
  const [steps, setSteps] = useState(8000);
  const target = stepGoal ? stepsToMinutes(steps) : minutes;
  const [mode, setMode] = useState<BossMode>('exam');
  const exam = !stepGoal && mode === 'exam';
  const withBoss = !stepGoal && mode !== 'none';
  const [deadline, setDeadline] = useState('');
  const [hours, setHours] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const name = title.trim();
  const hoursNum = Number.parseInt(hours, 10);
  const validHours =
    Number.isInteger(hoursNum) && hoursNum >= BALANCE.bossMinHours && hoursNum <= BALANCE.bossMaxHours;
  const earliest = addDays(localDay, BALANCE.bossMinDays);
  const validDate = ISO_DAY.test(deadline) && deadline >= earliest;
  const failHp = settleGoalDay({ targetMinutes: target, studiedMinutes: 0, streak: 0, maxHp: BALANCE.baseMaxHp }).hpDelta;
  const tight = !stepGoal && target > minutesLeftInDay;
  const ready =
    name.length > 0 && name.length <= TITLE_MAX && (!withBoss || (validHours && (!exam || validDate))) && !busy;
  const plan = { deadline: exam ? deadline : null, totalMinutes: hoursNum * 60 };

  const save = async () => {
    setBusy(true);
    let created = false;
    try {
      const goal = await api.goals.create({
        title: name,
        kind: stepGoal ? 'steps' : 'certification',
        ...(exam ? { targetDate: deadline } : {}),
      });
      created = true;
      if (stepGoal) await api.goals.setDailySteps(goal.id, steps);
      else await api.goals.setDailyTarget(goal.id, minutes);
      if (withBoss) await api.bosses.setPlan(goal.id, exam ? deadline : null, hoursNum);
      setMessage(
        withBoss
          ? `'${goal.title}' 추가 · ${bossName(plan.deadline)} 소환 완료. 홈에서 공부를 시작하세요.`
          : stepGoal
            ? `'${goal.title}' 추가 완료. 오늘부터 하루 ${formatSteps(steps)}입니다. 단축어로 걸음 수를 보내야 인정돼요.`
            : `'${goal.title}' 추가 완료. 오늘부터 하루 ${formatMinutes(minutes)}입니다.`,
      );
      setTitle('');
      setDeadline('');
      setHours('');
    } catch (e) {
      setMessage(
        created
          ? errorText('목표는 추가됐지만 보스를 소환하지 못했습니다. 목표 카드의 "보스 소환"에서 다시 해 주세요.', e)
          : errorText('목표를 추가하지 못했습니다.', e),
      );
    } finally {
      setBusy(false);
      if (created) onCreated();
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.choice}>
        <Choice label="공부·홈트 (시간)" on={!stepGoal} onPress={() => setKind('study')} />
        <Choice label="걷기·러닝 (걸음 수)" on={stepGoal} onPress={() => setKind('steps')} />
      </View>
      {stepGoal ? (
        <Text style={styles.note}>
          아이폰이 직접 센 걸음 수로 확인해요. "단축어 설정"의 걸음 수 자동화를 켜 두세요. 보스는 없어요.
        </Text>
      ) : null}
      <Text style={styles.step}>1. {stepGoal ? '목표 이름' : '무엇을 하나요?'}</Text>
      <TextInput
        style={styles.input}
        placeholder={stepGoal ? '예: 걷기·러닝' : '예: 정보처리기사, 홈트'}
        value={title}
        onChangeText={setTitle}
        maxLength={TITLE_MAX}
      />

      <Text style={styles.step}>2. 하루에 얼마나?</Text>
      {stepGoal ? <StepTargetPicker value={steps} onChange={setSteps} /> : <TargetPicker value={minutes} onChange={setMinutes} />}
      <Text style={styles.note}>
        매일 채우면 +{commitmentXp(target, 0)} XP, 못 채우면 {failHp} HP (이 목표만 있을 때)
      </Text>
      <Text style={[styles.note, tight && styles.warn]}>
        오늘부터 바로 정산됩니다 · 오늘 남은 시간 {formatMinutes(minutesLeftInDay)}
        {tight ? ' — 오늘 안에 못 채워요. 내일 아침에 추가하세요.' : ''}
      </Text>

      {stepGoal ? null : (
        <>
          <Text style={styles.step}>3. 어떤 보스와 싸울까요?</Text>
          <View style={styles.choice}>
            <Choice label="시험의 군주" on={mode === 'exam'} onPress={() => setMode('exam')} />
            <Choice label="시간의 군주" on={mode === 'open'} onPress={() => setMode('open')} />
            <Choice label="나중에" on={mode === 'none'} onPress={() => setMode('none')} />
          </View>
          <Text style={styles.note}>
            {mode === 'exam'
              ? '시험일이 있으면: 시험일까지 정한 시간을 채우는 보스. 못 채우면 도주합니다.'
              : mode === 'open'
                ? '시험일이 없으면: 정한 시간을 다 채운 날 쓰러지는 보스. 마감·도주가 없고, 쓰러지면 다음 보스를 또 부를 수 있어요.'
                : '보스는 나중에 목표 카드에서 소환할 수 있어요. 요일 보스는 그대로 나옵니다.'}
          </Text>
          {withBoss ? (
            <View style={styles.exam}>
              {exam ? (
                <>
                  <Text style={styles.label}>시험일 (YYYY-MM-DD, {formatDay(earliest)} 이후)</Text>
                  <TextInput style={styles.input} placeholder={earliest} value={deadline} onChangeText={setDeadline} />
                  {ISO_DAY.test(deadline) && !validDate ? (
                    <Text style={styles.warn}>시험일은 오늘부터 {BALANCE.bossMinDays}일 이후여야 합니다.</Text>
                  ) : null}
                </>
              ) : null}
              <Text style={styles.label}>
                {exam ? '시험까지 필요한' : '처치에 필요한'} 총 공부 시간 ({BALANCE.bossMinHours}~{BALANCE.bossMaxHours}시간)
              </Text>
              <TextInput
                style={styles.input}
                placeholder="100"
                keyboardType="number-pad"
                value={hours}
                onChangeText={setHours}
              />
              <Text style={styles.note}>
                남은 공부 시간이 {bossName(plan.deadline)} HP가 됩니다.
                {validHours ? ` 처치 보상: ${rewardText(plan)}` : ''}
              </Text>
            </View>
          ) : null}
        </>
      )}

      <Text style={styles.note}>추가한 목표는 지울 수 없어요. 그만두려면 목표 카드에서 "목표 끝내기"를 하세요.</Text>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          disabled={!ready}
          onPress={() => void save()}
          style={[styles.button, styles.primary, !ready && styles.disabled]}
        >
          <Text style={[styles.buttonText, styles.onPrimary]}>{withBoss ? '목표 추가 · 보스 소환' : '목표 추가'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onCancel} style={styles.button}>
          <Text style={styles.buttonText}>닫기</Text>
        </Pressable>
      </View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
    >
      <Text style={[styles.buttonText, on && styles.onPrimary]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  step: { fontSize: 15, fontWeight: '800', marginTop: 4 },
  label: { fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#8884', borderRadius: 8, padding: 12, backgroundColor: '#fff' },
  note: { opacity: 0.7, fontSize: 13 },
  warn: { color: '#c44', opacity: 1, fontWeight: '600' },
  choice: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#8886' },
  chipOn: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  exam: { gap: 8 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  button: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: '#8886' },
  primary: { flex: 1, alignItems: 'center', backgroundColor: '#2a7', borderColor: '#2a7' },
  disabled: { opacity: 0.45 },
  buttonText: { fontWeight: '700' },
  onPrimary: { color: '#fff' },
  message: { fontWeight: '600' },
});

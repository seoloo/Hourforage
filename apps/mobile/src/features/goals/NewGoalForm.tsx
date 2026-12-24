import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BALANCE, addDays, commitmentXp, kmToMinutes, settleGoalDay, stepsToMinutes } from '@rpg/core';
import { errorText } from '@rpg/api';
import { api } from '@/lib/api';
import { bossName, rewardText } from '@/features/boss/bossLabels';
import { formatDay, formatKm, formatMinutes, formatSteps } from '@/lib/format';
import { KmTargetPicker } from './KmTargetPicker';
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
 * Exercise goals take no boss and are measured through the Shortcuts automation:
 * a daily step goal ("8,000 steps or home workout 30 minutes", shares summed) and
 * a weekly running goal (km a week, settled on Sunday, from the next Monday).
 */

type BossMode = 'exam' | 'open' | 'none';
type Kind = 'study' | 'steps' | 'run';
export function NewGoalForm({
  localDay,
  minutesLeftInDay,
  maxHp,
  onCreated,
  onCancel,
}: {
  localDay: string;
  minutesLeftInDay: number;
  /** the character's max HP, for the failure preview */
  maxHp: number;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<Kind>('study');
  const stepGoal = kind === 'steps';
  const runGoal = kind === 'run';
  const exercise = stepGoal || runGoal;
  const [minutes, setMinutes] = useState(60);
  const [steps, setSteps] = useState(8000);
  const [withAlt, setWithAlt] = useState(true);
  const [alt, setAlt] = useState(30);
  const [km, setKm] = useState(10);
  const target = stepGoal ? stepsToMinutes(steps) : runGoal ? kmToMinutes(km) : minutes;
  const [mode, setMode] = useState<BossMode>('exam');
  const exam = !exercise && mode === 'exam';
  const withBoss = !exercise && mode !== 'none';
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
  const failHp = settleGoalDay({ targetMinutes: target, studiedMinutes: 0, streak: 0, maxHp }).hpDelta;
  const tight = !exercise && target > minutesLeftInDay;
  const ready =
    name.length > 0 && name.length <= TITLE_MAX && (!withBoss || (validHours && (!exam || validDate))) && !busy;
  const plan = { deadline: exam ? deadline : null, totalMinutes: hoursNum * 60 };

  const save = async () => {
    setBusy(true);
    let created = false;
    try {
      const goal = await api.goals.create({
        title: name,
        kind: exercise ? kind : 'certification',
        ...(exam ? { targetDate: deadline } : {}),
      });
      created = true;
      const from = stepGoal
        ? await api.goals.setStepTarget(goal.id, steps, withAlt ? alt : null)
        : runGoal
          ? await api.goals.setRunTarget(goal.id, km)
          : await api.goals.setDailyTarget(goal.id, minutes);
      if (withBoss) await api.bosses.setPlan(goal.id, exam ? deadline : null, hoursNum);
      setMessage(
        withBoss
          ? `'${goal.title}' 추가 · ${bossName(plan.deadline)} 소환 완료. 홈에서 공부를 시작하세요.`
          : stepGoal
            ? `'${goal.title}' 추가 완료. 오늘부터 하루 ${formatSteps(steps)}${withAlt ? ` 또는 홈트 ${formatMinutes(alt)}` : ''}입니다.`
            : runGoal
              ? `'${goal.title}' 추가 완료. ${formatDay(from)}부터 주 ${formatKm(km)}이고 매주 일요일에 정산해요.`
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
        <Choice label="공부 (시간)" on={kind === 'study'} onPress={() => setKind('study')} />
        <Choice label="걷기·홈트 (매일)" on={stepGoal} onPress={() => setKind('steps')} />
        <Choice label="러닝 (주간)" on={runGoal} onPress={() => setKind('run')} />
      </View>
      {stepGoal ? (
        <Text style={styles.note}>
          아이폰이 센 걸음 수와 홈트 시간을 비율로 합산해요(4,000/8,000보 + 홈트 15/30분 = 완료). 걸음 수는 "단축어 설정"의
          운동 보고 단축어로 들어와요. 보스는 없어요.
        </Text>
      ) : null}
      {runGoal ? (
        <Text style={styles.note}>
          나이키 런 클럽이 건강 앱에 남긴 달리기 거리를 월~일 합계로 재고, 일요일 정산에서 못 채웠으면 그날 실패예요. 다음 주
          월요일부터 시작하고, 바꾼 거리도 다음 주부터 적용돼요. 일시 중단은 다음 주부터 주 단위로 할 수 있어요.
        </Text>
      ) : null}
      <Text style={styles.step}>1. {exercise ? '목표 이름' : '무엇을 공부하나요?'}</Text>
      <TextInput
        style={styles.input}
        placeholder={stepGoal ? '예: 걷기·홈트' : runGoal ? '예: 러닝' : '예: 정보처리기사'}
        value={title}
        onChangeText={setTitle}
        maxLength={TITLE_MAX}
      />

      <Text style={styles.step}>2. {runGoal ? '일주일에 얼마나?' : '하루에 얼마나?'}</Text>
      {stepGoal ? (
        <>
          <StepTargetPicker value={steps} onChange={setSteps} />
          <View style={styles.choice}>
            <Choice label="홈트로 대신 가능" on={withAlt} onPress={() => setWithAlt(true)} />
            <Choice label="걸음 수만" on={!withAlt} onPress={() => setWithAlt(false)} />
          </View>
          {withAlt ? (
            <>
              <Text style={styles.label}>이만큼 홈트하면 목표 전체를 채운 걸로 쳐요</Text>
              <TargetPicker value={alt} onChange={setAlt} />
            </>
          ) : null}
        </>
      ) : runGoal ? (
        <KmTargetPicker value={km} onChange={setKm} />
      ) : (
        <TargetPicker value={minutes} onChange={setMinutes} />
      )}
      <Text style={styles.note}>
        {runGoal ? '매주' : '매일'} 채우면 +{commitmentXp(target, 0)} XP, 못 채우면 {failHp} HP (이 목표만 있을 때)
      </Text>
      {runGoal ? null : (
        <Text style={[styles.note, tight && styles.warn]}>
          오늘부터 바로 정산됩니다 · 오늘 남은 시간 {formatMinutes(minutesLeftInDay)}
          {tight ? ' — 오늘 안에 못 채워요. 내일 아침에 추가하세요.' : ''}
        </Text>
      )}

      {exercise ? null : (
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

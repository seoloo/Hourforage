import { useState } from 'react';
import { Button, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BALANCE } from '@rpg/core';
import { errorText } from '@rpg/api';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { bossName, rewardText } from './bossLabels';

/**
 * Summons the boss of a goal that has none yet, or the next one after an open
 * boss fell (BossPlanEditor changes a running one). With an exam date it is the
 * exam boss; without one it is the open boss (시간의 군주, total hours only).
 */
export function BossPlanForm({
  goalId,
  initialDeadline,
  onSaved,
}: {
  goalId: string;
  initialDeadline: string | null;
  onSaved: () => void;
}) {
  const [exam, setExam] = useState(initialDeadline !== null);
  const [deadline, setDeadline] = useState(initialDeadline ?? '');
  const [hours, setHours] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const hoursNum = Number.parseInt(hours, 10);
  const validHours =
    Number.isInteger(hoursNum) && hoursNum >= BALANCE.bossMinHours && hoursNum <= BALANCE.bossMaxHours;
  const validDate = !exam || /^\d{4}-\d{2}-\d{2}$/.test(deadline);
  const plan = { deadline: exam ? deadline : null, totalMinutes: hoursNum * 60 };

  const save = async () => {
    try {
      const from = await api.bosses.setPlan(goalId, exam ? deadline : null, hoursNum);
      setMessage(`저장됨. ${formatDay(from)}부터 적용됩니다.`);
      onSaved();
    } catch (e) {
      setMessage(errorText('보스 계획을 저장하지 못했습니다.', e));
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.choices}>
        <Choice label="시험일 있어요 · 시험의 군주" on={exam} onPress={() => setExam(true)} />
        <Choice label="시험일 없어요 · 시간의 군주" on={!exam} onPress={() => setExam(false)} />
      </View>
      {exam ? (
        <>
          <Text style={styles.label}>시험일 (YYYY-MM-DD)</Text>
          <TextInput style={styles.input} placeholder="2027-03-01" value={deadline} onChangeText={setDeadline} />
        </>
      ) : null}
      <Text style={styles.label}>
        {exam ? '시험까지 필요한' : '처치에 필요한'} 총 공부 시간 ({BALANCE.bossMinHours}~{BALANCE.bossMaxHours}시간)
      </Text>
      <TextInput style={styles.input} placeholder="100" keyboardType="number-pad" value={hours} onChangeText={setHours} />
      {validHours ? <Text>처치 보상: {rewardText(plan)}</Text> : null}
      <Text style={styles.note}>
        {exam
          ? `시험일은 오늘부터 ${BALANCE.bossMinDays}일 이후여야 합니다. 시험일까지 못 채우면 도주합니다.`
          : '마감이 없어 도주하지 않아요. 시간을 다 채운 날 정산 때 처치되고, 그 뒤 다음 보스를 또 부를 수 있어요.'}{' '}
        보스가 생긴 날부터의 공부만 피해로 들어갑니다.
      </Text>
      <Button title={`${bossName(plan.deadline)} 소환`} disabled={!validHours || !validDate} onPress={() => void save()} />
      {message ? <Text>{message}</Text> : null}
    </View>
  );
}

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.choice, on ? styles.choiceOn : null]}
    >
      <Text style={[styles.choiceText, on ? styles.choiceTextOn : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  choices: { gap: 6 },
  choice: { padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#8884' },
  choiceOn: { borderColor: '#7c3aed', backgroundColor: '#7c3aed14' },
  choiceText: { fontWeight: '600' },
  choiceTextOn: { color: '#6d28d9' },
  label: { fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#8884', borderRadius: 8, padding: 12 },
  note: { opacity: 0.7, fontSize: 13 },
});

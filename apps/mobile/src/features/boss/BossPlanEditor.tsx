import { useState } from 'react';
import { Button, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BALANCE } from '@rpg/core';
import { errorText, type BossStatus } from '@rpg/api';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { rewardText } from './bossLabels';

const TITLE_MAX = 80;

/**
 * "계획 변경" for a running boss: opens a panel to rename the goal and propose a
 * new exam date / total hours. The server decides when a plan applies: harder
 * plans today, easier ones (fewer hours, later date) tomorrow. An open boss
 * (no exam date) may gain one; an exam boss can't lose its date. Renaming
 * changes the name only.
 */
export function BossPlanEditor({ boss, onSaved }: { boss: BossStatus; onSaved: () => void }) {
  const initialHours = Math.round(boss.totalMinutes / 60);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(boss.title);
  const examBoss = boss.deadline !== null;
  const [deadline, setDeadline] = useState(boss.deadline ?? '');
  const [hours, setHours] = useState(String(initialHours));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const name = title.trim();
  const hoursNum = Number.parseInt(hours, 10);
  const validTitle = name.length >= 1 && name.length <= TITLE_MAX;
  const validHours =
    Number.isInteger(hoursNum) && hoursNum >= BALANCE.bossMinHours && hoursNum <= BALANCE.bossMaxHours;
  // an open boss may stay without a date: an empty field means none
  const nextDeadline = deadline.trim() === '' ? null : deadline.trim();
  const validDate = nextDeadline === null ? !examBoss : /^\d{4}-\d{2}-\d{2}$/.test(nextDeadline);
  const titleChanged = name !== boss.title;
  const planChanged = nextDeadline !== boss.deadline || hoursNum !== initialHours;

  const start = () => {
    // always start from what the server has now
    setTitle(boss.title);
    setDeadline(boss.deadline ?? '');
    setHours(String(initialHours));
    setMessage(null);
    setOpen(true);
  };

  const save = async () => {
    if (!titleChanged && !planChanged) {
      setMessage('바뀐 내용이 없어요. 이름이나 시험일, 총 공부 시간을 고친 뒤 저장하세요.');
      return;
    }
    setBusy(true);
    const done: string[] = [];
    try {
      if (titleChanged) {
        await api.goals.rename(boss.goalId, name);
        done.push(`이름을 '${name}'(으)로 바꿨어요.`);
      }
      if (planChanged) {
        const from = await api.bosses.setPlan(boss.goalId, nextDeadline, hoursNum);
        done.push(`새 계획은 ${formatDay(from)}부터 적용돼요.`);
      }
      setMessage(done.join(' '));
      setOpen(false);
      onSaved();
    } catch (e) {
      const prefix = done.length > 0 ? `${done.join(' ')} ` : '';
      setMessage(prefix + errorText('계획을 저장하지 못했습니다.', e));
      if (done.length > 0) onSaved();
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <View style={styles.root}>
        <Pressable accessibilityRole="button" onPress={start} style={styles.open}>
          <Text style={styles.openText}>계획·이름 변경</Text>
        </Pressable>
        {message ? <Text style={styles.message}>{message}</Text> : null}
      </View>
    );
  }

  return (
    <View style={[styles.root, styles.panel]}>
      <Text style={styles.label}>목표 이름</Text>
      <TextInput style={styles.input} value={title} onChangeText={setTitle} maxLength={TITLE_MAX} />
      <Text style={styles.label}>
        {examBoss ? '시험일 (YYYY-MM-DD)' : `시험일 (YYYY-MM-DD, 없으면 비워 두세요. 정하면 시험의 군주가 됩니다)`}
      </Text>
      <TextInput style={styles.input} placeholder="2027-03-01" value={deadline} onChangeText={setDeadline} />
      <Text style={styles.label}>
        {nextDeadline ? '시험까지 필요한' : '처치에 필요한'} 총 공부 시간 ({BALANCE.bossMinHours}~{BALANCE.bossMaxHours}시간)
      </Text>
      <TextInput style={styles.input} keyboardType="number-pad" value={hours} onChangeText={setHours} />
      {validHours ? (
        <Text>처치 보상: {rewardText({ deadline: nextDeadline, totalMinutes: hoursNum * 60 })}</Text>
      ) : null}
      <Text style={styles.note}>
        이름은 바로 바뀝니다. 시간을 늘리거나 시험일을 당기면 바로, 줄이거나 미루면 내일부터 적용됩니다.
        {examBoss
          ? ' 시험일은 없앨 수 없어요.'
          : ` 시험일을 새로 정하면 바로 적용되고(오늘부터 ${BALANCE.bossMinDays}일 이후), 다시 없앨 수 없어요.`}
      </Text>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button title="저장" disabled={busy || !validTitle || !validHours || !validDate} onPress={() => void save()} />
        </View>
        <View style={styles.flex}>
          <Button title="취소" color="#6b7280" disabled={busy} onPress={() => setOpen(false)} />
        </View>
      </View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  panel: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#8884' },
  label: { fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#8884', borderRadius: 8, padding: 12 },
  note: { opacity: 0.7, fontSize: 13 },
  actions: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  message: { fontSize: 13 },
  open: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#7c3aed88',
  },
  openText: { fontWeight: '600', color: '#6d28d9' },
});

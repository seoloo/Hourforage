import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { addDays } from '@rpg/core';
import type { GoalPause } from '@rpg/api';
import { formatDay } from '@/lib/format';
import { SmallButton } from './SmallButton';

const WEEKS = [1, 2, 3, 4] as const;

/** The Sunday ending the game week of `day`. */
function sundayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, (7 - weekday) % 7);
}

/**
 * Resting a weekly running goal: whole weeks only, from next Monday. The week
 * already running is settled as promised.
 */
export function RunPausePanel({
  pause,
  localDay,
  busy,
  onPause,
  onCancel,
}: {
  /** the pause still open on this goal, if any */
  pause: GoalPause | null;
  localDay: string;
  busy: boolean;
  /** lastDay is a Sunday; undefined: no last day (until resumed) */
  onPause: (lastDay: string | undefined) => void;
  onCancel: () => void;
}) {
  const thisSunday = sundayOf(localDay);
  // weeks are counted from the pause's first Monday, or from next Monday
  const running = pause !== null && pause.from <= localDay;
  const firstSunday = pause && !running ? sundayOf(pause.from) : addDays(thisSunday, 7);
  const [last, setLast] = useState(pause?.until ? addDays(pause.until, -1) : '');
  const choices = WEEKS.map((n) => ({ day: addDays(firstSunday, (n - 1) * 7), label: `${n}주` }));

  return (
    <View style={styles.panel}>
      <Text>
        {pause
          ? '쉬는 마지막 주를 바꿉니다. 그다음 월요일부터 자동으로 다시 시작해요.'
          : '다음 주 월요일부터 주 단위로 쉽니다. 이번 주 거리는 그대로 일요일에 정산돼요.'}
      </Text>
      <View style={styles.row}>
        {choices.map(({ day, label }) => (
          <Pressable
            key={day}
            accessibilityRole="button"
            onPress={() => setLast(day)}
            style={[styles.chip, last === day && styles.chipOn]}
          >
            <Text style={[styles.chipText, last === day && styles.chipTextOn]}>
              {label} · {formatDay(day)}까지
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <SmallButton label="이 날까지 쉬기" primary disabled={busy || !last} onPress={() => onPause(last)} />
        {pause?.until !== null ? (
          <SmallButton label={pause ? '마지막 날 없이 쉬기' : '기간 없이 쉬기'} disabled={busy} onPress={() => onPause(undefined)} />
        ) : null}
        <SmallButton label="취소" onPress={onCancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 8, paddingTop: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: '#8886' },
  chipOn: { backgroundColor: '#8a6420', borderColor: '#8a6420' },
  chipText: { fontWeight: '600', fontSize: 13 },
  chipTextOn: { color: '#fff' },
});

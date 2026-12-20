import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BALANCE, clampTargetSteps, minutesToSteps } from '@rpg/core';
import { formatSteps } from '@/lib/format';

const STEP = minutesToSteps(BALANCE.targetStepMinutes);
const MIN = minutesToSteps(BALANCE.minTargetMinutes);
const MAX = minutesToSteps(BALANCE.maxTargetMinutes);
const QUICK = [5000, 6000, 8000, 10000, 12000, 15000] as const;

/**
 * Daily steps for a step goal, typed or stepped by 1,000. Whatever is typed is
 * snapped to the nearest valid target, so `value` is always one the server accepts.
 */
export function StepTargetPicker({ value, onChange }: { value: number; onChange: (steps: number) => void }) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft((d) => (clampTargetSteps(Number.parseInt(d, 10)) === value ? d : String(value)));
  }, [value]);

  const set = (steps: number) => {
    const next = clampTargetSteps(steps);
    setDraft(String(next));
    onChange(next);
  };
  const type = (text: string) => {
    const digits = text.replace(/[^0-9]/g, '').slice(0, 5);
    setDraft(digits);
    const n = Number.parseInt(digits, 10);
    if (Number.isFinite(n)) onChange(clampTargetSteps(n));
  };

  const typed = Number.parseInt(draft, 10);
  const snapped = Number.isFinite(typed) && typed !== value;

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <Chip label="-1,000" disabled={value <= MIN} onPress={() => set(value - STEP)} />
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={type}
          onBlur={() => setDraft(String(value))}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={5}
          selectTextOnFocus
          accessibilityLabel="하루 목표 걸음 수"
        />
        <Text style={styles.unit}>보</Text>
        <Chip label="+1,000" disabled={value >= MAX} onPress={() => set(value + STEP)} />
      </View>
      <Text style={styles.hint}>
        {snapped ? `${formatSteps(value)}로 저장돼요 · ` : ''}1,000보 단위, {formatSteps(MIN)} ~ {formatSteps(MAX)}
      </Text>
      <View style={styles.row}>
        {QUICK.map((s) => (
          <Chip key={s} label={formatSteps(s)} on={s === value} onPress={() => set(s)} />
        ))}
      </View>
    </View>
  );
}

function Chip({ label, on = false, disabled = false, onPress }: { label: string; on?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[styles.chip, on && styles.chipOn, disabled && styles.disabled]}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  input: {
    width: 84,
    borderWidth: 1,
    borderColor: '#8884',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: '#fff',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  unit: { fontSize: 14 },
  hint: { fontSize: 12, opacity: 0.7 },
  chip: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: '#8885' },
  chipOn: { backgroundColor: '#2a7', borderColor: '#2a7' },
  chipText: { fontSize: 13 },
  chipTextOn: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.4 },
});

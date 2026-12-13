import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BALANCE, clampTargetMinutes } from '@rpg/core';
import { formatMinutes } from '@/lib/format';

const STEP = BALANCE.targetStepMinutes;
const QUICK = [30, 60, 90, 120, 180, 240] as const;

/**
 * Daily time in minutes, typed or stepped by 10. Whatever is typed is snapped to
 * the nearest valid target right away, so `value` is always one the server accepts.
 */
export function TargetPicker({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const [draft, setDraft] = useState(String(value));

  // follow outside changes (buttons, a reset by the parent) without fighting the typing
  useEffect(() => {
    setDraft((d) => (clampTargetMinutes(Number.parseInt(d, 10)) === value ? d : String(value)));
  }, [value]);

  const set = (minutes: number) => {
    const next = clampTargetMinutes(minutes);
    setDraft(String(next));
    onChange(next);
  };
  const type = (text: string) => {
    const digits = text.replace(/[^0-9]/g, '').slice(0, 4);
    setDraft(digits);
    const n = Number.parseInt(digits, 10);
    if (Number.isFinite(n)) onChange(clampTargetMinutes(n));
  };

  const typed = Number.parseInt(draft, 10);
  const snapped = Number.isFinite(typed) && typed !== value;

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <StepButton label={`-${STEP}분`} disabled={value <= BALANCE.minTargetMinutes} onPress={() => set(value - STEP)} />
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={type}
          onBlur={() => setDraft(String(value))}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={4}
          selectTextOnFocus
          accessibilityLabel="하루 목표 시간(분)"
        />
        <Text style={styles.unit}>분</Text>
        <StepButton label={`+${STEP}분`} disabled={value >= BALANCE.maxTargetMinutes} onPress={() => set(value + STEP)} />
      </View>
      <Text style={styles.hint}>
        {snapped ? `${formatMinutes(value)}으로 저장돼요 · ` : `${formatMinutes(value)} · `}
        {STEP}분 단위, {formatMinutes(BALANCE.minTargetMinutes)} ~ {formatMinutes(BALANCE.maxTargetMinutes)}
      </Text>
      <View style={styles.row}>
        {QUICK.map((m) => {
          const on = m === value;
          return (
            <Pressable
              key={m}
              onPress={() => set(m)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{formatMinutes(m)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function StepButton({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={[styles.chip, disabled && styles.disabled]}
    >
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  input: {
    width: 72,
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

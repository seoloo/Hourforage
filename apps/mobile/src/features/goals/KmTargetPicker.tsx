import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BALANCE, clampTargetKm, minutesToKm } from '@rpg/core';
import { formatKm } from '@/lib/format';

const MIN = minutesToKm(BALANCE.minTargetMinutes);
const MAX = minutesToKm(BALANCE.maxTargetMinutes);
const QUICK = [5, 8, 10, 15, 20, 30] as const;

/** Weekly running distance in whole km, typed or stepped by 1; always a value the server accepts. */
export function KmTargetPicker({ value, onChange }: { value: number; onChange: (km: number) => void }) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft((d) => (clampTargetKm(Number.parseInt(d, 10)) === value ? d : String(value)));
  }, [value]);

  const set = (km: number) => {
    const next = clampTargetKm(km);
    setDraft(String(next));
    onChange(next);
  };
  const type = (text: string) => {
    const digits = text.replace(/[^0-9]/g, '').slice(0, 2);
    setDraft(digits);
    const n = Number.parseInt(digits, 10);
    if (Number.isFinite(n)) onChange(clampTargetKm(n));
  };

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <Chip label="-1km" disabled={value <= MIN} onPress={() => set(value - 1)} />
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={type}
          onBlur={() => setDraft(String(value))}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={2}
          selectTextOnFocus
          accessibilityLabel="주간 목표 거리(km)"
        />
        <Text style={styles.unit}>km / 주</Text>
        <Chip label="+1km" disabled={value >= MAX} onPress={() => set(value + 1)} />
      </View>
      <Text style={styles.hint}>1km 단위, {formatKm(MIN)} ~ {formatKm(MAX)}</Text>
      <View style={styles.row}>
        {QUICK.map((k) => (
          <Chip key={k} label={formatKm(k)} on={k === value} onPress={() => set(k)} />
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
    width: 60,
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

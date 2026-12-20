import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BALANCE } from '@rpg/core';
import { bmi, bmiLabel, normalRange } from './bmi';
import { useBody } from './useBody';
import { WeightChart } from './WeightChart';

const RANGES = [30, 90] as const;

/** Today's weight, the BMI and a 30/90-day chart over the normal BMI band. */
export function WeightCard() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const { body, busy, error, log } = useBody(days);
  const [text, setText] = useState('');

  const todayKg = body?.weights.find((w) => w.day === body.today)?.kg ?? null;
  const latest = body?.weights.at(-1) ?? null;
  const height = body?.heightCm ?? null;
  const value = Number(text.replace(',', '.'));
  const valid = text.trim() !== '' && Number.isFinite(value) && value >= 20 && value <= 300;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>몸무게</Text>
      <Text style={styles.muted}>
        매일 기록하면 매력 +{BALANCE.abilityWeightLogged}, BMI 정상(또는 7일 평균이 정상 쪽으로 가는 중)이면 +{BALANCE.abilityBmi},
        멀어지면 -{BALANCE.abilityBmi}. {BALANCE.abilityDecayAfterDays}일 넘게 안 적으면 -{BALANCE.abilityDecay}.
      </Text>

      {latest && height ? (
        <Text style={styles.big}>
          {latest.kg.toFixed(1)}kg · BMI {bmi(latest.kg, height).toFixed(1)} ({bmiLabel(bmi(latest.kg, height))})
        </Text>
      ) : null}
      {height ? (
        <Text style={styles.muted}>
          키 {height}cm · 정상 체중 {normalRange(height).min.toFixed(1)}~{normalRange(height).max.toFixed(1)}kg
        </Text>
      ) : (
        <Text style={styles.muted}>키가 등록되지 않아 BMI는 계산하지 않아요.</Text>
      )}

      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder={todayKg !== null ? `오늘 ${todayKg.toFixed(1)}kg` : '오늘 몸무게 (kg)'}
          keyboardType="decimal-pad"
          inputMode="decimal"
        />
        <Pressable
          accessibilityRole="button"
          disabled={!valid || busy}
          onPress={() => void log(value).then((ok) => ok && setText(''))}
          style={[styles.button, !valid || busy ? styles.disabled : null]}
        >
          <Text style={styles.buttonText}>{todayKg !== null ? '고치기' : '기록'}</Text>
        </Pressable>
      </View>

      <View style={styles.row}>
        {RANGES.map((r) => (
          <Pressable key={r} onPress={() => setDays(r)} style={[styles.tab, days === r ? styles.tabOn : null]}>
            <Text style={days === r ? styles.tabTextOn : null}>{r}일</Text>
          </Pressable>
        ))}
      </View>
      {body ? (
        <WeightChart weights={body.weights} days={days} today={body.today} normal={height ? normalRange(height) : null} />
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#8884', gap: 8 },
  title: { fontSize: 16, fontWeight: '700' },
  big: { fontSize: 18, fontWeight: '800' },
  muted: { opacity: 0.7, fontSize: 13 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderColor: '#8888', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16 },
  button: { paddingVertical: 9, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#f76b15' },
  buttonText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.4 },
  tab: { paddingVertical: 4, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: '#8886' },
  tabOn: { backgroundColor: '#8884' },
  tabTextOn: { fontWeight: '700' },
  error: { color: '#d33' },
});

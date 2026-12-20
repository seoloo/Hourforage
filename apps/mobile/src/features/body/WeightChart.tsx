import { StyleSheet, Text, View } from 'react-native';

const HEIGHT = 140;

/**
 * Daily weights as dots on a day axis, over a green band for the normal BMI range.
 * Plain Views: one column per day, so no chart library is needed.
 */
export function WeightChart({
  weights,
  days,
  today,
  normal,
}: {
  weights: { day: string; kg: number }[];
  days: number;
  today: string;
  normal: { min: number; max: number } | null;
}) {
  if (weights.length === 0) return <Text style={styles.empty}>아직 기록이 없어요.</Text>;

  const values = weights.map((w) => w.kg).concat(normal ? [normal.min, normal.max] : []);
  const lo = Math.floor(Math.min(...values) - 1);
  const hi = Math.ceil(Math.max(...values) + 1);
  const y = (kg: number) => HEIGHT - ((kg - lo) / (hi - lo)) * HEIGHT;
  const end = Date.parse(`${today}T00:00:00Z`);
  const byDay = new Map(weights.map((w) => [w.day, w.kg]));
  const cols = Array.from({ length: days }, (_, i) => {
    const d = new Date(end - (days - 1 - i) * 86400000).toISOString().slice(0, 10);
    return byDay.get(d) ?? null;
  });

  return (
    <View style={styles.wrap}>
      <View style={styles.axis}>
        <Text style={styles.tick}>{hi}</Text>
        <Text style={styles.tick}>{lo}</Text>
      </View>
      <View style={styles.plot}>
        {normal ? (
          <View
            style={[
              styles.band,
              { top: Math.max(y(normal.max), 0), height: Math.max(y(normal.min) - Math.max(y(normal.max), 0), 0) },
            ]}
          />
        ) : null}
        <View style={styles.cols}>
          {cols.map((kg, i) => (
            <View key={i} style={styles.col}>
              {kg === null ? null : <View style={[styles.dot, { top: y(kg) - 4 }]} />}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', gap: 6 },
  axis: { height: HEIGHT, justifyContent: 'space-between' },
  tick: { fontSize: 11, opacity: 0.6, fontVariant: ['tabular-nums'] },
  plot: { flex: 1, height: HEIGHT, borderLeftWidth: 1, borderBottomWidth: 1, borderColor: '#8886' },
  band: { position: 'absolute', left: 0, right: 0, backgroundColor: '#30a46c33' },
  cols: { flex: 1, flexDirection: 'row' },
  col: { flex: 1, height: HEIGHT, alignItems: 'center' },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: '#f76b15' },
  empty: { opacity: 0.6 },
});

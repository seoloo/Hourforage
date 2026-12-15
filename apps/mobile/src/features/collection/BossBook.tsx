import { Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { BOSS, BOSS_ENRAGED, DAILY_BOSSES, OVERTIME_BOSSES } from '@/features/art/images';
import { LORD_RAGE_MINUTES, OVERTIME_BOSS_MINUTES } from '@/features/raid/raidModel';
import { TileGrid } from './TileGrid';

interface BossEntry {
  key: string;
  image: ImageSourcePropType;
  name: string;
  /** when it shows up */
  when: string;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

const LORD: BossEntry[] = [
  { key: 'lord', image: BOSS, name: '시험의 군주', when: '시험일 보스 · 추가 전투를 다 잡으면 등장' },
  {
    key: 'lord-enraged',
    image: BOSS_ENRAGED,
    name: '분노한 시험의 군주',
    when: `등장 후 ${LORD_RAGE_MINUTES}분 더 공부하거나 시험 7일 전 진도가 늦으면`,
  },
  { key: 'lord-open', image: BOSS, name: '시간의 군주', when: '시험일 없는 목표의 보스 · 정한 시간을 다 채우면 처치' },
];
const DAILY: BossEntry[] = DAILY_BOSSES.map((b, i) => ({
  key: `daily-${i}`,
  image: b.image,
  name: b.name,
  when: `${WEEKDAYS[i] ?? ''}요일 오늘의 보스`,
}));
const OVERTIME: BossEntry[] = OVERTIME_BOSSES.map((b, i) => ({
  key: `overtime-${i}`,
  image: b.image,
  name: b.name,
  when: `추가 전투 ${i + 1}번째 (초과 ${i * OVERTIME_BOSS_MINUTES}~${(i + 1) * OVERTIME_BOSS_MINUTES}분)`,
}));

function BossTile({ boss, width }: { boss: BossEntry; width: number }) {
  return (
    <View style={[styles.card, { width }]}>
      <Image
        source={boss.image}
        style={{ width: width - INSET, height: width - INSET }}
        resizeMode="contain"
        accessibilityLabel={boss.name}
      />
      <Text style={styles.name} numberOfLines={1}>
        {boss.name}
      </Text>
      <Text style={styles.when} numberOfLines={2}>
        {boss.when}
      </Text>
    </View>
  );
}

function Section({ title, note, bosses }: { title: string; note: string; bosses: BossEntry[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{title}</Text>
      <Text style={styles.note}>{note}</Text>
      <TileGrid items={bosses} render={(b, w) => <BossTile key={b.key} boss={b} width={w} />} />
    </View>
  );
}

/** Every boss of the home raid: the exam lord, the weekday bosses and the overtime foes. */
export function BossBook() {
  return (
    <View style={styles.root}>
      <Section title="군주" note="목표에 소환하는 최종 보스. 시험일이 있으면 시험의 군주, 없으면 시간의 군주." bosses={LORD} />
      <Section title="오늘의 보스" note="요일마다 바뀌는 보스. HP는 그날 약속한 공부 시간." bosses={DAILY} />
      <Section
        title="추가 전투"
        note={`할당량을 다 채운 뒤 ${OVERTIME_BOSS_MINUTES}분마다 차례로 나오는 보스.`}
        bosses={OVERTIME}
      />
    </View>
  );
}

/** card padding + border on both sides */
const INSET = 2 * (6 + 2);

const styles = StyleSheet.create({
  root: { gap: 20 },
  section: { gap: 8 },
  heading: { fontSize: 16, fontWeight: '700' },
  note: { opacity: 0.7, fontSize: 13 },
  card: { borderWidth: 2, borderColor: '#a8875a', borderRadius: 12, padding: 6, alignItems: 'center', gap: 2 },
  name: { fontSize: 13, fontWeight: '700' },
  when: { fontSize: 11, opacity: 0.7, textAlign: 'center' },
});

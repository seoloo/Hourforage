import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BALANCE, HERO_IDS, levelForXp, levelProgress, maxHpForLevel, xpAtLevelStart, type CharacterState } from '@rpg/core';
import type { BossStatus, CollectionEntry, Goal, ReadingStatus, TodayStatus } from '@rpg/api';
import { MilestoneOverlay } from '@/features/character/MilestoneOverlay';
import type { ShownMilestone } from '@/features/character/useMilestones';
import { companionSlots, pickCompanions } from '@/features/collection/companion';
import type { DetoxState } from '@/features/detox/useDetox';
import { HomeHud } from '@/features/home/HomeHud';
import { HomePanel, type PanelTab } from '@/features/home/HomePanel';
import { PowerSaveScreen } from '@/features/power/PowerSaveScreen';
import { usePowerSave } from '@/features/power/usePowerSave';
import { BossArena } from '@/features/raid/BossArena';
import { useRaidClock } from '@/features/raid/useRaidClock';
import { SettlementReveal } from '@/features/reveal/SettlementReveal';
import type { Reveal } from '@/features/reveal/useSettlementReveal';

const TARGET_MIN = 120;
const HEARTBEAT_MS = 60_000;

const FAKE_BOSS: BossStatus = {
  goalId: 'dev-goal',
  title: '정보처리기사',
  status: 'active',
  startedOn: '2026-11-01',
  deadline: '2026-12-20',
  totalMinutes: 100 * 60,
  damageMinutes: 37 * 60,
  daysLeft: 6,
  enraged: false,
  round: 1,
  rewardXp: 1300,
  rewardCollectible: null,
  pending: null,
};

const FAKE_GOALS: Goal[] = [
  { id: 'dev-goal', title: '정보처리기사', kind: 'certification', targetDate: '2026-12-20', status: 'active', closedFrom: null, pause: null },
];

const FAKE_DETOX: DetoxState = {
  detox: null,
  loaded: true,
  busy: false,
  error: null,
  now: 0,
  start: async () => {},
  extend: async () => {},
};

const FAKE_COLLECTION: CollectionEntry[] = [
  { id: 'fox_focus', name: '집중 여우', rarity: 'rare', count: 2, firstObtained: '2026-11-20' },
  { id: 'dragon_deadline', name: '마감 드래곤', rarity: 'epic', count: 1, firstObtained: '2026-11-25' },
  { id: 'slime_ink', name: '잉크 슬라임', rarity: 'common', count: 5, firstObtained: '2026-11-10' },
];

const FAKE_REVEAL: Reveal = {
  events: [
    { occurredAt: '2026-12-01T00:00:00Z', xpDelta: 520, hpDelta: 20, reason: 'day_success', detail: null },
    { occurredAt: '2026-12-01T00:00:01Z', xpDelta: 60, hpDelta: 0, reason: 'combo_bonus', detail: null },
  ],
  newItems: [
    { id: 'dragon_deadline', name: '마감 드래곤', rarity: 'epic', count: 1, firstObtained: '2026-12-01' },
    { id: 'crown_pass', name: '합격의 왕관', rarity: 'legendary', count: 1, firstObtained: '2026-12-01' },
  ],
  seenAt: '2026-12-01T00:00:01Z',
  snapshot: {},
};

function Btn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.btn} onPress={onPress}>
      <Text style={styles.btnText}>{label}</Text>
    </Pressable>
  );
}

function characterAt(level: number, hp: number, heroId: string | null): CharacterState {
  const maxHp = maxHpForLevel(level);
  return { level, xpTotal: xpAtLevelStart(level) + 40, hp: Math.min(hp, maxHp), maxHp, streak: 3, deaths: 0, heroId };
}

/**
 * Dev-only stage for the home raid: fake numbers, no server calls, so the
 * effects can be watched without starting a real (scored) study session.
 * A fake "heartbeat" credits a minute every 60 s while fighting.
 */
export function ScenePlayground() {
  const [level, setLevel] = useState(6);
  const [heroIndex, setHeroIndex] = useState(-1);
  const heroId = HERO_IDS[heroIndex] ?? null;
  const [hp, setHp] = useState(80);
  const [fighting, setFighting] = useState(false);
  const [studied, setStudied] = useState(37);
  const [fetchedAt, setFetchedAt] = useState(() => Date.now());
  const [boss, setBoss] = useState<'none' | 'calm' | 'enraged'>('calm');
  const [planMinutes, setPlanMinutes] = useState(FAKE_BOSS.totalMinutes);
  const [milestone, setMilestone] = useState<ShownMilestone | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [tab, setTab] = useState<PanelTab>('today');
  // fake reading: seconds of this reading, earlier reading today, when last "fetched"
  const [reading, setReading] = useState<{ read: number; before: number; at: number } | null>(null);
  const readBy = (seconds: number) =>
    setReading((r) => (r ? { ...r, read: r.read + seconds, at: Date.now() } : r));

  const credit = (minutes: number) => {
    setStudied((m) => m + minutes);
    setFetchedAt(Date.now());
  };

  useEffect(() => {
    if (!fighting) return;
    const timer = setInterval(() => credit(1), HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [fighting]);

  const readingOn = reading !== null;
  useEffect(() => {
    if (!readingOn) return;
    const timer = setInterval(() => readBy(60), HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [readingOn]);
  const blockS = BALANCE.readingBlockMinutes * 60;
  const readingStatus: ReadingStatus | null = reading
    ? {
        session: { id: 'dev-reading', startedAt: '2026-12-01T00:00:00Z', creditedSeconds: reading.read },
        todayBlocks: Math.min(BALANCE.readingDailyBlockCap, Math.floor((reading.before + reading.read) / blockS)),
        todaySeconds: reading.before + reading.read,
      }
    : null;

  const today: TodayStatus = {
    localDay: '2026-12-01',
    dayEndsAt: '2026-12-02T00:00:00Z',
    minutesLeftInDay: 600,
    remainingMinutes: Math.max(0, TARGET_MIN - studied),
    slackMinutes: 600 - Math.max(0, TARGET_MIN - studied),
    goals: [
      {
        goalId: 'dev-goal',
        title: '정보처리기사',
        kind: 'certification',
        altMinutes: null,
        targetMinutes: TARGET_MIN,
        studiedMinutes: studied,
        remainingMinutes: Math.max(0, TARGET_MIN - studied),
      },
    ],
    runs: [],
  };
  const bosses =
    boss === 'none'
      ? []
      : [{ ...FAKE_BOSS, enraged: boss === 'enraged', totalMinutes: planMinutes, damageMinutes: FAKE_BOSS.damageMinutes + studied }];
  const raid = useRaidClock({
    today,
    todayFetchedAt: fetchedAt,
    bosses,
    bossesFetchedAt: fetchedAt,
    activeGoalId: fighting ? 'dev-goal' : null,
    focusGoalId: 'dev-goal',
    level,
    reading: readingStatus && reading ? { status: readingStatus, fetchedAt: reading.at } : null,
  });
  const character = characterAt(level, hp, heroId);
  const progress = levelProgress(character.xpTotal);
  const companions = useMemo(() => pickCompanions(FAKE_COLLECTION, companionSlots(level)), [level]);
  const power = usePowerSave(fighting || readingOn);

  return (
    <View
      style={styles.root}
      onStartShouldSetResponderCapture={() => {
        power.poke();
        return false;
      }}
    >
      <HomeHud character={character} progress={progress} studiedToday={studied} safeTop={0} />
      <View style={styles.arena}>
        {power.asleep ? null : (
          <BossArena
            character={character}
            progress={progress}
            view={raid}
            fighting={fighting || readingOn}
            companions={companions}
            modes={{
              reading: readingOn,
              canRead: !fighting,
              onRead: () => setReading((r) => (r ? null : { read: 0, before: 0, at: Date.now() })),
              canSleep: fighting || readingOn,
              onPowerSave: power.sleep,
            }}
          />
        )}
      </View>
      <View style={styles.home}>
        <HomePanel
          tab={tab}
          onTab={setTab}
          goals={FAKE_GOALS}
          resting={[]}
          today={today}
          bosses={bosses}
          detox={FAKE_DETOX}
          activeGoalId={fighting ? 'dev-goal' : null}
          selectedGoalId="dev-goal"
          onSelect={() => {}}
          onStart={() => setFighting(true)}
          onEnd={() => setFighting(false)}
          reading={readingOn}
          errors={[]}
        />
      </View>
      <ScrollView style={styles.devBox} contentContainerStyle={styles.panel}>
        <Text style={styles.info}>
          {fighting ? '공부 중' : '쉬는 중'} · 오늘 {studied}/{TARGET_MIN}분 · Lv.{level} (xp {levelForXp(character.xpTotal)})
        </Text>
        <View style={styles.row}>
          <Btn label={fighting ? '세션 끝' : '세션 시작'} onPress={() => setFighting((f) => !f)} />
          <Btn label="+1분" onPress={() => credit(1)} />
          <Btn label="+30분" onPress={() => credit(30)} />
          <Btn label="할당량 채우기" onPress={() => credit(Math.max(1, TARGET_MIN - studied))} />
          <Btn label="초기화" onPress={() => { setStudied(0); setFetchedAt(Date.now()); }} />
          <Btn label="HP -12" onPress={() => setHp((h) => Math.max(0, h - 12))} />
          <Btn label="HP +10" onPress={() => setHp((h) => h + 10)} />
          <Btn label="레이드 HP 0" onPress={() => setPlanMinutes(FAKE_BOSS.damageMinutes + studied)} />
          <Btn label="레이드 +10시간" onPress={() => setPlanMinutes((m) => m + 600)} />
          <Btn label={`보스: ${boss}`} onPress={() => setBoss((b) => (b === 'none' ? 'calm' : b === 'calm' ? 'enraged' : 'none'))} />
          <Btn label="Lv 1" onPress={() => setLevel(1)} />
          <Btn label="Lv 10" onPress={() => setLevel(10)} />
          <Btn label="Lv 20" onPress={() => setLevel(20)} />
          <Btn label="Lv 30" onPress={() => setLevel(30)} />
          <Btn label={`캐릭터: ${heroId ?? '기본'}`} onPress={() => setHeroIndex((i) => (i + 1 >= HERO_IDS.length ? -1 : i + 1))} />
          <Btn label="레벨업 연출" onPress={() => setMilestone({ milestone: { kind: 'level_up', from: level, to: level + 1 }, xpLost: null, reset: false, heroId })} />
          <Btn label="사망 연출" onPress={() => setMilestone({ milestone: { kind: 'death', times: 1, level }, xpLost: 420, reset: false, heroId })} />
          <Btn label="리셋 연출" onPress={() => setMilestone({ milestone: { kind: 'death', times: 1, level: 1 }, xpLost: 5200, reset: true, heroId })} />
          <Btn label="정산 연출" onPress={() => setReveal(FAKE_REVEAL)} />
          <Btn label="절전 모드" onPress={power.sleep} />
          <Btn label="독서 +5분" onPress={() => readBy(300)} />
          <Btn label="독서 상한 직전" onPress={() => setReading((r) => (r ? { ...r, before: 17 * blockS - r.read + 540, at: Date.now() } : r))} />
        </View>
      </ScrollView>
      <PowerSaveScreen visible={power.asleep} view={raid} onWake={power.wake} />
      <SettlementReveal reveal={reveal} onClose={() => setReveal(null)} />
      <MilestoneOverlay shown={milestone} onClose={() => setMilestone(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#140f22' },
  arena: { height: 400 },
  home: { height: 196 },
  devBox: { maxHeight: 120 },
  panel: { padding: 12, gap: 10, backgroundColor: '#f5f1e8' },
  info: { fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  btn: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: '#2b2140' },
  btnText: { color: '#fff', fontWeight: '700' },
});

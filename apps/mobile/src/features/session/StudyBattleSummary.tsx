import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FX, RAID_ICON } from '@/features/art/images';
import { TrailBar } from '@/features/raid/TrailBar';
import { NATIVE } from '@/features/scene/motion';
import { GameButton } from '@/features/theme/GameButton';
import { C, F, G, frame, titled } from '@/features/theme/theme';
import { dDayText } from '@/features/boss/bossLabels';
import { formatMinutes } from '@/lib/format';
import { FIRST_CHECKPOINT_PERCENT, type StudyBattleResult } from './studyBattleResult';

function formatStudyTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  if (minutes === 0) return `${remainder}초`;
  return remainder === 0 ? formatMinutes(minutes) : `${formatMinutes(minutes)} ${remainder}초`;
}

export function StudyBattleSummary({ result, onClose }: { result: StudyBattleResult; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.panel} accessibilityViewIsModal>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>공부 결과</Text>
              {result.goalTitle ? <Text style={styles.detail}>{result.goalTitle}</Text> : null}
              <Text style={styles.credited}>{formatStudyTime(result.creditedSeconds)}</Text>
              <Text style={styles.detail}>이번 게임 날 세션 인정 시간</Text>
            </View>
            {result.day ? <DailyProgress day={result.day} goal={result.goal} /> : null}
            {result.raid ? <RaidProgress raid={result.raid} /> : null}
            {result.progressUnavailable ? <Text style={styles.detail}>일부 진척을 불러오지 못했습니다.</Text> : null}
          </ScrollView>
          <GameButton label="확인" tone="yellow" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function DailyProgress({ day, goal }: { day: NonNullable<StudyBattleResult['day']>; goal: StudyBattleResult['goal'] }) {
  const otherMinutes = day.remainingMinutes - (goal?.remainingMinutes ?? 0);
  return (
    <View style={styles.section}>
      <View style={styles.row}>
        <Text style={styles.label}>이 목표의 오늘 약속</Text>
        {goal ? <Text style={styles.value}>{goal.studiedMinutes} / {goal.targetMinutes}분</Text> : null}
      </View>
      {goal && goal.targetMinutes > 0 ? (
        <TrailBar height={8} ratio={goal.studiedMinutes / goal.targetMinutes} color={C.green} trail={false} />
      ) : null}
      {goal ? (
        <Text style={styles.detail}>
          {goal.remainingMinutes > 0 ? `${formatMinutes(goal.remainingMinutes)} 남음` : '이 목표 달성'}
        </Text>
      ) : <Text style={styles.detail}>오늘 약속 없음</Text>}
      {otherMinutes > 0 ? <Text style={styles.detail}>다른 목표 {formatMinutes(otherMinutes)} 남음</Text> : null}
      {day.goalCount > 0 && day.remainingMinutes === 0 ? <Text style={styles.success}>오늘 약속 모두 달성</Text> : null}
    </View>
  );
}

function RaidProgress({ raid }: { raid: NonNullable<StudyBattleResult['raid']> }) {
  const { status, remainingMinutes, checkpointRemaining } = raid;
  let detail: string;
  const lord = raid.daysLeft === null ? '시간의 군주' : '시험의 군주';
  if (status === 'defeated') detail = `${lord} 처치`;
  else if (status === 'fled') detail = `${lord} 도주`;
  else if (remainingMinutes === 0) {
    detail = raid.daysLeft === null
      ? '계획 시간 달성 · 오늘 정산 때 처치됩니다.'
      : '계획 시간 달성 · 목표를 끝내면 클리어됩니다.';
  } else if (checkpointRemaining > 0) {
    detail = `첫 관문 ${FIRST_CHECKPOINT_PERCENT}% · 갑옷 파괴까지 ${formatMinutes(checkpointRemaining)}`;
  }
  else detail = `갑옷 파괴 · 처치까지 ${formatMinutes(remainingMinutes)}`;

  return (
    <View style={styles.section}>
      <View style={styles.row}>
        <Text style={styles.label}>
          {raid.daysLeft === null ? '보스 레이드' : '시험 레이드'}
          {status === 'active' && raid.daysLeft !== null ? ` · ${dDayText(raid.daysLeft) ?? ''}` : ''}
        </Text>
        <Text style={styles.value}>{raid.percent}%</Text>
      </View>
      <View style={styles.raidBar}>
        <TrailBar height={8} ratio={raid.percent / 100} color={C.purple} trail={false} />
        <View pointerEvents="none" style={[styles.checkpointMark, checkpointRemaining === 0 && styles.checkpointOn]} />
      </View>
      <Text style={styles.detail}>{detail}</Text>
      {raid.checkpointCrossed ? <CheckpointBanner /> : null}
    </View>
  );
}

function CheckpointBanner() {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(pulse, {
      toValue: 1,
      duration: 620,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE,
    });
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  return (
    <View style={styles.banner}>
      <View style={styles.badge}>
        <Animated.Image
          source={FX.lightBurst}
          resizeMode="contain"
          style={[
            styles.burst,
            {
              opacity: pulse.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.2, 0.9, 0.25] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.35] }) }],
            },
          ]}
        />
        <Image source={RAID_ICON} style={styles.icon} resizeMode="contain" />
      </View>
      <View style={styles.bannerCopy}>
        <Text style={styles.bannerTitle}>첫 관문 돌파</Text>
        <Text style={styles.detail}>군주의 갑옷을 파괴했습니다.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#0f0b08dc' },
  panel: { ...frame, width: '100%', maxWidth: 380, maxHeight: '100%', padding: 14, gap: G.gap },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 12, paddingBottom: 4 },
  header: { alignItems: 'center', gap: 4, paddingVertical: 6 },
  title: { ...titled(22), textAlign: 'center' },
  credited: { ...titled(28), color: C.accent, textAlign: 'center', fontVariant: ['tabular-nums'] },
  section: { gap: 7, padding: 12, backgroundColor: C.panel, borderRadius: 8, borderWidth: 1, borderColor: C.line },
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: G.gap, rowGap: 3, alignItems: 'baseline', justifyContent: 'space-between' },
  label: { ...titled(14) },
  value: { color: C.accent, fontFamily: F.body, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  detail: { color: C.mute, fontFamily: F.body, fontSize: 13, lineHeight: 19 },
  success: { color: C.green, fontFamily: F.body, fontSize: 13, fontWeight: '800' },
  raidBar: { position: 'relative' },
  checkpointMark: { position: 'absolute', left: `${FIRST_CHECKPOINT_PERCENT}%`, top: -1, bottom: -1, width: 2, backgroundColor: C.gold3 },
  checkpointOn: { backgroundColor: C.accent },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, backgroundColor: C.plate1, borderColor: C.gold, borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  badge: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  burst: { position: 'absolute', width: 50, height: 50, tintColor: C.accent },
  icon: { width: 32, height: 32 },
  bannerCopy: { flex: 1, gap: 2 },
  bannerTitle: { ...titled(16), color: C.accent },
});

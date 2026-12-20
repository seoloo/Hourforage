import { ScrollView, StyleSheet, Text } from 'react-native';
import { AbilitiesCard } from '@/features/abilities/AbilitiesCard';
import { WeightCard } from '@/features/body/WeightCard';
import { CharacterCard } from '@/features/character/CharacterCard';
import { StatEventRow } from '@/features/character/StatEventRow';
import { useCharacter } from '@/features/character/useCharacter';
import { useStatEvents } from '@/features/character/useStatEvents';
import { DeliveryQuitCard } from '@/features/delivery/DeliveryQuitCard';
import { HardModeToggle } from '@/features/hardmode/HardModeToggle';
import { ScreenLinks } from '@/features/menu/ScreenLinks';
import { QuotaReminderToggle } from '@/features/notifications/QuotaReminderToggle';
import { PowerSaveCard } from '@/features/power/PowerSaveCard';
import { StudyKeywordsCard } from '@/features/studyVideo/StudyKeywordsCard';

export default function CharacterScreen() {
  const { character, progress, error } = useCharacter();
  const { events, error: eventsError } = useStatEvents();

  return (
    <ScrollView contentContainerStyle={styles.root}>
      {character && progress ? (
        <CharacterCard character={character} progress={progress} size="large" />
      ) : (
        <Text>{error ?? '불러오는 중...'}</Text>
      )}
      <AbilitiesCard />
      <WeightCard />
      <ScreenLinks />
      <HardModeToggle />
      <DeliveryQuitCard />
      <StudyKeywordsCard />
      <QuotaReminderToggle />
      <PowerSaveCard />
      <Text style={styles.heading}>최근 기록 (XP·HP가 바뀐 이유)</Text>
      {eventsError ? <Text style={styles.error}>{eventsError}</Text> : null}
      {events?.length === 0 ? <Text style={styles.empty}>아직 기록이 없습니다.</Text> : null}
      {events?.map((e, i) => <StatEventRow key={`${e.occurredAt}-${i}`} event={e} />)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: 16, gap: 8 },
  heading: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  empty: { opacity: 0.6 },
  error: { color: '#d33' },
});

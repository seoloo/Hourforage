import { useEffect, useRef, useState } from 'react';
import { Animated, Button, Easing, Image, ImageBackground, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CollectionEntry, StatEvent } from '@rpg/api';
import { FX, RARITY_COLOR, RARITY_LABEL, SCENE, collectibleImage } from '@/features/art/images';
import { eventLabel } from '@/features/character/eventLabels';
import { Particles, useParticles } from '@/features/scene/Particles';
import { NATIVE, shake, useSpin } from '@/features/scene/motion';
import type { Reveal } from './useSettlementReveal';

const STAGGER_MS = 350;
const CHEST_OPENS_AT_MS = 900;
/** Only the latest results get a row; older ones are counted in one line. */
const MAX_ROWS = 6;

function useEntrance(index: number) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.delay(CHEST_OPENS_AT_MS + 300 + index * STAGGER_MS),
      Animated.spring(v, { toValue: 1, friction: 6, useNativeDriver: NATIVE }),
    ]).start();
  }, [v, index]);
  return v;
}

function ResultRow({ event, index }: { event: StatEvent; index: number }) {
  const v = useEntrance(index);
  const good = event.reason !== 'day_fail';
  return (
    <Animated.View
      style={[
        styles.row,
        { opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) }] },
      ]}
    >
      <Text style={styles.rowMark}>{good ? '✓' : '✗'}</Text>
      <Text style={styles.rowLabel}>{eventLabel(event.reason)}</Text>
      <Text style={styles.rowDelta}>
        {event.xpDelta !== 0 ? `XP ${event.xpDelta > 0 ? '+' : ''}${event.xpDelta} ` : ''}
        {event.hpDelta !== 0 ? `HP ${event.hpDelta > 0 ? '+' : ''}${event.hpDelta}` : ''}
      </Text>
    </Animated.View>
  );
}

function ItemPop({ item, index }: { item: CollectionEntry; index: number }) {
  const v = useEntrance(index);
  const image = collectibleImage(item.id);
  const color = RARITY_COLOR[item.rarity];
  const shiny = item.rarity === 'epic' || item.rarity === 'legendary';
  const spin = useSpin(item.rarity === 'legendary' ? 4000 : 7000, shiny);
  return (
    <Animated.View
      style={[
        styles.item,
        { borderColor: color, shadowColor: color, opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] },
      ]}
    >
      {shiny ? (
        <Animated.Image
          source={FX.lightBurst}
          style={[
            styles.itemGlow,
            { tintColor: color, transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] },
          ]}
          resizeMode="contain"
        />
      ) : null}
      {image ? <Image source={image} style={styles.itemImage} resizeMode="contain" accessibilityLabel={item.name} /> : null}
      <Text style={[styles.itemRarity, { color }]}>{RARITY_LABEL[item.rarity]}</Text>
      <Text style={styles.itemName}>{item.name}</Text>
    </Animated.View>
  );
}

/** Closed chest wobbles, then bursts open with a spinning light behind it. */
function Chest() {
  const [open, setOpen] = useState(false);
  const wobble = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const particles = useParticles();
  const fire = particles.fire;

  useEffect(() => {
    const w1 = setTimeout(() => shake(wobble, 6), 250);
    const w2 = setTimeout(() => shake(wobble, 9), 600);
    const o = setTimeout(() => {
      setOpen(true);
      fire({ x: 50, y: 45, color: '#fde68a', image: FX.sparkle, count: 16, spread: 150, size: 24, durationMs: 1200, fall: 50 });
      pop.setValue(0.7);
      Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: NATIVE }).start();
    }, CHEST_OPENS_AT_MS);
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 8000, easing: Easing.linear, useNativeDriver: NATIVE }),
    );
    loop.start();
    return () => {
      clearTimeout(w1);
      clearTimeout(w2);
      clearTimeout(o);
      loop.stop();
    };
  }, [wobble, spin, pop, fire]);

  return (
    <View style={styles.chestBox}>
      {open ? (
        <Animated.Image
          source={FX.lightBurst}
          style={[
            styles.burst,
            { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] },
          ]}
          resizeMode="contain"
        />
      ) : null}
      <Animated.Image
        source={open ? FX.chestOpen : FX.chestClosed}
        style={[styles.chest, { transform: [{ translateX: wobble }, { scale: pop }] }]}
        resizeMode="contain"
        accessibilityLabel={open ? '열린 보물상자' : '닫힌 보물상자'}
      />
      <Particles bursts={particles.bursts} onDone={particles.remove} />
    </View>
  );
}

/** "While you were away" scene: settlement results and new collectibles, revealed one by one. */
export function SettlementReveal({ reveal, onClose }: { reveal: Reveal | null; onClose: () => void }) {
  if (!reveal) return null;
  // after a long absence the list can be long: keep the latest rows and always reach "확인"
  const hidden = Math.max(0, reveal.events.length - MAX_ROWS);
  const shown = reveal.events.slice(hidden);
  const n = shown.length;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <ImageBackground source={SCENE.dawn} style={styles.backdrop} resizeMode="cover">
        <View style={styles.shade} />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          <View style={styles.panel}>
            <Chest />
            <Text style={styles.title}>정산 결과</Text>
            {hidden > 0 ? <Text style={styles.more}>이전 결과 {hidden}개는 캐릭터 탭 기록에서 볼 수 있어요</Text> : null}
            {shown.map((e, i) => (
              <ResultRow key={`${e.occurredAt}-${i}`} event={e} index={i} />
            ))}
            {reveal.newItems.length > 0 ? <Text style={styles.subtitle}>새로 얻은 수집품</Text> : null}
            <View style={styles.items}>
              {reveal.newItems.map((item, i) => (
                <ItemPop key={item.id} item={item} index={n + i} />
              ))}
            </View>
            <View style={styles.button}>
              <Button title="확인" onPress={onClose} />
            </View>
          </View>
        </ScrollView>
      </ImageBackground>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#1a1530' },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20, paddingBottom: 40 },
  more: { color: '#ffffffb0', textAlign: 'center', fontSize: 13 },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10, 12, 30, 0.6)' },
  chestBox: { height: 160, alignItems: 'center', justifyContent: 'center' },
  chest: { width: 150, height: 150 },
  burst: { position: 'absolute', width: 260, height: 260, tintColor: '#fde68a', opacity: 0.85 },
  panel: { width: '100%', maxWidth: 380, gap: 10 },
  title: { color: '#fcd34d', fontSize: 28, fontWeight: '900', textAlign: 'center', marginBottom: 6 },
  subtitle: { color: '#fff', fontWeight: '800', marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: '#ffffff14' },
  rowMark: { color: '#fff', fontWeight: '900', width: 18 },
  rowLabel: { color: '#fff', flex: 1, fontWeight: '600' },
  rowDelta: { color: '#fff', fontVariant: ['tabular-nums'] },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  item: {
    width: 110,
    alignItems: 'center',
    padding: 8,
    borderWidth: 2,
    borderRadius: 12,
    backgroundColor: '#ffffff10',
    shadowOpacity: 0.9,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    overflow: 'visible',
  },
  itemImage: { width: 90, height: 90 },
  itemGlow: { position: 'absolute', top: -10, left: -10, width: 130, height: 130, opacity: 0.55 },
  itemRarity: { fontSize: 11, fontWeight: '800' },
  itemName: { color: '#fff', fontWeight: '700', fontSize: 13 },
  button: { marginTop: 10 },
});

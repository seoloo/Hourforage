import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BALANCE } from '@rpg/core';
import { formatDay } from '@/lib/format';
import { useDeliveryQuit } from './useDeliveryQuit';

const RULE =
  `배달의민족·쿠팡이츠·요기요를 열 때마다 HP -${BALANCE.deliveryOpenDamage}. ` +
  `배달앱을 열지 않은 날은 정산 때 XP +${BALANCE.deliveryFreeDayXp}. PC에서는 배달 사이트가 차단됩니다. ` +
  '아이폰은 단축어 자동화(단축어 설정)에 배달앱을 등록해야 감지돼요.';

/** Quitting food delivery: starts today and cannot be turned off. */
export function DeliveryQuitCard() {
  const { status, busy, error, start } = useDeliveryQuit();
  const [confirming, setConfirming] = useState(false);

  if (status === undefined) {
    return error ? (
      <View style={styles.card}>
        <Text style={styles.title}>배달 끊기</Text>
        <Text style={styles.error}>{error}</Text>
      </View>
    ) : null;
  }

  return (
    <View style={[styles.card, status ? styles.cardOn : null]}>
      <Text style={styles.title}>배달 끊기 {status ? '🍱🚫' : ''}</Text>
      <Text style={styles.muted}>{RULE}</Text>

      {status ? (
        <>
          <Text style={styles.big}>배달 없이 {status.cleanDays}일째</Text>
          <Text style={styles.muted}>
            {formatDay(status.since)}부터 · 배달앱 연 횟수 {status.openCount}번
            {status.lastOpen ? ` · 마지막 ${formatDay(status.lastOpen)}` : ''}
          </Text>
        </>
      ) : confirming ? (
        <View style={styles.confirm}>
          <Text style={styles.warn}>오늘부터 바로 시작되고, 끌 수 없어요.</Text>
          <View style={styles.row}>
            <Button label="오늘부터 시작" danger disabled={busy} onPress={() => void start().then(() => setConfirming(false))} />
            <Button label="취소" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : (
        <Button label="배달 끊기 시작" onPress={() => setConfirming(true)} disabled={busy} />
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function Button({
  label,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, danger ? styles.buttonDanger : null, disabled ? styles.busy : null]}
    >
      <Text style={[styles.buttonText, danger ? styles.buttonTextOn : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#8884', gap: 8 },
  cardOn: { borderColor: '#30a46c', borderWidth: 2 },
  title: { fontSize: 16, fontWeight: '700' },
  big: { fontSize: 20, fontWeight: '800' },
  muted: { opacity: 0.7 },
  confirm: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  warn: { color: '#c44', fontWeight: '600' },
  button: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#8888',
  },
  buttonDanger: { backgroundColor: '#c44', borderColor: '#c44' },
  buttonText: { fontWeight: '700' },
  buttonTextOn: { color: '#fff' },
  busy: { opacity: 0.5 },
  error: { color: '#d33' },
});

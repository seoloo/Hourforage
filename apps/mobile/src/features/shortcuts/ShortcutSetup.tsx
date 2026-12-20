import { Button, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CopyField } from './CopyField';
import { INGEST_URL, SHORTCUT_APPS, TOKEN_HEADER, bodyFor } from './config';
import { ExerciseShortcutGuide } from './ExerciseShortcutGuide';
import { useShortcutSetup } from './useShortcutSetup';

const GO_HOME_ACTION = '"홈 화면으로 이동"';

const STEPS = [
  '단축어 앱 → 자동화 → 새 자동화 → 앱을 고르세요.',
  '딴짓 앱(예: YouTube)을 선택하고 "열림"을 체크한 뒤 "즉시 실행"으로 두세요.',
  '동작으로 "URL의 콘텐츠 가져오기"를 추가하세요.',
  '아래 URL을 넣고, 방법은 POST, 헤더는 아래 값, 요청 본문은 JSON으로 아래 내용을 넣으세요.',
  `그 아래에 ${GO_HOME_ACTION} 동작을 추가하세요. 딴짓 앱을 열면 기록이 먼저 보내지고 바로 홈 화면으로 튕겨 나옵니다.`,
  '앱마다 자동화를 하나씩 만들고, 본문의 app_key만 바꾸세요.',
];

export function ShortcutSetup() {
  const { token, busy, error, issue } = useShortcutSetup();

  return (
    <ScrollView contentContainerStyle={styles.root}>
      <Text>
        iPhone 단축어 자동화가 이 기기에서 "딴짓 앱이 열렸다"고 서버에 알리기 위한 토큰입니다. 비밀번호처럼 다루세요.
      </Text>
      <Text style={styles.note}>
        토큰은 지금 한 번만 보입니다. 다시 발급하면 이전 토큰은 즉시 쓸 수 없게 됩니다.
      </Text>
      <View style={styles.tip}>
        <Text style={styles.label}>이미 자동화를 만들었다면 (토큰 다시 발급 필요 없음)</Text>
        <Text>
          단축어 앱 → 자동화에서 딴짓 앱 자동화를 하나씩 열고, "URL의 콘텐츠 가져오기" 아래에 {GO_HOME_ACTION} 동작을
          추가하세요. 딴짓 앱을 열자마자 홈 화면으로 튕겨 나옵니다.
        </Text>
      </View>

      <Button
        title={token ? '다시 발급 (이전 토큰 무효)' : '이 기기용 토큰 발급'}
        disabled={busy}
        onPress={() => void issue()}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {token ? (
        <View style={styles.section}>
          <CopyField label="토큰" value={token} />
          <CopyField label="URL" value={INGEST_URL} />
          <CopyField label="헤더 이름 (값은 위 토큰)" value={TOKEN_HEADER} />
          {SHORTCUT_APPS.map((app) => (
            <CopyField key={app.appKey} label={`요청 본문 (${app.label})`} value={bodyFor(app.appKey)} />
          ))}

          <Text style={styles.label}>설정 순서</Text>
          {STEPS.map((step, i) => (
            <Text key={step}>
              {i + 1}. {step}
            </Text>
          ))}
          <Text style={styles.note}>
            단축어 자동화는 직접 지울 수 있습니다. 공부 세션 중 앱을 벗어나면 시간이 인정되지 않는 규칙이 함께 동작합니다.
          </Text>
        </View>
      ) : null}

      <ExerciseShortcutGuide />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: 20, gap: 14 },
  section: { gap: 14 },
  tip: { gap: 6, padding: 12, borderRadius: 10, backgroundColor: '#fef3c7' },
  label: { fontWeight: '600' },
  note: { opacity: 0.7 },
  error: { color: '#d33' },
});

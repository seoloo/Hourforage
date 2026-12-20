import { StyleSheet, Text, View } from 'react-native';
import { CopyField } from './CopyField';
import { INGEST_URL, TOKEN_HEADER } from './config';

const WALK_STEPS = [
  '단축어 앱 → 아래 "단축어" 탭 → 오른쪽 위 ＋ 로 새 단축어를 만들고 이름을 "운동 보고"로 하세요.',
  '"동작 추가"에서 "건강 샘플 찾기"를 검색해 넣으세요. 유형: 걸음. 필터 "시작 날짜"를 "오늘"로, "필터 추가"로 "출처"를 이 iPhone으로 두세요.',
  '"통계 계산"을 검색해 넣고 "합계"로 두세요. (입력은 위의 건강 샘플)',
  '"URL의 콘텐츠 가져오기"를 넣고, URL 자리에 아래 URL을 붙여 넣으세요.',
  '그 동작의 ">" (펼치기)를 누르세요. 방법: POST.',
  '헤더 → "새로운 헤더 추가": 키는 x-device-token, 값은 유튜브 자동화에 넣어 둔 토큰(같은 값)을 붙여 넣으세요.',
  '요청 본문: JSON → "새로운 필드 추가" → "숫자" → 키에 steps 를 쓰고, 값 칸을 눌러 위의 "통계 계산 결과"(변수)를 고르세요.',
  '아래 ▶ 로 한 번 실행하고, 건강 데이터 접근을 허용하세요. 화면에 {"steps": 숫자 ...}가 나오면 성공이에요.',
  '자동화 탭 → 새 자동화 → "특정 시간"(예: 12:00, 18:00, 22:00) → "즉시 실행" → 이 "운동 보고" 단축어를 실행하게 두세요.',
];

const RUN_STEPS = [
  '"건강 샘플 찾기"를 하나 더: 유형 걷기 + 달리기 거리, "시작일"은 "오늘임", 필터 "소스"는 Nike Run Club. (오늘 뛴 거리만 보내면 서버가 월~일을 더해요)',
  '"통계 계산"(합계)을 하나 더 넣으세요. 단위가 km인지 확인하세요.',
  '요청 본문에 "숫자" 필드를 하나 더: 키 run_km, 값은 두 번째 "통계 계산 결과".',
];

/**
 * How to report the iPhone's step count (daily goal) and the running distance
 * Nike Run Club writes to Health (weekly goal) with one Shortcut. The server
 * fills in today's game day / this week itself and keeps the highest value.
 */
export function ExerciseShortcutGuide() {
  return (
    <View style={styles.root}>
      <Text style={styles.title}>운동 목표 (걷기·홈트, 러닝)</Text>
      <Text>
        "운동 보고" 단축어가 오늘 걸음 수를 서버로 보내요. 서버는 오늘 받은 값 중 가장 큰 값만 써요. 토큰은 유튜브 자동화에
        넣은 것을 그대로 쓰세요(새로 발급하면 기존 자동화가 멈춰요).
      </Text>
      <CopyField label="URL" value={INGEST_URL} />
      <CopyField label="헤더 키" value={TOKEN_HEADER} />
      <CopyField label="요청 본문 필드 키 (걸음)" value="steps" />
      <Text style={styles.sub}>걷기 (필수)</Text>
      {WALK_STEPS.map((step, i) => (
        <Text key={step}>
          {i + 1}. {step}
        </Text>
      ))}
      <Text style={styles.sub}>러닝 (러닝 목표가 있을 때, 같은 단축어에 추가)</Text>
      <CopyField label="요청 본문 필드 키 (러닝)" value="run_km" />
      {RUN_STEPS.map((step, i) => (
        <Text key={step}>
          {i + 1}. {step}
        </Text>
      ))}
      <Text style={styles.note}>
        아이폰이 잠겨 있으면 건강 데이터를 못 읽어 그 시각 자동화는 실패해요. 다음 보고 때 다시 합산되니 괜찮아요. 운동을 마치면
        단축어를 한 번 직접 실행하세요. 동작 이름은 iOS 버전에 따라 조금 다를 수 있어요.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#8884' },
  title: { fontWeight: '800', fontSize: 16 },
  sub: { fontWeight: '800', marginTop: 6 },
  note: { opacity: 0.7 },
});

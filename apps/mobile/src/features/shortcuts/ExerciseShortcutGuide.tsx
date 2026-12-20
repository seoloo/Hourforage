import { StyleSheet, Text, View } from 'react-native';
import { CopyField } from './CopyField';
import { EXERCISE_REPORT_BODY_HINT, EXERCISE_WINDOW_BODY, INGEST_URL, TOKEN_HEADER } from './config';

const STEPS = [
  '단축어 앱 → 단축어 탭 → 새 단축어 "운동 보고"를 만드세요.',
  '"URL의 콘텐츠 가져오기": 아래 URL, 방법 POST, 헤더 x-device-token = 딴짓 앱 자동화에 넣은 것과 같은 토큰, 요청 본문(JSON)은 "1번 본문".',
  '"사전 값 가져오기"를 두 번: 키 from, 키 week_from. 각각 "입력에서 날짜 가져오기"로 날짜로 바꿔 두세요.',
  '"건강 샘플 찾기": 유형 걸음, 조건 "시작 날짜가 [from 날짜] 이후" + "출처가 이 iPhone" → "통계 계산"(합계) = 걸음 합계.',
  '"건강 샘플 찾기": 유형 걷기 + 달리기 거리, 조건 "시작 날짜가 [week_from 날짜] 이후" + "출처가 Nike Run Club" → "통계 계산"(합계) = 달리기 합계(km).',
  '"URL의 콘텐츠 가져오기"를 하나 더: 같은 URL·헤더, 요청 본문(JSON)은 "2번 본문". from, week_from에는 1번 응답의 글자를 그대로 넣으세요.',
  '처음 한 번은 직접 실행해서 건강 데이터 접근을 허용하세요.',
  '자동화 탭 → "특정 시간"으로 하루 여러 번(예: 12:00, 18:00, 22:00, 그리고 정산 30분 전) 이 단축어를 "즉시 실행"하게 두세요.',
];

/**
 * How to report the iPhone's step count (daily goal) and the running distance
 * Nike Run Club writes to Health (weekly goal) with one Shortcut. The server keeps
 * the highest value of the day / week; nothing but the numbers and window starts is sent.
 */
export function ExerciseShortcutGuide() {
  return (
    <View style={styles.root}>
      <Text style={styles.title}>운동 목표 (걷기·홈트, 러닝)</Text>
      <Text>
        단축어 하나가 오늘 걸음 수와 이번 주 달리기 거리를 함께 보내요. 서버는 받은 값 중 가장 큰 값만 써요. 토큰은 딴짓 앱
        자동화에 넣은 것을 그대로 쓰세요. 다시 발급하면 기존 자동화가 멈춰요. 러닝 목표가 없으면 달리기 부분(5번, run_km)은
        빼도 돼요.
      </Text>
      <CopyField label="URL" value={INGEST_URL} />
      <CopyField label="헤더 이름" value={TOKEN_HEADER} />
      <CopyField label="1번 본문 (읽을 범위 묻기)" value={EXERCISE_WINDOW_BODY} />
      <CopyField label="2번 본문 (보내기)" value={EXERCISE_REPORT_BODY_HINT} />
      {STEPS.map((step, i) => (
        <Text key={step}>
          {i + 1}. {step}
        </Text>
      ))}
      <Text style={styles.note}>
        아이폰은 잠겨 있을 때 건강 데이터를 읽지 못해요. 잠긴 시각에 돈 자동화는 실패하고, 다음 보고 때 다시 처음부터 합산돼요.
        마지막 보고 뒤의 기록은 정산에 들어가지 않으니, 운동을 마치면 단축어를 한 번 직접 실행하세요. 단축어 동작 이름은 iOS
        버전에 따라 조금 다를 수 있어요.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#8884' },
  title: { fontWeight: '800', fontSize: 16 },
  note: { opacity: 0.7 },
});

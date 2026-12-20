import { StyleSheet, Text, View } from 'react-native';
import { CopyField } from './CopyField';
import { INGEST_URL, STEP_REPORT_BODY_HINT, STEP_WINDOW_BODY, TOKEN_HEADER } from './config';

const STEPS = [
  '단축어 앱 → 단축어 탭 → 새 단축어 "걸음 수 보고"를 만드세요.',
  '"URL의 콘텐츠 가져오기": 아래 URL, 방법 POST, 헤더 x-device-token = 딴짓 앱 자동화에 넣은 것과 같은 토큰, 요청 본문 JSON은 아래 "1번 본문".',
  '"사전 값 가져오기": 키 from, 사전은 바로 위 결과. (오늘 게임 날이 시작된 시각)',
  '"입력에서 날짜 가져오기": 입력은 위 사전 값.',
  '"건강 샘플 찾기": 유형 걸음, 조건 "시작 날짜가 [날짜] 이후" 그리고 "출처가 이 iPhone". (직접 입력한 기록은 빠져요)',
  '"통계 계산": 합계, 입력은 건강 샘플.',
  '"URL의 콘텐츠 가져오기"를 하나 더: 같은 URL·헤더, 요청 본문 JSON에 steps = 통계, from = 사전 값(텍스트 그대로).',
  '처음 한 번은 직접 실행해서 건강 데이터 접근을 허용하세요.',
  '자동화 탭 → 새 자동화 → "특정 시간"으로 하루 여러 번(예: 12:00, 18:00, 22:00, 그리고 정산 30분 전) 이 단축어를 "즉시 실행"하게 두세요.',
];

/**
 * How to report the iPhone's step count for a step goal. The server keeps the
 * highest count of the game day; nothing but the number and the day start is sent.
 */
export function StepShortcutGuide() {
  return (
    <View style={styles.root}>
      <Text style={styles.title}>걸음 수 목표 (걷기·러닝)</Text>
      <Text>
        아이폰이 직접 센 걸음 수를 단축어로 보내요. 서버는 오늘 받은 숫자 중 가장 큰 값만 쓰고, 정산 때 1,000보 단위 목표와
        비교해요. 토큰은 딴짓 앱 자동화에 넣은 것을 그대로 쓰세요. 다시 발급하면 기존 자동화가 멈춰요.
      </Text>
      <CopyField label="URL" value={INGEST_URL} />
      <CopyField label="헤더 이름" value={TOKEN_HEADER} />
      <CopyField label="1번 본문 (오늘 시작 시각 묻기)" value={STEP_WINDOW_BODY} />
      <CopyField label="2번 본문 (걸음 수 보내기)" value={STEP_REPORT_BODY_HINT} />
      {STEPS.map((step, i) => (
        <Text key={step}>
          {i + 1}. {step}
        </Text>
      ))}
      <Text style={styles.note}>
        아이폰은 잠겨 있을 때 건강 데이터를 읽지 못해요. 잠긴 시각에 돈 자동화는 실패하고, 다음 보고 때 그날 걸음이 모두 다시
        합산돼요. 마지막 보고 뒤에 걸은 걸음은 정산에 들어가지 않으니, 운동을 마치면 단축어를 한 번 직접 실행하세요.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#8884' },
  title: { fontWeight: '800', fontSize: 16 },
  note: { opacity: 0.7 },
});

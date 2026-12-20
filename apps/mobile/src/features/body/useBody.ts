import { useCallback, useEffect, useState } from 'react';
import { errorText, type BodyRecord } from '@rpg/api';
import { api } from '@/lib/api';

export function useBody(days: number) {
  const [body, setBody] = useState<BodyRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setBody(await api.abilities.body(days));
      setError(null);
    } catch (e) {
      setError(errorText('몸무게 기록을 불러오지 못했습니다.', e));
    }
  }, [days]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const log = useCallback(
    async (kg: number) => {
      setBusy(true);
      try {
        await api.abilities.logWeight(kg);
        await refresh();
        return true;
      } catch (e) {
        setError(errorText('몸무게를 저장하지 못했습니다.', e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  return { body, busy, error, log };
}

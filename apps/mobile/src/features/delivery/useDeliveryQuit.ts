import { useCallback, useEffect, useState } from 'react';
import { errorText, type DeliveryStatus } from '@rpg/api';
import { api } from '@/lib/api';

/** Quitting food delivery as the server sees it (null until started). */
export function useDeliveryQuit() {
  const [status, setStatus] = useState<DeliveryStatus | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await api.activity.deliveryStatus());
      setError(null);
    } catch (e) {
      setError(errorText('배달 끊기 상태를 불러오지 못했습니다.', e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const start = useCallback(async () => {
    setBusy(true);
    try {
      await api.activity.startDeliveryQuit();
      await refresh();
    } catch (e) {
      setError(errorText('배달 끊기를 시작하지 못했습니다.', e));
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  return { status, busy, error, start };
}

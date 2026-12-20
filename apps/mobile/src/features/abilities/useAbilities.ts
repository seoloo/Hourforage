import { useCallback, useEffect, useState } from 'react';
import { errorText, type Ability } from '@rpg/api';
import { api } from '@/lib/api';

export function useAbilities() {
  const [abilities, setAbilities] = useState<Ability[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setAbilities(await api.abilities.list());
      setError(null);
    } catch (e) {
      setError(errorText('능력치를 불러오지 못했습니다.', e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { abilities, error, refresh };
}

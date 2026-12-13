import { useEffect, useState } from 'react';
import type { HealthResponse } from '@shared';

/** Tiny helper used by the placeholder screens to prove the API is reachable. */
export function useHealth(): HealthResponse | null | 'error' {
  const [h, setH] = useState<HealthResponse | null | 'error'>(null);
  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then(setH)
      .catch(() => setH('error'));
  }, []);
  return h;
}

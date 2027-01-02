'use client';

import { useCallback, useEffect, useState } from 'react';

export default function useEngineQuery(load, interval = 0) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!load) return;
    let active = true;
    let timer;
    async function fetchData() {
      try {
        const data = await load();
        if (active) setResult({ load, data, version });
      } catch (error) {
        if (active) setResult({ load, error: error.message, version });
      } finally {
        if (active && interval) timer = setTimeout(fetchData, interval);
      }
    }
    fetchData();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [load, interval, version]);

  const current = result?.load === load ? result : null;
  return { data: current?.data, error: current?.error, loading: !!load && !current, refreshing: !!load && current?.version !== version, refresh };
}

'use client';

import { useCallback, useState } from 'react';
import { containersApi, statsApi } from '@/lib/api';
import useEngineQuery from '@/lib/useEngineQuery';
import { EngineView, Records } from '@/components/EngineView';
import { CpuChart, MemoryChart, NetworkChart } from '@/components/StatsChart';

export default function StatsPage() {
  const [paused, setPaused] = useState(false);
  const sources = useEngineQuery(containersApi.live, 5000);
  const [selection, setSelection] = useState('');
  const [minutes, setMinutes] = useState(60);
  const id = sources.data?.find((c) => c.id === selection)?.id || sources.data?.[0]?.id;
  const load = useCallback(async () => {
    const current = await statsApi.current(id);
    const history = await statsApi.history(id, minutes);
    return { current, history };
  }, [id, minutes]);
  const result = useEngineQuery(id ? load : null, paused ? 0 : 2000);
  const sample = result.data?.current;
  const points = result.data?.history.datapoints.map((p) => ({
    time: new Date(p.timestamp * 1000).toLocaleTimeString(), cpu: p.cpu_percent,
    memory: p.memory_usage / 1048576, rx: p.net_rx / 1024, tx: p.net_tx / 1024,
  }));
  return (
    <EngineView title="Container statistics" query={{ ...sources, refresh: () => { sources.refresh(); result.refresh(); } }}>
      <div className="flex flex-wrap items-center gap-4">
        <label className="max-w-full">Container <select className="max-w-full rounded border border-lf-muted bg-lf-paper p-2" value={id || ''} onChange={(e) => setSelection(e.target.value)}>
          {sources.data?.map((c) => <option key={c.id} value={c.id}>{c.name || c.id}</option>)}
        </select></label>
        <label>History <select className="rounded border border-lf-muted bg-lf-paper p-2" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {[15, 60, 360, 1440].map((m) => <option key={m} value={m}>{m} min</option>)}
        </select></label>
        {id && <button className="flex items-center gap-2 rounded bg-lf-accent/10 px-3 py-2 text-sm text-lf-accent hover:bg-lf-accent/20" onClick={() => setPaused(!paused)}>
          <span aria-hidden="true" className="material-symbols-outlined">{paused ? 'play_arrow' : 'pause'}</span>
          {paused ? 'Resume updates' : 'Pause updates · 2s'}
        </button>}
      </div>
      {sources.data?.length === 0 && <p>No containers to monitor.</p>}
      {result.loading && <p>Reading statistics…</p>}
      {result.error && <p role="alert">{result.error}</p>}
      {sample && <Records columns={['CPU', 'Memory', 'Network received', 'Network sent']} rows={[[
        sample.cpu_percent + '%', (sample.memory_usage / 1048576).toFixed(2) + ' MiB',
        sample.net_rx_bytes + ' B', sample.net_tx_bytes + ' B',
      ]]} />}
      {points && <div className="grid gap-4"><CpuChart data={points}/><MemoryChart data={points}/><NetworkChart data={points}/></div>}
    </EngineView>
  );
}

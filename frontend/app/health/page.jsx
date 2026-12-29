'use client';

import { useState } from 'react';
import { healthApi } from '@/lib/api';
import { EngineView, Records } from '@/components/EngineView';
import useEngineQuery from '@/lib/useEngineQuery';

export default function HealthPage() {
  const query = useEngineQuery(healthApi.all, 15000);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  async function check(id) {
    setBusy(id);
    try {
      const result = await healthApi.check(id);
      setMessage(id + ' · ' + result.status);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(''); query.refresh(); }
  }
  return <EngineView title="Container health" query={query}>
    {message && <p role="status">{message}</p>}
    <Records columns={['Container', 'Status', 'Probe', 'Last check', 'Consecutive failures', 'Action']}
      rows={query.data?.map((c) => [c.container_id, c.status, c.command || 'Unconfigured', c.last_check || '—',
        c.consecutive_failures, <button key={c.container_id} disabled={!!busy || !c.command} onClick={() => check(c.container_id)}>
          {busy === c.container_id ? 'Checking…' : 'Run check'}</button>])} empty="No containers to check."/>
  </EngineView>;
}

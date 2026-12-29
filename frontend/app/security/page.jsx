'use client';

import { useCallback, useState } from 'react';
import { securityApi } from '@/lib/api';
import { EngineView, Records } from '@/components/EngineView';
import useEngineQuery from '@/lib/useEngineQuery';

export default function SecurityPage() {
  const query = useEngineQuery(securityApi.list);
  const [name, setName] = useState('');
  const inspect = useCallback(() => securityApi.inspect(encodeURIComponent(name)), [name]);
  const detail = useEngineQuery(name ? inspect : null);
  return <EngineView title="Security profiles" query={query}>
    <Records columns={['Profile', 'Blocked system calls', 'Details']}
      rows={query.data?.map((p) => [p.name, p.blocked_syscalls,
        <button key={p.name} className="underline" onClick={() => setName(p.name)}>Inspect</button>])}
      empty="No security profiles found."/>
    {detail.loading && <p>Reading profile…</p>}
    {detail.error && <p role="alert">{detail.error}</p>}
    {detail.data && <section className="card p-5"><h2 className="font-bold">{detail.data.name}</h2>
      <p className="font-mono">{detail.data.blocked_syscalls.join(', ') || 'No blocked system calls.'}</p></section>}
  </EngineView>;
}

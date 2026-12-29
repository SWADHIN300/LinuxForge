'use client';

import { networkApi } from '@/lib/api';
import { EngineView, Records } from '@/components/EngineView';
import useEngineQuery from '@/lib/useEngineQuery';

export default function NetworkPage() {
  const query = useEngineQuery(networkApi.topology);
  const bridge = query.data?.bridge;
  return <EngineView title="Network topology" query={query}>
    {bridge && <section className="card p-5"><h2 className="text-lg font-semibold">{bridge.name}</h2>
      <p>{bridge.ip} · {bridge.subnet}</p><p>{bridge.ipv6} · {bridge.ipv6_subnet}</p></section>}
    <Records columns={['Container', 'IPv4', 'IPv6', 'Interface', 'Connected to']}
      rows={query.data?.containers.map((c) => [c.name || c.container_id, c.ip, c.ipv6, c.veth, c.connected_to.join(', ') || '—'])}
      empty="No containers connected to the bridge."/>
  </EngineView>;
}

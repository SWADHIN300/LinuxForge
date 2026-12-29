'use client';

import { useState } from 'react';
import { dnsApi } from '@/lib/api';
import { EngineView, Records } from '@/components/EngineView';
import useEngineQuery from '@/lib/useEngineQuery';

export default function DnsPage() {
  const query = useEngineQuery(dnsApi.list);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function update() {
    setBusy(true);
    try {
      await dnsApi.update();
      query.refresh();
      setMessage('Hosts files updated.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <EngineView title="DNS records" query={query}>
    <div className="flex gap-4"><input aria-label="Filter DNS records" placeholder="Filter by name or IP" value={search} onChange={(e) => setSearch(e.target.value)}/>
      <button disabled={busy} onClick={update}>{busy ? 'Updating…' : 'Update hosts files'}</button></div>
    {message && <p role="status">{message}</p>}
    <Records columns={['Name', 'Address', 'Container']}
      rows={query.data?.entries.filter((e) => [e.name, e.ip].some((v) => v.includes(search))).map((e) => [e.name, e.ip, e.container_id])}
      empty="No matching DNS records."/>
  </EngineView>;
}

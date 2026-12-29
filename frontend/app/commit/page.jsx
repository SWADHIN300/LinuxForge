'use client';

import { useState } from 'react';
import { commitApi, containersApi } from '@/lib/api';
import { EngineView, Records } from '@/components/EngineView';
import useEngineQuery from '@/lib/useEngineQuery';

async function load() {
  const [history, containers] = await Promise.all([commitApi.list(), containersApi.list()]);
  return { history, containers };
}

export default function CommitPage() {
  const query = useEngineQuery(load);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event) {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      const image = await commitApi.create(payload);
      setMessage('Created ' + image.name + ':' + image.tag);
      query.refresh();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <EngineView title="Commit container to image" query={query}>
    {query.data?.containers.length > 0 && <form onSubmit={submit} className="card p-5 flex flex-wrap items-end gap-4">
      <label>Container <select name="id" required>{query.data.containers.map((c) =>
        <option key={c.id} value={c.id}>{c.name || c.id}</option>)}</select></label>
      <label>Image name <input required name="name" maxLength={63}/></label>
      <label>Tag <input required name="tag" maxLength={31} defaultValue="latest"/></label>
      <label>Description <input name="description" maxLength={1024}/></label>
      <button className="rounded-lg border px-4 py-2" disabled={busy}>{busy ? 'Committing…' : 'Commit image'}</button>
    </form>}
    {query.data?.containers.length === 0 && <p>Create a container to commit an image.</p>}
    {message && <p role="status">{message}</p>}
    <Records columns={['Image', 'Source container', 'Base image', 'Created']}
      rows={query.data?.history.map((image) => [image.name + ':' + image.tag, image.committed_from, image.base_image, image.created_at])}
      empty="No committed images."/>
  </EngineView>;
}

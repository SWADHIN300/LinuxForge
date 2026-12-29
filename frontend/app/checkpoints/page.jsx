'use client';

import { useState } from 'react';
import { checkpointsApi, containersApi } from '@/lib/api';
import { EngineView, Records } from '@/components/EngineView';
import useEngineQuery from '@/lib/useEngineQuery';

async function load() {
  const [checkpoints, containers] = await Promise.all([checkpointsApi.list(), containersApi.list()]);
  return { checkpoints, containers };
}

export default function CheckpointsPage() {
  const query = useEngineQuery(load);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const directory = 'checkpoints/' + form.get('checkpoint');
    setBusy(true);
    try {
      if (form.has('id')) {
        if (query.data.checkpoints.some((c) => c.checkpoint === form.get('checkpoint'))) {
          throw new Error('Choose a new checkpoint name.');
        }
        const saved = await checkpointsApi.create(form.get('id'), directory);
        setMessage(saved.criu_dumped ? 'Saved checkpoint with process memory.' : 'Saved logical checkpoint.');
      } else {
        const restored = await checkpointsApi.restore(directory, form.get('name'));
        setMessage('Restored files and configuration for ' + restored.name + '. The container is stopped.');
      }
      query.refresh();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <EngineView title="Checkpoints" query={query}>
    {query.data?.containers.length > 0 && <form onSubmit={submit} className="card flex flex-wrap items-end gap-4 p-5">
      <label>Container <select name="id" required>{query.data.containers.map((c) =>
        <option key={c.id} value={c.id}>{c.name || c.id}</option>)}</select></label>
      <label>Checkpoint name <input name="checkpoint" required maxLength={63} pattern="[A-Za-z0-9][A-Za-z0-9_.\u002D]*"/></label>
      <button className="rounded-lg border px-4 py-2" disabled={busy}>Create checkpoint</button>
    </form>}
    {message && <p role="status">{message}</p>}
    <Records columns={['Checkpoint', 'Source', 'Created', 'Snapshot type']}
      rows={query.data?.checkpoints.map((c) => [c.checkpoint, c.name || c.container_id, c.created_at, c.criu_dumped ? 'Process memory' : 'Logical'])}
      empty="No saved checkpoints."/>
    {query.data?.checkpoints.length > 0 && <form onSubmit={submit} className="card flex flex-wrap items-end gap-4 p-5">
      <label>Checkpoint <select required name="checkpoint">{query.data.checkpoints.map((c) =>
        <option key={c.checkpoint}>{c.checkpoint}</option>)}</select></label>
      <label>Restored container name <input required name="name"/></label>
      <button className="rounded-lg border px-4 py-2" disabled={busy}>Restore files and configuration</button>
    </form>}
  </EngineView>;
}

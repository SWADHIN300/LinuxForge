'use client';

import { useState, useEffect, useRef } from 'react';
import StatCard from '@/components/StatCard';
import StatusDot from '@/components/StatusDot';
import HealthBadge from '@/components/HealthBadge';
import RunContainer, { RestartPolicy } from '@/components/RunContainer';
import ContainerTerminal from '@/components/ContainerTerminal';
import RepositoryDialog from '@/components/RepositoryDialog';
import { containersApi, registryApi } from '@/lib/api';
import useEngineQuery from '@/lib/useEngineQuery';

async function registryImages() {
  const data = await registryApi.list();
  return Array.isArray(data) ? data : data?.images || [];
}

const stoppedStates = ['created', 'exited', 'dead', 'stopped'];
const practice = process.env.NEXT_PUBLIC_PRACTICE === 'true';

function isRunning(container) {
  return practice ? container.status === 'running' : container.runtime_live === true;
}

function canControl(container) {
  return practice || container.runtime === 'docker';
}

function createdOn(value) {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? value : time.toLocaleString();
}

function Action({ icon, children, danger, onClick }) {
  return (
    <button onClick={onClick} className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${danger ? 'text-[#ffb4ab] hover:bg-[#93000a]/25' : 'text-[#adc6ff] hover:bg-[#adc6ff]/10'}`}>
      <span aria-hidden="true" className="material-symbols-outlined">{icon}</span>{children}
    </button>
  );
}

export default function DashboardPage() {
  const inventory = useEngineQuery(containersApi.inventory, 5000);
  const runtime = useEngineQuery(containersApi.runtime);
  const registry = useEngineQuery(registryImages);
  const rows = inventory.data?.rows || [];
  const unavailable = inventory.data?.unavailable;
  const running = rows.filter(isRunning);
  const stopped = rows.filter((c) => canControl(c) && !isRunning(c));
  const otherStates = stopped.some((c) => !stoppedStates.includes(c.status));
  const [showStopped, setShowStopped] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const [repositoryDialog, setRepositoryDialog] = useState(null);
  const [terminal, setTerminal] = useState(null);
  const [busy, setBusy] = useState('');
  const deleteDialog = useRef(null);
  const [selected, setSelected] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const openFromLink = () => {
      if (window.location.hash === '#run-container') {
        setRunOpen(true);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    };
    openFromLink();
    window.addEventListener('hashchange', openFromLink);
    return () => window.removeEventListener('hashchange', openFromLink);
  }, []);

  function openRun() {
    runtime.refresh();
    registry.refresh();
    setRunOpen(true);
  }

  function launched(result, image, docker) {
    setRunOpen(false);
    setShowStopped(docker && !isRunning(result));
    setError('');
    setNotice(isRunning(result)
      ? `${practice ? 'Simulated launch of' : 'Started'} ${result.name || result.id} from ${image}.`
      : `Created ${result.name || result.id}. Its process has exited.`);
    inventory.refresh();
    if (docker) runtime.refresh();
  }

  async function control(container, action, restart) {
    if (busy) return;
    setBusy(container.id);
    setNotice('');
    setError('');
    try {
      const result = await containersApi.control(container.id, action, { restart });
      const name = container.name || container.id;
      if (action === 'policy') {
        setNotice(`Updated the restart policy for ${name}.`);
      } else if (action === 'unshare') {
        setNotice(`Stopped sharing ${name}.`);
      } else {
        const active = isRunning(result);
        setShowStopped(!active);
        setNotice(`${name} is ${active ? 'running' : 'stopped'}.`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      inventory.refresh();
      setBusy('');
    }
  }

  const handleDelete = async () => {
    if (!selected || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await containersApi.remove(selected.id);
      inventory.refresh();
      setError('');
      setNotice(`Deleted container ${selected.name || selected.id}.`);
      deleteDialog.current.close();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete container.');
    } finally {
      setDeleting(false);
    }
  };

  const partial = unavailable === 'docker'
    ? 'Docker is unavailable. Only native containers are shown. Check Docker Desktop.'
    : unavailable === 'native'
      ? 'The native engine is unavailable. Only Docker containers are shown. On Windows, check WSL.'
      : '';
  const problem = inventory.error || error || partial;
  const pending = inventory.loading ? 'Checking live containers…' : inventory.error ? 'Live status unavailable' : '';
  const visible = showStopped ? stopped : running;
  const images = (runtime.data?.images?.length || 0) + (registry.data?.length || 0);
  const metrics = [
    { label: 'Running', value: pending ? '—' : running.length, sub: practice ? 'Simulated containers' : 'Verified processes', accent: 'tertiary', icon: 'play_circle', pulse: running.length > 0 },
    { label: 'Images', value: runtime.loading || registry.loading || runtime.error || registry.error || runtime.data?.available === false ? '—' : images, sub: practice ? 'Practice images' : 'Docker and LinuxForge', icon: 'layers' },
    { label: 'Healthy', value: pending ? '—' : running.filter((c) => c.health_status === 'healthy').length, sub: 'Passing health checks', icon: 'check_circle', accent: 'tertiary' },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-['Space_Grotesk'] text-4xl font-bold tracking-tight">Dashboard</h1>
        <div className="flex flex-wrap gap-3">
          {!practice && <button onClick={() => setRepositoryDialog({})} className="flex items-center gap-2 rounded-xl border border-[#424754] px-4 py-3 font-semibold text-[#adc6ff] hover:bg-[#adc6ff]/10">
            <span aria-hidden="true" className="material-symbols-outlined">deployed_code</span>Deploy repository
          </button>}
          <button onClick={openRun} className="flex items-center gap-2 rounded-xl bg-[#adc6ff] px-5 py-3 font-semibold text-[#002e6a] transition hover:bg-[#d8e2ff] active:scale-95">
            <span aria-hidden="true" className="material-symbols-outlined">add</span>Run Container
          </button>
        </div>
      </header>

      <div className="grid grid-cols-3 overflow-hidden rounded-xl bg-[#1c1b1d] sm:gap-5 sm:bg-transparent">
        {metrics.map((metric) => (
          <div key={metric.label}>
            <div className="hidden sm:block"><StatCard {...metric} /></div>
            <div className="p-3 sm:hidden">
              <div className="text-xs text-[#c2c6d6]">{metric.label}</div>
              <div className="mt-1 text-2xl font-bold">{metric.value}</div>
            </div>
          </div>
        ))}
      </div>

      {(problem || notice) && (
        <div role={problem ? 'alert' : 'status'} className={`break-words rounded-xl border px-5 py-4 text-sm ${problem ? 'border-[#ffb4ab]/30 bg-[#93000a]/10 text-[#ffdad6]' : 'border-[#4cd7f6]/20 bg-[#009eb9]/10 text-[#e6f7ff]'}`}>
          {problem || notice}
        </div>
      )}

      <section className="rounded-xl bg-[#1c1b1d] px-4 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#353437] py-5">
          <h2 className="font-['Space_Grotesk'] text-xl font-bold">Containers</h2>
          <div className="flex rounded-lg bg-[#0e0e10] p-1 text-sm">
            {[false, true].map((tab) => (
              <button key={String(tab)} aria-pressed={tab === showStopped} onClick={() => setShowStopped(tab)}
                className={`rounded-md px-3 py-2 transition ${tab === showStopped ? 'bg-[#adc6ff]/15 text-[#adc6ff]' : 'text-[#c2c6d6] hover:text-white'}`}>
                {tab ? (otherStates ? 'Inactive' : 'Stopped') : 'Running'} <span className="ml-1 font-mono text-xs">{pending ? '—' : (tab ? stopped : running).length}</span>
              </button>
            ))}
          </div>
        </header>
        {!visible.length && <p className="py-8 text-sm text-[#c2c6d6]">{pending || (showStopped ? 'No stopped containers.' : 'No running containers. Select Run Container to launch one.')}</p>}
        <ul className="divide-y divide-[#353437]">
          {visible.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="break-all font-mono font-semibold">{c.name || c.id}</h3>
                  <span className="inline-flex items-center gap-2 text-xs capitalize text-[#c2c6d6]">
                    <StatusDot status={c.status} />{c.status}
                  </span>
                  {c.health_status && !['unknown', 'unconfigured'].includes(c.health_status) && <HealthBadge status={c.health_status} />}
                </div>
                <p className="break-all font-mono text-xs leading-5 text-[#b4b9ca]">
                  {c.runtime === 'docker' ? 'Docker' : c.runtime_mode || 'LinuxForge'} · {c.id} · {c.image || 'rootfs'}{c.ip && ` · ${c.ip}`}
                </p>
                {c.ports?.map(({ host, container, protocol }) => (
                  <p key={host + protocol} className="break-all font-mono text-xs text-[#c2c6d6]">
                    {c.runtime_live && protocol === 'tcp' ?
                      <a className="text-[#adc6ff] underline" target="_blank" rel="noopener noreferrer"
                        href={`http://127.0.0.1:${host}`}>127.0.0.1:{host}</a> : `127.0.0.1:${host}`}
                    {' → '}{container}/{protocol}
                  </p>
                ))}
                {!practice && c.publicUrl && <p className="break-all text-sm text-[#4cd7f6]">
                  Public link · <a className="underline" target="_blank" rel="noopener noreferrer" href={c.publicUrl}>{c.publicUrl}</a>
                </p>}
                {c.volumes?.map(({ name, target, readOnly }) => (
                  <p key={target} className="break-all font-mono text-xs text-[#c2c6d6]">
                    Volume {name} → {target} ({readOnly ? 'read-only' : 'read/write'})
                  </p>
                ))}
                {c.created_at && <p className="text-xs text-[#a2a6b4]">Created {createdOn(c.created_at)}
                  {c.restart_count > 0 && ` · Restarts ${c.restart_count}`}
                  {c.status === 'exited' && ` · Exit code ${c.exit_code}`}
                </p>}
              </div>
              <fieldset disabled={!!busy} aria-label={`Manage ${c.name || c.id}`} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                {busy === c.id && <span role="status" className="text-xs text-[#adc6ff]">Updating…</span>}
                {canControl(c) && (
                  <>
                    <RestartPolicy compact value={c.restart} onChange={(value) => control(c, 'policy', value)} />
                    {isRunning(c) ? (
                      <div className="flex flex-wrap">
                        {!practice && c.repository && (c.publicUrl
                          ? <Action icon="link_off" onClick={() => control(c, 'unshare')}>Stop sharing</Action>
                          : <Action icon="share" onClick={() => setRepositoryDialog({ app: c })}>Share publicly</Action>)}
                        <Action icon="terminal" onClick={() => setTerminal(c)}>Terminal</Action>
                        <Action icon="restart_alt" onClick={() => control(c, 'restart')}>Restart</Action>
                        <Action icon="stop" danger onClick={() => control(c, 'stop')}>Stop</Action>
                      </div>
                    ) : ['created', 'exited', 'stopped'].includes(c.status) ? (
                      <Action icon="play_arrow" onClick={() => control(c, 'start')}>Start</Action>
                    ) : c.status === 'restarting' && (
                      <Action icon="stop" danger onClick={() => control(c, 'stop')}>Stop</Action>
                    )}
                  </>
                )}
                {(!canControl(c) || stoppedStates.includes(c.status)) && (
                  <Action icon="delete" danger onClick={() => {
                    setSelected(c);
                    setDeleteError('');
                    deleteDialog.current.showModal();
                  }}>Delete</Action>
                )}
              </fieldset>
            </li>
          ))}
        </ul>
      </section>

      <dialog
        ref={deleteDialog}
        aria-labelledby="delete-title"
        aria-describedby="delete-description"
        onCancel={(event) => { if (deleting) event.preventDefault(); }}
        onClose={() => setSelected(null)}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[#424754] bg-[#1c1b1d] p-6 text-[#e5e1e4] shadow-2xl backdrop:bg-black/70"
      >
        <h2 id="delete-title" className="text-xl font-bold">Delete container?</h2>
        <p id="delete-description" className="mt-3 text-sm leading-6 text-[#c2c6d6]">
          This permanently deletes <strong className="break-all text-[#e5e1e4]">{selected?.name || selected?.id}</strong>
          {selected?.name && ` (${selected.id})`}, its files, logs and statistics. Images and host volumes are kept.
        </p>
        {deleteError && <p role="alert" className="mt-3 text-sm text-[#ffb4ab]">{deleteError}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button disabled={deleting} onClick={() => deleteDialog.current.close()} className="rounded-lg border border-[#424754] px-4 py-2 text-sm hover:bg-[#353437]">Cancel</button>
          <button disabled={deleting} onClick={handleDelete} className="rounded-lg bg-[#ffb4ab] px-4 py-2 text-sm font-bold text-[#690005] hover:bg-[#ffdad6] disabled:opacity-60">
            {deleting ? 'Deleting…' : 'Delete container'}
          </button>
        </div>
      </dialog>

      {runOpen && <RunContainer runtime={runtime} registry={registry} onLaunch={launched} onClose={() => setRunOpen(false)} />}
      {repositoryDialog && <RepositoryDialog app={repositoryDialog.app} onClose={() => setRepositoryDialog(null)}
        onComplete={result => {
          setRepositoryDialog(null);
          if (result) return launched(result, result.image, true);
          setError('');
          setNotice(`Public sharing is on for ${repositoryDialog.app.name}. Anyone with the link can access the app.`);
          inventory.refresh();
          runtime.refresh();
        }} />}
      {terminal && <ContainerTerminal container={terminal} onClose={() => setTerminal(null)} />}
    </div>
  );
}

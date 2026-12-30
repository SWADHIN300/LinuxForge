'use client';

import { useState, useEffect, useRef } from 'react';
import StatCard from '@/components/StatCard';
import StatusDot from '@/components/StatusDot';
import HealthBadge from '@/components/HealthBadge';
import { containersApi, healthApi, registryApi } from '@/lib/api';

export default function DashboardPage() {
  const [containers, setContainers] = useState([]);
  const [healthData, setHealthData]  = useState([]);
  const [images, setImages] = useState([]);
  const [runOpen, setRunOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const deleteDialog = useRef(null);
  const [selected, setSelected] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [runForm, setRunForm] = useState({
    name: '',
    image: '',
    command: '',
    rootless: true,
    privileged: false,
    cpuset: '',
  });

  const loadContainers = () =>
    containersApi.list()
      .then((d) => { if (Array.isArray(d)) setContainers(d); })
      .catch((err) => setError(err.message));

  useEffect(() => {
    const openFromLink = () => {
      if (window.location.hash === '#run-container') {
        setRunOpen(true);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    };
    openFromLink();
    window.addEventListener('hashchange', openFromLink);
    loadContainers();
    healthApi.all()
      .then((d) => { if (Array.isArray(d)) setHealthData(d); })
      .catch((err) => setError(err.message));
    registryApi.list()
      .then((d) => {
        const list = Array.isArray(d) ? d : d?.images || [];
        setImages(list);
        if (list.length > 0) {
          setRunForm((prev) => ({
            ...prev,
            image: prev.image || `${list[0].name}:${list[0].tag}`,
          }));
        }
      })
      .catch((err) => setError(err.message));
    return () => window.removeEventListener('hashchange', openFromLink);
  }, []);

  const handleRunContainer = async () => {
    setError('');
    setNotice('');

    if (!runForm.image.trim()) {
      setError('Choose an image before launching a container.');
      return;
    }

    setCreating(true);
    try {
      const result = await containersApi.run({
        ...runForm,
        rootless: runForm.privileged ? false : runForm.rootless,
      });
      await loadContainers();
      setNotice(`Container ${result.name || result.id} ${result.runtime_live ? "started" : "created in metadata mode"} from ${runForm.image}.`);
      setRunOpen(false);
      setRunForm((prev) => ({
        ...prev,
        name: '',
        command: '',
        cpuset: '',
        rootless: true,
        privileged: false,
      }));
    } catch (err) {
      setError(err.message || 'Failed to start container.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!selected || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await containersApi.remove(selected.id);
      setContainers((rows) => rows.filter((row) => row.id !== selected.id));
      setHealthData((rows) => rows.filter((row) => (row.container_id || row.id) !== selected.id));
      setError('');
      setNotice(`Deleted container ${selected.name || selected.id}.`);
      deleteDialog.current.close();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete container.');
    } finally {
      setDeleting(false);
    }
  };

  const running = containers.filter((c) => c.status === 'running');
  const stopped = containers.filter((c) => c.status !== 'running');

  return (
    <div className="space-y-8 animate-fade-in">

      {/* ── Page Header ─────────────────────────────────────────── */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-['Space_Grotesk'] text-4xl font-bold text-[#e5e1e4] tracking-tight">Dashboard</h1>
          <p className="text-[#c2c6d6] mt-1 text-lg">
            {running.length} container{running.length !== 1 ? 's' : ''} running
          </p>
        </div>
        <button onClick={() => setRunOpen(true)} className="bg-gradient-to-r from-[#adc6ff] to-[#4d8eff] text-[#002e6a] font-semibold px-6 py-3 rounded-xl shadow-lg active:scale-95 transition-all flex items-center gap-2">
          <span className="material-symbols-outlined">add</span>Run Container
        </button>
      </header>

      {(error || notice) && (
        <div className={`rounded-xl border px-5 py-4 text-sm ${error ? 'border-[#ffb4ab]/30 bg-[#93000a]/10 text-[#ffdad6]' : 'border-[#4cd7f6]/20 bg-[#009eb9]/10 text-[#e6f7ff]'}`}>
          {error || notice}
        </div>
      )}

      {/* ── Row 1: Primary Stat Cards ───────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard
          label="Running"
          value={String(running.length).padStart(2, '0')}
          sub="Recorded by the engine"
          accent="tertiary"
          pulse
        />
        <StatCard
          label="Images"
          value={String(images.length || 0).padStart(2, '0')}
          sub="Registry-ready builds"
          icon="layers"
          accent="none"
        />
        <StatCard
          label="Stopped"
          value={stopped.length}
          sub="Containers"
          icon="lan"
          accent="none"
        />
        <StatCard
          label="Healthy"
          value={healthData.filter((entry) => entry.status === "healthy").length}
          sub="Containers passing health checks"
          icon="check_circle"
          accent="tertiary"
        />
      </div>

      {/* ── Main 10-col Grid ────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-10 gap-8">

        {/* Left 60% — Network Overview + Container Table */}
        <div className="min-w-0 lg:col-span-6 space-y-8">
          <section className="bg-[#1c1b1d] rounded-xl p-4 sm:p-6 border border-[#424754]/10">
            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-widest text-[#8c909f] mb-4">Containers</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="text-[11px] text-[#8c909f] border-b border-[#353437] uppercase tracking-widest">
                      <th className="py-3 font-medium">Name / Image</th>
                      <th className="hidden sm:table-cell py-3 font-medium">IP / Mode</th>
                      <th className="py-3 font-medium">Status</th>
                      <th className="py-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="text-sm">
                    {[...running, ...stopped].map((c) => (
                      <tr key={c.id} className="group hover:bg-[#2a2a2c] transition-colors">
                        <td className="py-3 pr-2 font-mono break-all">
                          <div className="text-[#adc6ff]">{c.name || c.id}</div>
                          <div className="text-xs text-[#8c909f]">{c.image || 'rootfs'}</div>
                          <div className="sm:hidden text-xs text-[#8c909f]">{c.ip} {c.runtime_mode}</div>
                        </td>
                        <td className="hidden sm:table-cell py-3 pr-2 font-mono text-xs text-[#c2c6d6]">
                          <div>{c.ip || '—'}</div>
                          <div>{c.runtime_mode || '—'}</div>
                        </td>
                        <td className="py-3 pr-2">
                          <span className="inline-flex items-center gap-2 capitalize text-xs text-[#c2c6d6]">
                            <StatusDot status={c.status} />{c.status || 'unknown'}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            aria-label={`Delete ${c.name || c.id}`}
                            onClick={() => {
                              setSelected(c);
                              setDeleteError('');
                              deleteDialog.current.showModal();
                            }}
                            className="inline-flex items-center gap-1 rounded-lg p-2 text-xs font-semibold text-[#ffb4ab] hover:bg-[#93000a]/25"
                          >
                            <span aria-hidden="true" className="material-symbols-outlined">delete</span>
                            <span className="hidden sm:inline">Delete</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!containers.length && <tr><td colSpan={4} className="py-4 text-[#8c909f]">No containers.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>

        {/* Right 40% — Activity + Resources */}
        <div className="lg:col-span-4 space-y-8">

          {/* Recent Activity */}
          <section className="bg-[#1c1b1d] rounded-xl p-8 border border-[#424754]/10">
            <h3 className="font-['Space_Grotesk'] text-xl font-bold text-[#e5e1e4] mb-6">Recent Activity</h3>
            <div className="space-y-6">
              {[...containers].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 5).map((c) => (
                <div key={c.id}><div className="text-xs text-[#8c909f]">{c.created_at}</div>
                  <p className="text-sm">Created {c.name || c.id} from {c.image || 'rootfs'}</p></div>
              ))}
              {!containers.length && <p className="text-sm text-[#8c909f]">No recent containers.</p>}
            </div>
          </section>

          {/* Health summary cards */}
          <section className="bg-[#1c1b1d] rounded-xl p-8 border border-[#424754]/10">
            <h3 className="font-['Space_Grotesk'] text-xl font-bold text-[#e5e1e4] mb-5">Health Status</h3>
            <div className="space-y-2">
              {healthData.map((c, i) => (
                <div key={i} className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-[#201f22]">
                  <span className="text-sm font-mono text-[#adc6ff]">{c.name || c.container_id || c.id}</span>
                  <HealthBadge status={c.health_status || c.status || 'unknown'} />
                </div>
              ))}
            </div>
          </section>

        </div>
      </div>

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

      {runOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#131315]/80 backdrop-blur-md" onClick={() => setRunOpen(false)} />
          <div className="relative w-full max-w-2xl bg-[#1c1b1d] rounded-2xl shadow-2xl overflow-hidden border border-[#424754]/30">
            <div className="p-6 border-b border-[#424754]/20 flex justify-between items-center">
              <div>
                <h2 className="font-['Space_Grotesk'] text-2xl font-bold text-[#e5e1e4]">Run New Container</h2>
                <p className="text-xs text-[#c2c6d6] font-mono">Launch a new runtime instance from the local registry.</p>
              </div>
              <button onClick={() => setRunOpen(false)} className="text-[#8c909f] hover:text-[#e5e1e4]"><span className="material-symbols-outlined">close</span></button>
            </div>
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#8c909f] uppercase tracking-widest mb-2">Container Name</label>
                  <input value={runForm.name} onChange={(e) => setRunForm((prev) => ({ ...prev, name: e.target.value }))} placeholder="e.g. demo-web" className="w-full bg-[#0e0e10] border border-[#424754] rounded-lg px-4 py-3 font-mono text-sm text-[#adc6ff] focus:outline-none focus:border-[#adc6ff]/50 transition-all" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#8c909f] uppercase tracking-widest mb-2">Image</label>
                  <select value={runForm.image} onChange={(e) => setRunForm((prev) => ({ ...prev, image: e.target.value }))} className="w-full bg-[#0e0e10] border border-[#424754] rounded-lg px-4 py-3 font-mono text-sm text-[#e5e1e4] focus:outline-none focus:border-[#adc6ff]/50 transition-all">
                    {images.length === 0 && <option value="">No images available</option>}
                    {images.map((image) => (
                      <option key={`${image.name}:${image.tag}`} value={`${image.name}:${image.tag}`}>
                        {image.name}:{image.tag}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#8c909f] uppercase tracking-widest mb-2">Command</label>
                  <input value={runForm.command} onChange={(e) => setRunForm((prev) => ({ ...prev, command: e.target.value }))} placeholder="Optional override, e.g. npm start" className="w-full bg-[#0e0e10] border border-[#424754] rounded-lg px-4 py-3 font-mono text-sm text-[#e5e1e4] focus:outline-none focus:border-[#adc6ff]/50 transition-all" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#8c909f] uppercase tracking-widest mb-2">CPU Set</label>
                  <input value={runForm.cpuset} onChange={(e) => setRunForm((prev) => ({ ...prev, cpuset: e.target.value }))} placeholder="Optional, e.g. 0-1" className="w-full bg-[#0e0e10] border border-[#424754] rounded-lg px-4 py-3 font-mono text-sm text-[#e5e1e4] focus:outline-none focus:border-[#adc6ff]/50 transition-all" />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button onClick={() => setRunForm((prev) => ({ ...prev, rootless: true, privileged: false }))} className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm transition-all ${runForm.rootless ? 'border-[#4cd7f6]/40 bg-[#4cd7f6]/10 text-[#e6f7ff]' : 'border-[#424754] bg-[#0e0e10] text-[#8c909f]'}`}>
                  <span>Rootless mode</span>
                  <span className="font-mono text-xs">{runForm.rootless ? 'ON' : 'OFF'}</span>
                </button>
                <button onClick={() => setRunForm((prev) => ({ ...prev, privileged: !prev.privileged, rootless: prev.privileged }))} className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm transition-all ${runForm.privileged ? 'border-[#ffcf99]/40 bg-[#ffcf99]/10 text-[#fff0db]' : 'border-[#424754] bg-[#0e0e10] text-[#8c909f]'}`}>
                  <span>Privileged mode</span>
                  <span className="font-mono text-xs">{runForm.privileged ? 'ON' : 'OFF'}</span>
                </button>
              </div>
              <div className="flex items-center gap-4">
                <button onClick={handleRunContainer} disabled={creating} className="flex-1 bg-gradient-to-r from-[#adc6ff] to-[#4d8eff] text-[#002e6a] font-bold py-3 rounded-xl active:scale-95 transition-all disabled:opacity-60">
                  {creating ? 'Launching...' : 'Launch Container'}
                </button>
                <button onClick={() => setRunOpen(false)} disabled={creating} className="px-6 py-3 border border-[#424754] rounded-xl text-[#8c909f] hover:text-[#e5e1e4] hover:bg-[#2a2a2c] transition-all disabled:opacity-50">Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

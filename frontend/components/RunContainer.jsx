'use client';

import { useEffect, useRef, useState } from 'react';
import { containersApi } from '@/lib/api';
import DockerSettings, { dockerSettings } from './DockerSettings';

const field = 'mt-2 w-full rounded-lg border border-[#424754] bg-[#0e0e10] px-3 py-3 font-mono text-sm font-normal text-[#e5e1e4] focus:border-[#adc6ff]';
const policies = { no: 'Never', 'on-failure': 'On failure', always: 'Always', 'unless-stopped': 'Unless stopped' };

export function RestartPolicy({ value, onChange, disabled, compact = false }) {
  return (
    <label className={compact ? 'flex items-center gap-2 text-xs text-[#c2c6d6]' : 'text-sm font-semibold'}>
      Auto-restart
      <select disabled={disabled} className={compact ? 'rounded-lg border border-[#424754] bg-[#201f22] p-2 text-sm text-[#e5e1e4]' : field}
        value={value || 'no'} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(policies).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
  );
}

const alpine = (image) => /(^|\/)alpine:/.test(image);
const defaultCommand = (image) => alpine(image) ? 'while true; do date; sleep 10; done' : '';

export default function RunContainer({ runtime, registry, onClose, onLaunch }) {
  const dialog = useRef(null);
  const [engine, setEngine] = useState('');
  const [choice, setChoice] = useState(null);
  const [pulled, setPulled] = useState([]);
  const [progress, setProgress] = useState('');
  const download = useRef(null);
  const [command, setCommand] = useState(null);
  const [restart, setRestart] = useState('no');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const docker = engine ? engine === 'docker' : Boolean(runtime.data?.available);
  const localDocker = docker && process.env.NEXT_PUBLIC_PRACTICE !== 'true';
  const images = docker ? [...new Set([...(runtime.data?.images || []), ...pulled])] : (registry.data || []).map((i) => `${i.name}:${i.tag}`);
  const image = choice ?? ((docker && images.find(alpine)) || images[0] || (localDocker ? 'alpine:3.22' : ''));
  const missing = localDocker && !images.includes(image.trim());
  const loading = runtime.loading || (!docker && registry.loading);

  useEffect(() => {
    dialog.current.showModal();
    return () => download.current?.abort();
  }, []);

  function choose(value) {
    setChoice(value);
    setCommand(null);
    setError('');
  }

  async function pull() {
    setError('');
    setProgress('Connecting to Docker Hub…');
    download.current = new AbortController();
    try {
      const tag = await containersApi.pull(image.trim(), setProgress, download.current.signal);
      setPulled(tags => [...tags, tag]);
      setChoice(tag);
      runtime.refresh();
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
    } finally {
      download.current = null;
      setProgress('');
    }
  }

  async function launch(event) {
    event.preventDefault();
    if (creating || progress || loading || !image.trim()) return;
    if (missing) return pull();
    const form = new FormData(event.currentTarget);
    const privileged = form.get('mode') === 'privileged';
    setError('');
    setCreating(true);
    try {
      const result = await containersApi.run({
        image: image.trim(), name: form.get('name').trim(), command: form.get('command'),
        ...(localDocker ? dockerSettings(form) : {}),
        ...(docker ? { runtime: 'docker', restart } : { cpuset: form.get('cpuset'), privileged, rootless: !privileged }),
      });
      onLaunch(result, image.trim(), docker);
    } catch (err) {
      setError(err.message || 'Failed to start container.');
      setCreating(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="run-title" onClose={onClose} onCancel={(event) => { if (creating) event.preventDefault(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-[#424754] bg-[#1c1b1d] p-5 text-[#e5e1e4] shadow-2xl backdrop:bg-black/75 sm:p-7">
      <div className="mb-6 flex items-center justify-between gap-3">
        <h2 id="run-title" className="font-['Space_Grotesk'] text-2xl font-bold">Run New Container</h2>
        <button aria-label="Close" disabled={creating} onClick={() => dialog.current.close()} className="rounded-lg p-2 hover:bg-[#353437]">
          <span aria-hidden="true" className="material-symbols-outlined">close</span>
        </button>
      </div>
      <form onSubmit={launch}>
        <fieldset disabled={creating || !!progress || runtime.loading} className="grid min-w-0 gap-5 text-sm font-semibold">
          <div>
            <label>Runtime
              <select className={field} value={docker ? 'docker' : 'native'} onChange={(e) => {
                setEngine(e.target.value);
                choose(null);
              }}>
                <option value="docker" disabled={!runtime.data?.available}>Docker</option>
                <option value="native">LinuxForge · C engine</option>
              </select>
            </label>
            <p className="mt-2 text-xs font-normal leading-relaxed text-[#c2c6d6]">
              {process.env.NEXT_PUBLIC_PRACTICE === 'true' ? 'Practice mode simulates launches without running your command.' :
                runtime.loading ? 'Checking runtimes…' : docker ? 'Select a local image or enter a public Docker Hub name. Only pull images you trust.' :
                'Uses the LinuxForge registry. An engine running without root privileges simulates launches. Failed starts are saved with a reason.'}
            </p>
            {!runtime.loading && !runtime.data?.available && <p className="mt-2 text-xs font-normal text-[#ffcf99]">
              {runtime.error || runtime.data?.error || 'Docker is unavailable.'}
            </p>}
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className="min-w-0">Image
              {localDocker ? <>
                <input required className={field} list="docker-images" placeholder="owner/image:tag" autoComplete="off"
                  value={image} onChange={e => choose(e.target.value)} />
                <datalist id="docker-images">{images.map(tag => <option key={tag} value={tag} />)}</datalist>
              </> : <select required className={field} value={image} onChange={(e) => choose(e.target.value)}>
                {!images.length && <option value="">{loading ? 'Loading…' : 'No local images'}</option>}
                {images.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
              </select>}
            </label>
            <label className="min-w-0">Container name
              <input className={field} name="name" placeholder="Optional, e.g. demo-web" />
            </label>
          </div>
          {localDocker && <div className="-mt-2 flex flex-wrap items-center gap-3 text-xs">
            <button type="button" disabled={!image.trim()} onClick={pull}
              className="rounded-lg bg-[#adc6ff]/10 px-3 py-2 text-[#adc6ff] hover:bg-[#adc6ff]/20 disabled:opacity-50">
              {missing ? 'Pull from Docker Hub' : 'Pull latest copy'}
            </button>
            <span role="status" className="min-w-0 flex-1 break-words font-normal text-[#c2c6d6]">
              {progress || (missing ? 'Pull the image before launching.' : 'Available locally')}
            </span>
          </div>}
          <label>Command
            <input className={field} name="command" placeholder="Use the image default" value={command ?? (docker ? defaultCommand(image) : '')}
              onChange={(e) => setCommand(e.target.value)} />
          </label>
          {localDocker && <DockerSettings volumes={runtime.data?.volumes} />}
          {docker ? <RestartPolicy value={restart} onChange={setRestart} /> : (
            <div className="grid gap-4 sm:grid-cols-2">
              <label>CPU set<input className={field} name="cpuset" placeholder="Optional, e.g. 0-1" /></label>
              <label>Mode
                <select className={field} name="mode">
                  <option value="rootless">Rootless</option>
                  <option value="privileged">Privileged</option>
                </select>
              </label>
            </div>
          )}
          {!loading && !docker && !image && <p className="text-xs font-normal text-[#ffcf99]">
            {registry.error || 'Create an image in Container Registry before launching.'}</p>}
          {error && <p role="alert" className="break-words font-normal text-[#ffb4ab]">{error}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={loading || !image.trim() || missing} className="flex-1 rounded-xl bg-[#adc6ff] px-3 py-3 font-bold text-[#002e6a] hover:bg-[#d8e2ff] disabled:opacity-50">
              {creating ? 'Launching…' : 'Launch Container'}
            </button>
            <button type="button" onClick={() => dialog.current.close()} className="rounded-xl border border-[#424754] px-5 py-3 text-[#c2c6d6] hover:bg-[#353437]">Cancel</button>
          </div>
        </fieldset>
        {progress && <button type="button" className="mt-3 text-sm text-[#ffb4ab]" onClick={() => download.current?.abort()}>Cancel pull</button>}
      </form>
    </dialog>
  );
}

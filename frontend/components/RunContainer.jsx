'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { containersApi } from '@/lib/api';
import DockerSettings, { dockerSettings } from './DockerSettings';

const field = 'lf-field';
const policies = { no: 'Never', 'on-failure': 'On failure', always: 'Always', 'unless-stopped': 'Unless stopped' };

export function RestartPolicy({ value, onChange, disabled, compact = false }) {
  return (
    <label className={compact ? 'flex flex-wrap items-center gap-2 text-xs text-lf-muted' : 'text-sm font-semibold'}>
      Auto-restart
      <select disabled={disabled} className={compact ? 'rounded border border-lf-muted bg-lf-paper p-2 text-xs text-lf-ink' : field + ' mt-2'}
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
      className="lf-dialog">
      <header>
        <h2 id="run-title">Run container</h2>
        <Button aria-label="Close launch dialog" disabled={creating} onClick={() => dialog.current.close()} className="lf-tool">
          <span aria-hidden="true" className="material-symbols-outlined">close</span>
        </Button>
      </header>
      <form onSubmit={launch}>
        <div className="lf-dialog-body">
          <fieldset disabled={creating || !!progress || runtime.loading} className="grid min-w-0 gap-5 text-sm font-semibold">
            <div>
              <label>Runtime
                <select className={field + ' mt-2'} value={docker ? 'docker' : 'native'} onChange={(e) => {
                  setEngine(e.target.value);
                  choose(null);
                }}>
                  <option value="docker" disabled={!runtime.data?.available}>Docker</option>
                  <option value="native">LinuxForge · C engine</option>
                </select>
              </label>
              <p className="mt-2 text-xs font-normal leading-relaxed text-lf-muted">
                {process.env.NEXT_PUBLIC_PRACTICE === 'true' ? 'Practice mode simulates launches without running your command.' :
                  runtime.loading ? 'Checking runtimes…' : docker ? 'Select a local image or enter a public Docker Hub name. Only pull images you trust.' :
                  'Uses the LinuxForge registry. Native launches require a Linux engine with root privileges. Choose Docker to run as an ordinary user.'}
              </p>
              {!runtime.loading && !runtime.data?.available && <p className="mt-2 text-xs font-normal text-lf-accent">
                {runtime.error || runtime.data?.error || 'Docker is unavailable.'}
              </p>}
            </div>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              {docker ? (
                <Field className="min-w-0 gap-2">
                  <FieldLabel>Image <span aria-hidden="true" className="text-xs font-normal text-lf-accent">(required)</span></FieldLabel>
                  <Input required className={field} list="docker-images" placeholder={localDocker ? 'owner/image:tag' : 'e.g. alpine:latest'}
                    autoComplete="off" value={image} onValueChange={choose} />
                  <datalist id="docker-images">{images.map(tag => <option key={tag} value={tag} />)}</datalist>
                </Field>
              ) : (
                <label className="min-w-0">Image <span aria-hidden="true" className="text-xs font-normal text-lf-accent">(required)</span>
                  <select required className={field + ' mt-2'} value={image} onChange={(e) => choose(e.target.value)}>
                    {!images.length && <option value="">{loading ? 'Loading…' : 'No local images'}</option>}
                    {images.map(tag => <option key={tag} value={tag}>{tag}</option>)}
                  </select>
                </label>
              )}
              <Field className="min-w-0 gap-2">
                <FieldLabel>Container name</FieldLabel>
                <Input className={field} name="name" placeholder="Optional, e.g. demo-web" />
              </Field>
            </div>
            {localDocker && <div className="-mt-2 flex flex-wrap items-center gap-3 text-xs">
              <Button type="button" disabled={!image.trim()} onClick={pull}
                className="lf-btn" data-agent-confirm="Downloads this image from Docker Hub">
                {missing ? 'Pull from Docker Hub' : 'Pull latest copy'}
              </Button>
              <span role="status" className="min-w-0 flex-1 break-words font-normal text-lf-muted">
                {progress || (missing ? 'Pull the image before launching.' : 'Available locally')}
              </span>
            </div>}
            <Field className="gap-2">
              <FieldLabel>Command</FieldLabel>
              <Input className={field} name="command" placeholder="Use the image default"
                value={command ?? (docker ? defaultCommand(image) : '')} onValueChange={setCommand} />
            </Field>
            {localDocker && <DockerSettings volumes={runtime.data?.volumes} />}
            {docker ? <RestartPolicy value={restart} onChange={setRestart} /> : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field className="gap-2">
                  <FieldLabel>CPU set</FieldLabel>
                  <Input className={field} name="cpuset" placeholder="Optional, e.g. 0-1" />
                </Field>
                <label>Mode
                  <select className={field + ' mt-2'} name="mode">
                    <option value="rootless">Rootless</option>
                    <option value="privileged">Privileged</option>
                  </select>
                </label>
              </div>
            )}
            {!loading && !docker && !image && <p className="text-xs font-normal text-lf-accent">
              {registry.error || <>Create an image in the <Link className="underline" href="/registry">Container Registry</Link> before launching.</>}</p>}
          </fieldset>
        </div>
        {error && <p role="alert" className="break-words text-lf-ink">{error}</p>}
        <footer>
          <Button type="submit" disabled={creating || !!progress || loading || !image.trim() || missing} className="lf-btn lf-primary flex-1"
            data-agent-confirm="Launches a new container with the selected settings">
            {creating ? 'Launching…' : 'Launch container'}
          </Button>
          <Button type="button" disabled={creating} onClick={() => progress ? download.current?.abort() : dialog.current.close()} className="lf-btn">
            {progress ? 'Cancel pull' : 'Cancel'}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}

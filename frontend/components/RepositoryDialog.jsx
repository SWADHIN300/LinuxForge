'use client';

import { useEffect, useRef, useState } from 'react';
import { containersApi } from '@/lib/api';

const field = 'mt-1.5 w-full rounded-lg border border-[#424754] bg-[#0e0e10] px-3 py-2.5 font-mono text-sm font-normal text-white outline-none focus:border-[#adc6ff]';
const secondary = 'rounded-xl border border-[#424754] px-4 py-3 text-[#c2c6d6] hover:bg-[#353437]';

export default function RepositoryDialog({ app, onClose, onComplete }) {
  const dialog = useRef(null);
  const task = useRef(null);
  const output = useRef(null);
  const [local, setLocal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState([]);
  const [error, setError] = useState('');
  const [publicUrl, setPublicUrl] = useState('');

  useEffect(() => {
    dialog.current.showModal();
    return () => task.current?.abort();
  }, []);

  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [lines]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setError('');
    setLines([]);
    const progress = line => setLines(previous => [...previous.slice(-99), line]);
    try {
      if (app) {
        const url = await containersApi.share(app.id, progress, controller.signal);
        setPublicUrl(url);
        onComplete();
      } else {
        const result = await containersApi.deploy({
          source: form.get('source').trim(), branch: form.get('branch').trim(),
          directory: form.get('directory').trim(), name: form.get('name').trim(),
          appPort: Number(form.get('appPort')), hostPort: Number(form.get('hostPort')),
        }, progress, controller.signal);
        onComplete(result);
      }
    } catch (err) {
      setError(controller.signal.aborted ? 'Cancelled.' : err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="repo-title" onClose={onClose} onCancel={event => { if (busy) event.preventDefault(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-[#424754] bg-[#1c1b1d] p-5 text-[#e5e1e4] shadow-2xl backdrop:bg-black/75 sm:p-7">
      <h2 id="repo-title" className="font-['Space_Grotesk'] text-2xl font-bold">{publicUrl ? 'Public link ready' : app ? 'Share publicly?' : 'Deploy repository'}</h2>
      {publicUrl ? (
        <div className="mt-4 space-y-4 text-sm">
          <p role="status" className="break-words">Anyone with this link can access {app.name} while sharing is on.</p>
          <a className="block break-all text-[#4cd7f6] underline" href={publicUrl} target="_blank" rel="noopener noreferrer">{publicUrl}</a>
          <button className={secondary} onClick={() => dialog.current.close()}>Done</button>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-4 text-sm">
          {app ? (
            <div className="space-y-3 leading-relaxed text-[#c2c6d6]">
              <p>Anyone with the link can access <strong className="break-all text-white">{app.name}</strong> on container port {app.ports[0].container} without signing in. Check the app for private data first.</p>
              <p>LinuxForge runs Cloudflare Tunnel in a helper container. The temporary HTTPS link ends when you stop sharing, stop the app or restart it. Keep Docker and the API running.</p>
            </div>
          ) : (
            <fieldset disabled={busy} className="grid min-w-0 gap-4 font-semibold">
              <div className="flex rounded-xl bg-[#0e0e10] p-1">
                {['GitHub', 'Local Git'].map((title, i) => (
                  <button key={title} type="button" aria-pressed={local === !!i} onClick={() => setLocal(!!i)}
                    className={`flex-1 rounded-lg px-3 py-2 ${local === !!i ? 'bg-[#adc6ff]/15 text-[#adc6ff]' : 'text-[#c2c6d6]'}`}>{title}</button>
                ))}
              </div>
              <label>{local ? 'Absolute path on this computer' : 'Public GitHub URL'}
                <input key={String(local)} name="source" className={field} type={local ? 'text' : 'url'} required
                  placeholder={local ? 'Path to your Git checkout' : 'https://github.com/owner/project'} autoComplete="off" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label>Branch or tag<input className={field} name="branch" placeholder="Default branch" /></label>
                <label>App directory<input className={field} name="directory" placeholder="Repo root" /></label>
              </div>
              <label>Container name<input className={field} name="name" placeholder="Generated if blank" /></label>
              <div className="grid grid-cols-2 gap-3">
                <label>Local port<input className={field} required type="number" min="1" max="65535" name="hostPort" defaultValue="8080" /></label>
                <label>App port<input className={field} required type="number" min="1" max="65535" name="appPort" defaultValue="3000" /></label>
              </div>
              <p className="text-xs font-normal leading-relaxed text-[#c2c6d6]">
                Builds committed files with Docker. Use a Dockerfile, npm start, a Vite build or a static site. Match the app port to your server. Only deploy code you trust.
              </p>
              <div className="flex items-center gap-2 text-xs text-[#4cd7f6]">
                <span aria-hidden="true" className="material-symbols-outlined">lock</span>
                Local access only · Auto-restart off
              </div>
            </fieldset>
          )}
          {!!lines.length && <pre ref={output} aria-label="Progress" className="max-h-36 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-[#0e0e10] p-3 text-xs leading-5 text-[#c2c6d6]">{lines.join('\n')}</pre>}
          {error && <p role="alert" className="break-words text-[#ffb4ab]">{error}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={busy} className="flex-1 rounded-xl bg-[#adc6ff] px-3 py-3 font-bold text-[#002e6a] hover:bg-[#d8e2ff] disabled:opacity-60">
              {busy ? (app ? 'Connecting…' : 'Deploying…') : app ? 'Create public link' : 'Build and run'}
            </button>
            <button className={secondary} type="button" onClick={() => busy ? task.current?.abort() : dialog.current.close()}>Cancel</button>
          </div>
        </form>
      )}
    </dialog>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { terminalApi } from '@/lib/api';

export default function ContainerTerminal({ container, onClose }) {
  const dialog = useRef(null);
  const surface = useRef(null);
  const [state, setState] = useState('Connecting…');
  const [error, setError] = useState('');
  const id = container.id;

  useEffect(() => {
    dialog.current.showModal();
    const abort = new AbortController();
    let session, terminal, observer, timer;
    let input = '';
    let size = {};
    let pending = false;
    let ended = false;

    function disconnect() {
      ended = true;
      clearTimeout(timer);
      observer?.disconnect();
      abort.abort();
      if (session) {
        terminalApi.close(id, session).catch(() => {});
        session = null;
      }
    }

    function failed(err) {
      if (ended) return;
      setState('Disconnected');
      setError(err.message || 'Could not connect to the container.');
      disconnect();
    }

    // Only one exchange can consume the session output at a time.
    async function exchange() {
      if (ended || pending || !session) return;
      clearTimeout(timer);
      pending = true;
      try {
        const data = { ...size, input: input.slice(0, 1024) };
        input = input.slice(data.input.length);
        size = {};
        const reply = await terminalApi.exchange(id, session, data, abort.signal);
        if (ended) return;
        if (reply.output) terminal.write(reply.output);
        if (reply.closed) {
          setState('Shell exited');
          disconnect();
          return;
        }
        timer = setTimeout(exchange, input ? 0 : 180);
      } catch (err) {
        failed(err);
      } finally {
        pending = false;
      }
    }

    async function connect() {
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import('@xterm/xterm'), import('@xterm/addon-fit'), import('@xterm/xterm/css/xterm.css'),
      ]);
      if (ended) return;
      terminal = new Terminal({
        cursorBlink: true,
        fontSize: 14,
        fontFamily: '"JetBrains Mono", monospace',
        theme: { background: '#0e0e10', foreground: '#e5e1e4', cursor: '#adc6ff' },
      });
      const fit = new FitAddon();
      terminal.loadAddon(fit);
      terminal.open(surface.current);
      fit.fit();
      observer = new ResizeObserver(() => fit.fit());
      observer.observe(surface.current);
      terminal.onResize(({ cols, rows }) => { size = { cols, rows }; });
      terminal.onData((data) => {
        if (ended) return;
        input += data;
        exchange();
      });
      const result = await terminalApi.open(id, { cols: terminal.cols, rows: terminal.rows });
      session = result.session;
      // The user may have closed the dialog during the launch request.
      if (ended) return disconnect();
      setState('Connected');
      terminal.focus();
      exchange();
    }

    window.addEventListener('pagehide', disconnect);
    connect().catch(failed);
    return () => {
      window.removeEventListener('pagehide', disconnect);
      disconnect();
      terminal?.dispose();
    };
  }, [id]);

  return (
    <dialog ref={dialog} aria-labelledby="terminal-title" onClose={onClose}
      className="m-auto w-[calc(100%-1rem)] max-w-5xl overflow-hidden rounded-xl border border-[#424754] bg-[#0e0e10] text-[#e5e1e4] shadow-2xl backdrop:bg-black/75">
      <div className="flex items-center justify-between gap-3 bg-[#201f22] p-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="material-symbols-outlined text-[#adc6ff]">terminal</span>
          <h2 id="terminal-title" className="truncate font-mono text-sm">Shell · {container.name || id}</h2>
        </div>
        <button aria-label="Close terminal" onClick={() => dialog.current.close()} className="rounded-lg p-2 hover:bg-[#353437]">
          <span aria-hidden="true" className="material-symbols-outlined">close</span>
        </button>
      </div>
      <div className="relative h-[min(64dvh,36rem)] p-3 sm:p-5">
        <div ref={surface} className="h-full" />
        {error && <p role="alert" className="absolute inset-x-4 bottom-4 break-words rounded-lg bg-[#331c1c] p-4 text-sm text-[#ffb4ab]">{error}</p>}
      </div>
      <footer className="flex justify-between border-t border-[#353437] px-4 py-3 text-xs text-[#c2c6d6]">
        <span role="status" className={state === 'Connected' ? 'text-[#4cd7f6]' : ''}>{state}</span>
        <span className="font-mono">{process.env.NEXT_PUBLIC_PRACTICE === 'true' ? 'Practice' : 'Docker'} · {id}</span>
      </footer>
    </dialog>
  );
}

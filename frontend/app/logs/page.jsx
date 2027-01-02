'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import useEngineQuery from '@/lib/useEngineQuery';
import { containersApi, logsApi } from '@/lib/api';

const LEVEL_STYLE = {
  'INFO': 'text-lf-ink',
  'WARN': 'font-semibold text-lf-ink',
  'ERR!': 'font-bold underline text-lf-ink',
  'DONE': 'text-lf-accent',
};

export default function LogsPage() {
  const sources = useEngineQuery(containersApi.live, 5000);
  const containers = sources.data || [];
  const [selected, setActive] = useState('');
  const current = containers.find((c) => c.id === selected) || containers[0];
  const active = current?.id;
  const fetchLogs = useCallback(() => logsApi.get(active), [active]);
  const [follow, setFollow] = useState(true);
  const result = useEngineQuery(active ? fetchLogs : null, follow ? 1000 : 0);
  const logs = useMemo(() => (result.data?.lines || []).map(({ timestamp, message }) => ({
    ts: timestamp, msg: message,
    level: /\b(error|failed|fatal)\b/i.test(message) ? 'ERR!' : /\bwarn(ing)?\b/i.test(message) ? 'WARN' : 'INFO',
  })), [result.data]);
  const [hidden, setHidden] = useState(null);
  const [filter, setFilter]   = useState('');
  const bottomRef             = useRef(null);


  useEffect(() => {
    if (follow && bottomRef.current) bottomRef.current.scrollTop = bottomRef.current.scrollHeight;
  }, [logs, follow]);

  let visible = logs;
  if (hidden && result.data && hidden.id === active) {
    if (current.runtime === 'docker') {
      visible = logs.filter((line) => line.ts > hidden.timestamp);
    } else if (hidden.total <= result.data.total_lines) {
      visible = logs.slice(Math.max(0, hidden.total - (result.data.total_lines - logs.length)));
    }
  }
  const filtered = visible.filter((l) =>
    !filter || l.msg?.toLowerCase().includes(filter.toLowerCase()) || l.level?.includes(filter.toUpperCase())
  );

  const errCount  = visible.filter((l) => l.level === 'ERR!').length;
  const warnCount = visible.filter((l) => l.level === 'WARN').length;

  return (
    <div className="flex h-[calc(100dvh-13rem)] min-h-[36rem] flex-col overflow-hidden border-y border-lf-rule md:flex-row">

      {/* ── Container sidebar ─────────────────────────────────── */}
      <aside className="max-h-40 overflow-y-auto md:max-h-none md:w-56 shrink-0 bg-lf-paper border-b md:border-b-0 md:border-r border-lf-rule flex flex-col">
        <div className="px-5 pt-6 pb-4">
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-lf-muted mb-3">Active Nodes</div>
          <div className="space-y-1">
            {containers.map((c) => (
              <button
                key={c.id}
                onClick={() => setActive(c.id)}
                className={`w-full flex items-center justify-between p-3 rounded-l-lg transition-colors text-left ${
                  active === c.id
                    ? 'bg-lf-soft text-lf-accent border-r-2 border-lf-accent font-semibold'
                    : 'text-lf-muted hover:bg-lf-soft hover:text-lf-ink'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full bg-lf-accent ${active === c.id ? 'animate-pulse' : ''}`} />
                  <span className="break-all font-mono text-sm">{c.name || c.id}</span>
                </div>
                <span className="pl-1 text-[10px] opacity-80 font-mono">{c.id}</span>
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* ── Main log area ──────────────────────────────────────── */}
      <main className="min-h-0 flex-1 flex flex-col bg-lf-paper min-w-0">

        {/* Header bar */}
        <div className="min-h-14 shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 md:px-6 bg-lf-soft border-b border-lf-rule">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lf-accent text-xl">terminal</span>
              <h1 className="font-['Space_Grotesk'] font-bold text-lg tracking-tight text-lf-ink">{active || 'Container logs'}</h1>
            </div>
            <div className="h-4 w-px bg-lf-soft" />
            {/* Follow toggle */}
            <button
              aria-pressed={follow} onClick={() => setFollow((f) => !f)}
              className="flex items-center gap-2 px-3 py-1 bg-lf-paper rounded border border-lf-rule"
            >
              <span className="text-[10px] font-bold text-lf-ink uppercase tracking-widest">{follow ? 'Follow · 1s' : 'Paused'}</span>
              <div className={`w-8 h-4 rounded-full relative transition-colors ${follow ? 'bg-lf-accent/20' : 'bg-lf-soft'}`}>
                <div className={`absolute top-0.5 w-3 h-3 rounded-full transition-colors ${follow ? 'right-0.5 bg-lf-accent' : 'left-0.5 bg-lf-muted'}`} />
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-lf-soft px-3 py-1.5 rounded text-xs font-medium text-lf-muted">
              <span>Latest 100 lines</span>
            </div>
            <button
              disabled={!logs.length} onClick={() => setHidden({ id: active, total: result.data.total_lines, timestamp: logs.at(-1).ts })}
              className="flex items-center gap-2 px-4 py-1.5 text-xs font-bold text-lf-ink bg-lf-soft hover:bg-lf-soft rounded transition-colors active:scale-95"
            >
              <span className="material-symbols-outlined text-sm">delete_sweep</span>
              Clear view
            </button>
          </div>
        </div>

        {/* Terminal canvas */}
        <div ref={bottomRef} className="flex-1 overflow-y-auto p-4 md:p-6 font-mono text-[13px] leading-relaxed bg-lf-paper">
          <div className="space-y-1">
            {(sources.error || result.error) && <p role="alert">{sources.error || result.error}</p>}
            {(sources.loading || result.loading) && <p>Loading logs…</p>}
            {!sources.loading && !result.loading && !sources.error && !result.error && !filtered.length && <p>No matching log entries.</p>}
            {filtered.map((l, i) => (
              <div key={i} className="flex flex-wrap gap-x-3 group hover:bg-lf-soft px-2 -mx-2 rounded transition-colors">
                <span className="text-lf-muted shrink-0 select-none" title={l.ts}>{typeof l.ts === 'string' && /^\d{4}-\d\d-\d\dT/.test(l.ts) ? l.ts.slice(11, 19) : l.ts}</span>
                <span className={`font-bold shrink-0 ${LEVEL_STYLE[l.level] ?? 'text-lf-muted'}`}>[{l.level}]</span>
                <span className={`min-w-0 flex-1 break-all whitespace-pre-wrap ${l.level === 'ERR!' ? 'text-lf-ink' : 'text-lf-ink'}`}>{l.msg}</span>
              </div>
            ))}
            {/* Blinking cursor */}
            <div className="flex items-center gap-2 mt-1">
              <span className="text-lf-accent opacity-30 select-none font-mono text-xs">►</span>
              <div className="w-2 h-4 bg-lf-accent animate-pulse opacity-60" />
            </div>
          </div>
        </div>

        {/* Footer filter bar */}
        <footer className="min-h-20 py-2 flex-wrap shrink-0 bg-lf-paper border-t border-lf-rule px-6 flex items-center gap-6">
          <div className="min-w-40 flex-1 relative flex items-center group">
            <span className="material-symbols-outlined absolute left-4 text-lf-muted group-focus-within:text-lf-accent transition-colors">search</span>
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full bg-lf-paper border border-lf-rule rounded pl-12 pr-4 py-3 text-sm font-mono focus:ring-1 focus:ring-lf-accent/50 focus:border-lf-accent transition-colors outline-none text-lf-ink placeholder:text-lf-muted"
              aria-label="Filter logs"
              placeholder="Filter logs by keyword, ID, or level..."
            />
          </div>
          <div className="flex items-center gap-3 flex-wrap text-lf-muted text-xs font-mono">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-lf-accent" />
              {filtered.length} Lines
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-lf-ink rounded-none" />
              {errCount} Errors
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full border border-lf-ink" />
              {warnCount} Warnings
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}

'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import useEngineQuery from '@/lib/useEngineQuery';
import { containersApi, logsApi } from '@/lib/api';

const LEVEL_STYLE = {
  'INFO': 'text-[#acedff]',
  'WARN': 'text-[#d0bcff]',
  'ERR!': 'text-[#ffb4ab]',
  'DONE': 'text-[#4cd7f6]',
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
    <div className={`flex flex-col md:flex-row overflow-hidden ${process.env.NEXT_PUBLIC_PRACTICE === 'true' ? 'h-[calc(100dvh-12rem)]' : 'h-[calc(100dvh-4rem)] -m-4 md:-m-8'}`}>

      {/* ── Container sidebar ─────────────────────────────────── */}
      <aside className="max-h-40 overflow-y-auto md:max-h-none md:w-56 shrink-0 bg-[#131315] border-r border-[#424754]/20 flex flex-col">
        <div className="px-5 pt-6 pb-4">
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8c909f] mb-3">Active Nodes</div>
          <div className="space-y-1">
            {containers.map((c) => (
              <button
                key={c.id}
                onClick={() => setActive(c.id)}
                className={`w-full flex items-center justify-between p-3 rounded-l-lg transition-all text-left ${
                  active === c.id
                    ? 'bg-[#1c1b1d] text-[#adc6ff] border-r-2 border-[#adc6ff] font-semibold'
                    : 'text-zinc-400 hover:bg-[#1c1b1d] hover:text-zinc-200'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full bg-[#4cd7f6] ${active === c.id ? 'animate-pulse' : ''}`} />
                  <span className="break-all font-mono text-sm">{c.name || c.id}</span>
                </div>
                <span className="pl-1 text-[10px] opacity-80 font-mono">{c.id}</span>
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* ── Main log area ──────────────────────────────────────── */}
      <main className="min-h-0 flex-1 flex flex-col bg-[#131315] min-w-0">

        {/* Header bar */}
        <div className="min-h-14 shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 md:px-6 bg-[#1c1b1d] border-b border-[#424754]/10">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#adc6ff] text-xl">terminal</span>
              <h1 className="font-['Space_Grotesk'] font-bold text-lg tracking-tight text-[#e5e1e4]">{active || 'Container logs'}</h1>
            </div>
            <div className="h-4 w-px bg-[#424754]/50" />
            {/* Follow toggle */}
            <button
              aria-pressed={follow} onClick={() => setFollow((f) => !f)}
              className="flex items-center gap-2 px-3 py-1 bg-[#0e0e10] rounded-lg border border-[#424754]/20"
            >
              <span className="text-[10px] font-bold text-zinc-300 uppercase tracking-widest">{follow ? 'Follow · 1s' : 'Paused'}</span>
              <div className={`w-8 h-4 rounded-full relative transition-colors ${follow ? 'bg-[#adc6ff]/20' : 'bg-[#353437]'}`}>
                <div className={`absolute top-0.5 w-3 h-3 rounded-full transition-all ${follow ? 'right-0.5 bg-[#adc6ff]' : 'left-0.5 bg-zinc-600'}`} />
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-[#353437]/40 px-3 py-1.5 rounded-lg text-xs font-medium text-[#c2c6d6]">
              <span>Latest 100 lines</span>
            </div>
            <button
              disabled={!logs.length} onClick={() => setHidden({ id: active, total: result.data.total_lines, timestamp: logs.at(-1).ts })}
              className="flex items-center gap-2 px-4 py-1.5 text-xs font-bold text-[#ffb4ab] bg-[#ffb4ab]/10 hover:bg-[#ffb4ab]/20 rounded-lg transition-all active:scale-95"
            >
              <span className="material-symbols-outlined text-sm">delete_sweep</span>
              Clear view
            </button>
          </div>
        </div>

        {/* Terminal canvas */}
        <div ref={bottomRef} className="flex-1 overflow-y-auto p-4 md:p-6 font-mono text-[13px] leading-relaxed bg-[#0e0e10]">
          <div className="space-y-1">
            {(sources.error || result.error) && <p role="alert">{sources.error || result.error}</p>}
            {(sources.loading || result.loading) && <p>Loading logs…</p>}
            {!sources.loading && !result.loading && !sources.error && !result.error && !filtered.length && <p>No matching log entries.</p>}
            {filtered.map((l, i) => (
              <div key={i} className="flex flex-wrap gap-x-3 group hover:bg-white/5 px-2 -mx-2 rounded transition-colors">
                <span className="text-zinc-400 shrink-0 select-none" title={l.ts}>{typeof l.ts === 'string' && /^\d{4}-\d\d-\d\dT/.test(l.ts) ? l.ts.slice(11, 19) : l.ts}</span>
                <span className={`font-bold shrink-0 ${LEVEL_STYLE[l.level] ?? 'text-zinc-400'}`}>[{l.level}]</span>
                <span className={`min-w-0 flex-1 break-all whitespace-pre-wrap ${l.level === 'ERR!' ? 'text-[#ffdad6]' : 'text-zinc-300'}`}>{l.msg}</span>
              </div>
            ))}
            {/* Blinking cursor */}
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[#adc6ff] opacity-30 select-none font-mono text-xs">►</span>
              <div className="w-2 h-4 bg-[#adc6ff] animate-pulse opacity-60" />
            </div>
          </div>
        </div>

        {/* Footer filter bar */}
        <footer className="min-h-20 py-2 flex-wrap shrink-0 bg-[#201f22] border-t border-[#424754]/10 px-6 flex items-center gap-6">
          <div className="min-w-40 flex-1 relative flex items-center group">
            <span className="material-symbols-outlined absolute left-4 text-zinc-500 group-focus-within:text-[#adc6ff] transition-colors">search</span>
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full bg-[#0e0e10] border border-[#424754]/20 rounded-xl pl-12 pr-4 py-3 text-sm font-mono focus:ring-1 focus:ring-[#adc6ff]/50 focus:border-[#adc6ff]/50 transition-all outline-none text-[#e5e1e4] placeholder:text-zinc-600"
              placeholder="Filter logs by keyword, ID, or level..."
            />
          </div>
          <div className="flex items-center gap-4 text-zinc-500 text-xs font-mono shrink-0">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#4cd7f6]" />
              {filtered.length} Lines
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#ffb4ab]" />
              {errCount} Errors
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#d0bcff]" />
              {warnCount} Warnings
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}

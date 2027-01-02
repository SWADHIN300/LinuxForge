'use client';

import { useEffect, useMemo, useState } from 'react';
import { stacksApi } from '@/lib/api';

function timeAgo(value) {
  if (!value) return 'Unknown';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const diffMins = Math.max(1, Math.floor((Date.now() - date.getTime()) / 60000));
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export default function StacksPage() {
  const [stacks, setStacks] = useState([]);
  const [deployOpen, setDeployOpen] = useState(false);
  const [stackFile, setStackFile] = useState('stacks/test.json');
  const [loading, setLoading] = useState(true);
  const [deploying, setDeploying] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadStacks = async () => {
    try {
      const list = await stacksApi.list();
      setError('');
      const items = Array.isArray(list) ? list : [];
      const detailed = await Promise.all(items.map(async (stack) => {
        try {
          const status = await stacksApi.get(stack.name);
          return {
            ...stack,
            containers: Array.isArray(status?.containers) ? status.containers : [],
          };
        } catch {
          return {
            ...stack,
            containers: [],
          };
        }
      }));
      setStacks(detailed);
    } catch (err) {
      setError(err.message || 'Failed to load stack state.');
      setStacks([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => { if (active) loadStacks(); });
    return () => { active = false; };
  }, []);

  const runningCount = useMemo(() => stacks.filter((stack) => stack.status === 'running').length, [stacks]);

  const handleDeploy = async () => {
    setError('');
    setNotice('');

    if (!stackFile.trim()) {
      setError('Stack file path is required.');
      return;
    }

    setDeploying(true);
    try {
      const result = await stacksApi.up(stackFile.trim());
      await loadStacks();
      setNotice(`Stack ${result.name || stackFile} deployed successfully.`);
      setDeployOpen(false);
    } catch (err) {
      setError(err.message || 'Stack deployment failed.');
    } finally {
      setDeploying(false);
    }
  };

  const handleStop = async (stackName) => {
    setError('');
    setNotice('');
    try {
      await stacksApi.down(stackName);
      await loadStacks();
      setNotice(`Stack ${stackName} stopped.`);
    } catch (err) {
      setError(err.message || `Failed to stop ${stackName}.`);
    }
  };

  return (
    <div className="lf-section space-y-8 animate-fade-in">
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="lf-title mb-2">Stack Manager</h1>
          <p className="text-lf-muted">Deploy multi-container applications from stack definition files.</p>
        </div>
        <button onClick={() => setDeployOpen(true)} className="lf-btn lf-primary">
          <span aria-hidden="true" className="material-symbols-outlined">add</span>Deploy Stack
        </button>
      </div>

      {(error || notice) && (
        <div className={`rounded border px-5 py-4 text-sm ${error ? 'border-lf-muted bg-lf-soft text-lf-ink' : 'border-lf-accent/20 bg-lf-accent/10 text-lf-hover'}`}>
          {error || notice}
        </div>
      )}

      <dl className="lf-summary">
        {[
          ['Active stacks', runningCount],
          ['Tracked definitions', stacks.length],
          ['Recommended demo', 'stacks/test.json'],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{loading ? '—' : value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {loading && (
          <div className="lg:col-span-2 py-10 text-center text-lf-muted">
            Loading stack state...
          </div>
        )}

        {!loading && stacks.length === 0 && (
          <div className="lg:col-span-2 py-10 text-center text-lf-muted">
            No stacks found. Deploy one from a stack file to get started.
          </div>
        )}

        {!loading && stacks.map((stack) => {
          const isRunning = stack.status === 'running';
          const containers = Array.isArray(stack.containers) ? stack.containers : [];
          return (
            <section key={stack.name} className={`overflow-hidden border-t-2 ${isRunning ? 'border-lf-accent' : 'border-lf-rule'}`}>
              <div className="py-5">
                <div className="flex flex-wrap justify-between items-start gap-2 mb-6">
                  <div className="flex items-center gap-3">
                    <div className={`w-3 h-3 rounded-full ${isRunning ? 'bg-lf-accent' : 'bg-lf-muted'}`} />
                    <h3 className="font-['Space_Grotesk'] text-2xl font-bold text-lf-ink">{stack.name}</h3>
                  </div>
                  <span className={`font-mono text-xs px-2 py-1 rounded ${isRunning ? 'text-lf-accent bg-lf-accent/10' : 'text-lf-muted bg-lf-soft'}`}>{String(stack.status || 'unknown').toUpperCase()}</span>
                </div>

                <div className="flex flex-wrap gap-x-8 gap-y-3 mb-6">
                  {[
                    ['UPTIME', timeAgo(stack.created_at), 'text-lf-accent'],
                    ['SOURCE', stack.source_file || '—', 'text-lf-accent'],
                    ['CONTAINERS', `${containers.length}`, 'text-lf-accent'],
                  ].map(([label, value, color]) => (
                    <div key={label} className="min-w-0">
                      <p className="text-[10px] uppercase tracking-widest text-lf-muted mb-1">{label}</p>
                      <p className={`font-mono text-sm font-bold break-all ${color}`}>{value}</p>
                    </div>
                  ))}
                </div>

                <div className="space-y-3 mb-8">
                  <p className="text-xs font-bold text-lf-muted uppercase tracking-wider">Active Containers</p>
                  {containers.length === 0 && (
                    <div className="p-3 bg-lf-paper rounded border border-lf-rule text-sm text-lf-muted">
                      No container details available for this stack yet.
                    </div>
                  )}
                  {containers.map((container) => (
                    <div key={container.id || container.name} className="flex items-center justify-between p-3 bg-lf-paper rounded border border-lf-rule">
                      <div className="flex items-center gap-3">
                        <span className={`material-symbols-outlined text-sm ${container.status === 'running' ? 'text-lf-accent' : 'text-lf-muted'}`}>deployed_code</span>
                        <div>
                          <span className="font-mono text-sm text-lf-ink block">{container.name}</span>
                          <span className="text-[10px] font-mono text-lf-muted">{container.id}</span>
                        </div>
                      </div>
                      <span className={`text-[10px] font-mono ${container.status === 'running' ? 'text-lf-accent' : 'text-lf-muted'}`}>{container.status}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-3">
                  <button onClick={() => setStackFile(stack.source_file || stack.name)} className="lf-btn">
                    <span className="material-symbols-outlined text-sm">description</span>Use Definition
                  </button>
                  <button onClick={() => handleStop(stack.name)} className="lf-btn">
                    <span className="material-symbols-outlined text-sm">stop_circle</span>Stop
                  </button>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {deployOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/45" onClick={() => setDeployOpen(false)} />
          <div className="relative w-full max-w-2xl bg-lf-paper rounded max-h-full overflow-y-auto border border-lf-rule">
            <div className="p-6 border-b border-lf-rule flex justify-between items-center">
              <div>
                <h2 className="font-['Space_Grotesk'] text-2xl font-bold text-lf-ink">Deploy New Stack</h2>
                <p className="text-xs text-lf-muted font-mono">Point this to a JSON stack file such as `stacks/test.json`.</p>
              </div>
              <button onClick={() => setDeployOpen(false)} aria-label="Close dialog" className="lf-tool"><span className="material-symbols-outlined">close</span></button>
            </div>
            <div className="p-6 space-y-5">
              <div>
                <label htmlFor="stackFile" className="block text-sm font-semibold mb-2">Stack File Path</label>
                <input id="stackFile" value={stackFile} onChange={(e) => setStackFile(e.target.value)} className="lf-field" />
              </div>
              <div className="bg-lf-paper rounded border border-lf-rule p-4 h-48 overflow-auto font-mono text-sm text-lf-accent whitespace-pre-wrap">{`{\n  "name": "test-stack",\n  "containers": [\n    { "name": "web", "image": "alpine:3.18" },\n    { "name": "db", "image": "alpine:3.18" }\n  ],\n  "network": { "connect_all": true }\n}`}</div>
              <div className="flex items-center gap-4">
                <button onClick={handleDeploy} disabled={deploying} className="lf-btn lf-primary flex-1">
                  {deploying ? 'Deploying...' : 'Initialize Deployment'}
                </button>
                <button onClick={() => setStackFile('stacks/test.json')} className="lf-btn">Use Example</button>
              </div>
            </div>
            <div className="bg-lf-soft px-6 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-sm text-lf-accent">verified</span>
                <span className="text-[10px] text-lf-muted font-mono">BACKEND ROUTE: /api/stacks/up</span>
              </div>
              <span className="text-[10px] text-lf-muted font-mono">TARGET: local simulator engine</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import { useState, useEffect, useRef } from 'react';
import { Button } from '@ui-sdk/react/button';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import ContainerFilters from '@/components/ContainerFilters';
import RollingCount from '@/components/RollingCount';
import Link from 'next/link';
import HealthBadge from '@/components/HealthBadge';
import RunContainer, { RestartPolicy } from '@/components/RunContainer';
import ContainerTerminal from '@/components/ContainerTerminal';
import RepositoryDialog from '@/components/RepositoryDialog';
import { containersApi, registryApi } from '@/lib/api';
import useEngineQuery from '@/lib/useEngineQuery';
import './inventory.css';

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
  return Number.isNaN(time.getTime()) ? value : time.toLocaleString().replace(/\s+(?=[ap]m\b)/i, '\u00a0');
}

function Action({ icon, children, danger, onClick }) {
  return (
    <Button onClick={onClick} className="lf-action" data-danger={danger || undefined}
      data-agent-confirm={danger ? `${children} this container` : undefined}>
      <span aria-hidden="true" className="material-symbols-outlined">{icon}</span>{children}
    </Button>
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
  const [expanded, setExpanded] = useState();
  const [status, setStatus] = useState('all');
  const [query, setQuery] = useState('');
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
    setQuery('');
    setStatus(docker && !isRunning(result) ? 'stopped' : 'running');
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
        if (status !== 'all') setStatus(active ? 'running' : 'stopped');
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
  const problem = error || partial;
  const all = [...running, ...stopped];
  const lists = { all, running, stopped };
  const term = query.trim().toLowerCase();
  const visible = lists[status].filter(c => !term ||
    [c.id, c.name, c.image, c.ip, c.runtime].some(value => value?.toLowerCase().includes(term)));
  const counts = inventory.loading || inventory.error ? null :
    { all: all.length, running: running.length, stopped: stopped.length };
  const images = runtime.loading || registry.loading || runtime.error || registry.error || runtime.data?.available === false
    ? null : (runtime.data?.images?.length || 0) + (registry.data?.length || 0);
  const healthy = counts && running.filter(c => c.health_status === 'healthy').length;
  const openId = expanded === undefined && visible.length === 1 ? visible[0].id : expanded;

  function refresh() {
    inventory.refresh();
    registry.refresh();
    runtime.refresh();
  }

  function emptyState() {
    if (inventory.error) return (
      <>
        <h3>{practice ? 'Practice data unavailable' : 'Engine unavailable'}</h3>
        <p>{practice ? 'Check that this browser allows local storage.' :
          'Check that the LinuxForge backend is running on port 3001 and your container runtime is available.'}</p>
        <Button className="lf-btn" onClick={refresh} disabled={inventory.refreshing}>
          <span aria-hidden="true" className="material-symbols-outlined">refresh</span>
          {inventory.refreshing ? 'Checking…' : 'Retry connection'}
        </Button>
      </>
    );
    if (term || status !== 'all') return (
      <>
        <h3>{term ? 'No matching containers' :
          status === 'running' ? 'No running containers' :
          otherStates ? 'No inactive containers' : 'No stopped containers'}</h3>
        <p>{term ? 'Search by name, image, ID, runtime or IP address.' : 'Choose All to see your full inventory.'}</p>
        <Button className="lf-btn" onClick={() => { setQuery(''); setStatus('all'); }}>Clear filters</Button>
      </>
    );
    return (
      <>
        <h3>No containers yet</h3>
        <p>{practice
          ? 'Run your first simulated container using an image name like alpine:latest.'
          : 'Run a container from an image or deploy a repository to get started.'}</p>
        <Button onClick={openRun} className="lf-btn">
          <span aria-hidden="true" className="material-symbols-outlined">deployed_code</span>
          Launch first container
        </Button>
      </>
    );
  }

  return (
    <main className="lf-dashboard">
      <header className="lf-dash-heading">
        <div>
          <h1>Containers</h1>
          <div className="lf-dash-actions">
            <Button onClick={openRun} className="lf-btn lf-primary">
              <span aria-hidden="true" className="material-symbols-outlined">add</span>Run container
            </Button>
            {!practice && <Button onClick={() => setRepositoryDialog({})} className="lf-btn">
              <span aria-hidden="true" className="material-symbols-outlined">account_tree</span>Deploy repository
            </Button>}
          </div>
        </div>
      </header>

      {(problem || notice) && (
        <div role={problem ? 'alert' : 'status'} className="lf-message">{problem || notice}</div>
      )}

      <section className="lf-inventory">
        <ContainerFilters status={status} setStatus={setStatus} query={query} setQuery={setQuery}
          counts={counts} inactive={otherStates} refresh={refresh} refreshing={inventory.refreshing} />
        {!inventory.loading && !visible.length ? <div className="lf-empty" role="status">{emptyState()}</div> : (
          <table className="lf-table" aria-label="Container inventory">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Status</th>
                <th scope="col">Image</th>
                <th scope="col">Ports</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            {inventory.loading && (
              <tbody>
                <tr>
                  <td colSpan={5}>
                    <div className="lf-checking" role="status">
                      <span className="sr-only">Checking containers…</span>
                      <i /><i /><i /><i /><i />
                    </div>
                  </td>
                </tr>
              </tbody>
            )}
            {visible.map(c => {
              const open = openId === c.id;
              const name = c.name || c.id;
              return (
                <Collapsible key={c.id} render={<tbody />} open={open}
                  onOpenChange={next => setExpanded(next ? c.id : null)}>
                  <tr className="lf-entry">
                    <th scope="row">
                      <CollapsibleTrigger className="lf-disclose">
                        <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
                        {name}
                      </CollapsibleTrigger>
                    </th>
                    <td className="lf-status">
                      <span data-running={isRunning(c)}>{c.status}</span>
                    </td>
                    <td className="lf-data" data-label="Image">{c.image || 'rootfs'}</td>
                    <td className="lf-data" data-label="Ports">
                      {c.ports?.length ? c.ports.map(({ host, container, protocol }) => (
                        <div key={host + protocol}>
                          {c.runtime_live && protocol === 'tcp' ?
                            <a target="_blank" rel="noopener noreferrer"
                              href={`http://127.0.0.1:${host}`}>127.0.0.1:{host}</a> : `127.0.0.1:${host}`}
                          {' → '}{container}/{protocol}
                        </div>
                      )) : '—'}
                    </td>
                    <td>
                      <fieldset disabled={!!busy} aria-label={`Manage ${name}`} className="lf-controls">
                        {busy === c.id && <span role="status" className="text-xs">Updating…</span>}
                        {canControl(c) && (isRunning(c) ? (
                          <>
                            <Action icon="terminal" onClick={() => setTerminal(c)}>Terminal</Action>
                            <Action icon="restart_alt" onClick={() => control(c, 'restart')}>Restart</Action>
                            <Action icon="stop" danger onClick={() => control(c, 'stop')}>Stop</Action>
                          </>
                        ) : ['created', 'exited', 'stopped'].includes(c.status) ? (
                          <Action icon="play_arrow" onClick={() => control(c, 'start')}>Start</Action>
                        ) : c.status === 'restarting' && (
                          <Action icon="stop" danger onClick={() => control(c, 'stop')}>Stop</Action>
                        ))}
                        {(!canControl(c) || stoppedStates.includes(c.status)) && (
                          <Action icon="delete" danger onClick={() => {
                            setSelected(c);
                            setDeleteError('');
                            deleteDialog.current.showModal();
                          }}>Delete</Action>
                        )}
                      </fieldset>
                    </td>
                  </tr>
                  <tr className="lf-inspector" inert={!open}>
                    <td colSpan={5}>
                      <CollapsiblePanel>
                        <div className="lf-inspector-body">
                          <dl>
                            <div><dt>Container ID</dt><dd>{c.id}</dd></div>
                            <div><dt>Runtime</dt><dd>{c.runtime === 'docker' ? 'Docker' : c.runtime_mode || 'LinuxForge'}</dd></div>
                            {c.created_at && <div><dt>Created</dt><dd>{createdOn(c.created_at)}</dd></div>}
                            {c.status === 'exited' && c.exit_code != null && <div><dt>Exit code</dt><dd>{c.exit_code}</dd></div>}
                            {c.ip && <div><dt>IP address</dt><dd>{c.ip}</dd></div>}
                            {c.restart_count > 0 && <div><dt>Restarts</dt><dd><RollingCount value={c.restart_count} /></dd></div>}
                            {c.health_status && !['unknown', 'unconfigured'].includes(c.health_status) &&
                              <div><dt>Health</dt><dd><HealthBadge status={c.health_status} /></dd></div>}
                            {c.volumes?.map(({ name, target, readOnly }) => (
                              <div key={target} className="lf-volume">
                                <dt>Volume mount</dt><dd>{name} → {target} ({readOnly ? 'read-only' : 'read/write'})</dd>
                              </div>
                            ))}
                            {!practice && c.publicUrl && (
                              <div className="lf-volume"><dt>Public link</dt>
                                <dd><a target="_blank" rel="noopener noreferrer" href={c.publicUrl}>{c.publicUrl}</a></dd>
                              </div>
                            )}
                          </dl>
                          {canControl(c) && (
                            <fieldset className="lf-policy" aria-label={`Settings for ${name}`} disabled={!!busy}>
                              <RestartPolicy compact value={c.restart} onChange={(value) => control(c, 'policy', value)} />
                              {!practice && isRunning(c) && c.repository && (c.publicUrl
                                ? <Action icon="link_off" onClick={() => control(c, 'unshare')}>Stop sharing</Action>
                                : <Action icon="share" onClick={() => setRepositoryDialog({ app: c })}>Share publicly</Action>)}
                            </fieldset>
                          )}
                        </div>
                      </CollapsiblePanel>
                    </td>
                  </tr>
                </Collapsible>
              );
            })}
          </table>
        )}
        {!inventory.loading && (counts || images !== null) && (
          <footer className="lf-totals">
            {counts && (
              <span aria-live="polite" aria-atomic="true">
                Showing <RollingCount value={visible.length} /> of <RollingCount value={all.length} /> {all.length === 1 ? 'container' : 'containers'}
              </span>
            )}
            {healthy !== null && <Link href="/health"><RollingCount value={healthy} /> healthy</Link>}
            {images !== null && <Link href="/registry"><RollingCount value={images} /> {images === 1 ? 'image' : 'images'}</Link>}
          </footer>
        )}
      </section>

      <dialog
        ref={deleteDialog}
        aria-labelledby="delete-title"
        aria-describedby="delete-description"
        onCancel={(event) => { if (deleting) event.preventDefault(); }}
        onClose={() => setSelected(null)}
        className="lf-delete"
      >
        <h2 id="delete-title" className="text-xl font-bold">Delete container?</h2>
        <p id="delete-description" className="mt-3 text-sm leading-6">
          This permanently deletes <strong className="break-all">{selected?.name || selected?.id}</strong>
          {selected?.name && ` (${selected.id})`}, its files, logs and statistics. Images and host volumes are kept.
        </p>
        {deleteError && <p role="alert" className="mt-3 text-sm font-semibold">{deleteError}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <Button disabled={deleting} onClick={() => deleteDialog.current.close()} className="lf-btn">Cancel</Button>
          <Button data-agent-confirm="Deletes the selected container and all its files" disabled={deleting} onClick={handleDelete} className="lf-btn lf-primary">
            {deleting ? 'Deleting…' : 'Delete container'}
          </Button>
        </div>
      </dialog>

      {runOpen && <RunContainer runtime={runtime} registry={registry} onLaunch={launched} onClose={() => setRunOpen(false)} />}
      {repositoryDialog && <RepositoryDialog app={repositoryDialog.app} onClose={() => setRepositoryDialog(null)}
        onComplete={result => {
          if (result) {
            setRepositoryDialog(null);
            return launched(result, result.image, true);
          }
          setError('');
          setNotice('');
          inventory.refresh();
          runtime.refresh();
        }} />}
      {terminal && <ContainerTerminal container={terminal} onClose={() => setTerminal(null)} />}
    </main>
  );
}

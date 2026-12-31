import { terminal } from './practiceTerminal.mjs';

const storageKey = 'linuxforge.practice.v1';
const now = () => new Date().toISOString();
const profiles = [
  { name: 'default', blocked_syscalls: ['mount', 'reboot', 'ptrace'] },
  { name: 'strict', blocked_syscalls: ['mount', 'reboot', 'ptrace', 'unshare', 'setns'] },
];

function log(c, message) {
  c.lines.push({ timestamp: now(), message });
  if (c.lines.length > 100) c.lines.shift();
}

function setRunning(c, running) {
  c.runtime_live = false;
  c.status = running ? 'running' : 'exited';
  c.health_status = running ? 'healthy' : 'unknown';
  c.last_check = now();
  log(c, running ? 'Started ' + c.name + ' from ' + c.image : 'Stopped ' + c.name);
  return c;
}

function launch(state, options, running = true) {
  const id = crypto.randomUUID().slice(0, 8);
  const name = options.name || 'practice-' + id;
  if (state.containers.some(c => c.name === name)) throw new Error('Container name already in use.');
  const used = new Set(state.containers.map(c => c.ip));
  let host = 2;
  while (used.has('10.42.0.' + host)) host++;
  if (host > 254) throw new Error('Practice network is full.');
  const container = {
    id, name, image: options.image, runtime: options.runtime || 'native',
    created_at: now(), ip: '10.42.0.' + host, ipv6: 'fd42::' + host.toString(16),
    restart: options.restart || 'no', restart_count: 0, exit_code: 0, lines: [],
  };
  state.containers.push(container);
  return setRunning(container, running);
}

function addImage(state, name, tag = 'latest', metadata = {}) {
  if (state.images.some(i => i.name === name && i.tag === tag)) throw new Error('Image tag already exists.');
  const image = { name, tag, size: '8 MB', layers: 1, created_at: now(), ...metadata };
  state.images.push(image);
  return image;
}

function loadState(storage) {
  const saved = storage.getItem(storageKey);
  const state = saved ? JSON.parse(saved) : { containers: [], images: [], stacks: [], checkpoints: [] };
  if (state.version >= 3) return state;
  const first = state.images[0];
  const seeded = first?.name === 'alpine' && first.tag === '3.18';
  if (saved && (state.version ?? 1) === 1) {
    // The old examples were created synchronously with the initial Alpine image.
    // Names alone would also match containers launched later by the user.
    const created = seeded ? Date.parse(first.created_at) : NaN;
    const examples = [
      ['web-demo', 'nginx:alpine', 'docker', '10.42.0.2'],
      ['worker', 'alpine:3.18', 'native', '10.42.0.3'],
      ['sandbox', 'alpine:3.22', 'docker', '10.42.0.4'],
    ];
    state.containers = state.containers.filter(c => {
      const age = Date.parse(c.created_at) - created;
      return !(age >= 0 && age < 1000 && examples.some(([name, image, runtime, ip]) =>
        c.name === name && c.image === image && c.runtime === runtime && c.ip === ip));
    });
    for (const c of state.containers) c.runtime_live = false;
  }
  // Both older versions installed Alpine first, before any user builds.
  if (seeded) state.images.shift();
  state.version = 3;
  storage.setItem(storageKey, JSON.stringify(state));
  return state;
}

function sample(c, timestamp = Math.floor(Date.now() / 1000)) {
  const phase = timestamp / 12 + parseInt(c.id.slice(0, 2), 16);
  const cpu = Math.round(12 + 8 * Math.sin(phase));
  const rx = (50 + cpu) * 1024;
  const tx = (20 + cpu) * 1024;
  return {
    container_id: c.id, timestamp, cpu_percent: cpu,
    memory_usage: Math.round(40 + 6 * Math.cos(phase)) * 1048576,
    net_rx: rx, net_tx: tx, net_rx_bytes: rx, net_tx_bytes: tx,
  };
}

function health(c) {
  return { container_id: c.id, status: c.health_status, command: 'echo ok',
    last_check: c.last_check, consecutive_failures: 0 };
}

function read(state, resource, id, params) {
  const live = state.containers.filter(c => c.status === 'running');
  const c = state.containers.find(row => row.id === id);
  switch (resource) {
    case 'containers':
      if (id === 'runtime') return { available: true, images: [] };
      return params.has('all') ? state.containers : live;
    case 'logs':
      return { lines: c.lines.slice(-Number(params.get('tail') || 100)), total_lines: c.lines.length };
    case 'stats': {
      if (!id) return live.map(row => sample(row));
      if (!params.has('history')) return sample(c);
      const end = Math.floor(Date.now() / 1000);
      const step = Number(params.get('history'));
      return { datapoints: Array.from({ length: 61 }, (_, i) => sample(c, end - (60 - i) * step)) };
    }
    case 'health': return id ? health(c) : live.map(health);
    case 'network':
      return {
        bridge: { name: 'forge0', ip: '10.42.0.1', subnet: '10.42.0.0/24', ipv6: 'fd42::1', ipv6_subnet: 'fd42::/64' },
        containers: live.map(row => ({
          ...row, veth: 'veth' + row.id,
          connected_to: live.filter(peer => peer !== row).map(peer => peer.name),
        })),
      };
    case 'dns': return { entries: live.map(row => ({ name: row.name, ip: row.ip, container_id: row.id })) };
    case 'volumes':
      return id ? { volumes: [{ host_path: '/practice/' + c.name, container_path: '/data', mode: 'rw' }] } : live;
    case 'security':
      return id ? profiles.find(p => p.name === id)
        : profiles.map(p => ({ name: p.name, blocked_syscalls: p.blocked_syscalls.length }));
    case 'registry': return state.images;
    case 'commit': return state.images.filter(i => i.committed_from);
    case 'checkpoints': return state.checkpoints;
    case 'stacks': {
      if (!id) return state.stacks;
      const stack = state.stacks.find(s => s.name === id);
      return { ...stack, containers: state.containers.filter(row => stack.ids.includes(row.id)) };
    }
    default: throw new Error('This view is unavailable in practice mode.');
  }
}

function change(state, resource, id, action, method, body) {
  const c = state.containers.find(row => row.id === id);
  switch (resource) {
    case 'containers':
      if (id === 'run') return launch(state, body);
      if (!c) throw new Error('Container no longer exists.');
      if (method === 'DELETE') {
        if (c.status === 'running') throw new Error('Stop the container first.');
        if (state.stacks.some(s => s.ids.includes(id))) throw new Error('Bring the stack down first.');
        state.containers = state.containers.filter(row => row !== c);
        return { ok: true };
      }
      if (action === 'policy') {
        c.restart = body.restart;
        return c;
      }
      if (action === 'restart') c.restart_count++;
      if (['start', 'restart', 'stop'].includes(action)) return setRunning(c, action !== 'stop');
      break;
    case 'logs':
      c.lines = [];
      return { ok: true };
    case 'health':
      c.last_check = now();
      log(c, 'Health check passed');
      return health(c);
    case 'dns': return { ok: true };
    case 'registry': {
      // Record only the tag. Never read an archive or access a build directory.
      const image = id === 'import-upload' ? body.get('image') : body.image;
      const [name, tag] = image.split(':');
      return addImage(state, name, tag, { cmd: body.cmd });
    }
    case 'commit': {
      const source = state.containers.find(row => row.id === body.id);
      return addImage(state, body.name, body.tag, { committed_from: source.id, base_image: source.image });
    }
    case 'checkpoints': {
      const checkpoint = body.checkpointDir.split('/').pop();
      const existing = state.checkpoints.find(item => item.checkpoint === checkpoint);
      if (id === 'restore') {
        if (!existing) throw new Error('Checkpoint no longer exists.');
        return launch(state, { image: existing.image, name: body.name }, false);
      }
      if (existing) throw new Error('Checkpoint already exists.');
      const saved = { checkpoint, name: c.name, container_id: id, image: c.image, created_at: now(), criu_dumped: false };
      state.checkpoints.push(saved);
      return saved;
    }
    case 'stacks': {
      if (id === 'up') {
        if (body.file !== 'stacks/test.json') throw new Error('Choose Use Example to deploy the practice stack.');
        if (state.stacks.length) throw new Error('The example stack is already running.');
        const ids = ['web', 'db'].map(name => launch(state, { name, image: 'alpine:3.18' }).id);
        const stack = { name: 'test-stack', status: 'running', source_file: body.file, created_at: now(), ids };
        state.stacks.push(stack);
        return stack;
      }
      const stack = state.stacks.find(s => s.name === body.name);
      if (!stack) throw new Error('Stack no longer exists.');
      state.containers = state.containers.filter(row => !stack.ids.includes(row.id));
      state.stacks = state.stacks.filter(s => s !== stack);
      return { ok: true };
    }
  }
  throw new Error('This action is unavailable in practice mode.');
}

export function practiceRequest(url, options = {}, storage = window.localStorage) {
  const [path, query] = url.split('?');
  const [, resource, id, action, session] = path.split('/');
  const method = options.method || 'GET';
  const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body || {};
  const state = loadState(storage);
  if (resource === 'containers' && action === 'terminal') {
    const container = state.containers.find(c => c.id === id);
    return terminal(container, session, method, body.input);
  }
  if (method === 'GET') return read(state, resource, id, new URLSearchParams(query));
  const result = change(state, resource, id, action, method, body);
  storage.setItem(storageKey, JSON.stringify(state));
  return result;
}

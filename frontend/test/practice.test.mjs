import assert from 'node:assert/strict';
import test from 'node:test';
import { practiceRequest } from '../lib/practice.mjs';

function browser(store = new Map()) {
  const storage = { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) };
  return {
    get: path => practiceRequest(path, {}, storage),
    post: (path, body = {}) => practiceRequest(path, { method: 'POST', body: JSON.stringify(body) }, storage),
    remove: path => practiceRequest(path, { method: 'DELETE' }, storage),
  };
}

test('Vercel ignores old remote settings and never forwards API or export requests', async () => {
  const env = { ...process.env };
  try {
    process.env.VERCEL = '1';
    process.env.API_BASE_URL = 'https://example.invalid';
    process.env.NEXT_PUBLIC_API_BASE_URL = 'https://example.invalid/api';
    const { default: hosted } = await import('../next.config.mjs?hosted');
    assert.equal(hosted.env.NEXT_PUBLIC_PRACTICE, 'true');
    assert.deepEqual(await hosted.rewrites(), []);
    delete process.env.VERCEL;
    delete process.env.LINUXFORGE_PRACTICE;
    const { default: local } = await import('../next.config.mjs?local');
    assert.equal(local.env.NEXT_PUBLIC_PRACTICE, 'false');
    for (const rule of await local.rewrites()) assert.equal(new URL(rule.destination).origin, 'http://127.0.0.1:3001');
  } finally {
    process.env = env;
  }
});

test('fresh practice inventories have no running or stopped examples', () => {
  const { get } = browser();
  for (const path of ['/containers', '/containers?all=1', '/health', '/stats', '/volumes', '/registry']) {
    assert.deepEqual(get(path), []);
  }
  assert.deepEqual(get('/containers/runtime').images, []);
  assert.deepEqual(get('/network').containers, []);
  assert.deepEqual(get('/dns').entries, []);
});

test('existing browsers drop old examples once and preserve later user launches', () => {
  const created_at = '2026-10-01T12:00:00.000Z';
  const containers = [
    { name: 'web-demo', image: 'nginx:alpine', runtime: 'docker', ip: '10.42.0.2', runtime_live: true },
    { name: 'worker', image: 'alpine:3.18', runtime: 'native', ip: '10.42.0.3', runtime_live: true },
    { name: 'sandbox', image: 'alpine:3.22', runtime: 'docker', ip: '10.42.0.4', runtime_live: false },
    { name: 'mine', image: 'alpine:3.18', runtime: 'native', ip: '10.42.0.5', runtime_live: true },
  ].map((row, i) => ({ ...row, id: String(i), status: row.runtime_live ? 'running' : 'exited', created_at }));
  const legacy = { containers, images: [{ name: 'alpine', tag: '3.18', created_at }], stacks: [], checkpoints: [] };
  const key = 'linuxforge.practice.v1';
  const store = new Map([[key, JSON.stringify(legacy)]]);
  const { get, post } = browser(store);
  const mine = { ...containers[3], runtime_live: false };
  assert.deepEqual(get('/containers?all=1'), [mine]);
  assert.deepEqual(get('/registry'), []);
  assert.deepEqual(JSON.parse(store.get(key)).containers, [mine]);
  const own = post('/containers/run', containers[0]);
  assert.deepEqual(browser(store).get('/containers'), [mine, own]);

  containers[1].created_at = '2026-10-02T12:00:00.000Z';
  store.set(key, JSON.stringify(legacy));
  assert.deepEqual(get('/containers'), [{ ...containers[1], runtime_live: false }, mine]);
});

test('v2 drops only the preloaded image and keeps later builds of the same tag', () => {
  const mine = { name: 'app', tag: 'v1' };
  const images = [{ name: 'alpine', tag: '3.18' }, mine];
  const legacy = { version: 2, containers: [], images, stacks: [], checkpoints: [] };
  const store = new Map([['linuxforge.practice.v1', JSON.stringify(legacy)]]);
  assert.deepEqual(browser(store).get('/registry'), [mine]);
  const fresh = new Map();
  const built = browser(fresh).post('/registry/build', { image: 'alpine:3.18', cmd: 'sh' });
  assert.deepEqual(browser(fresh).get('/registry'), [built]);
});

test('practice containers persist independently in each browser', () => {
  const { get, post, remove } = browser();
  const options = { name: 'alpha', runtime: 'docker', image: 'alpine:3.22' };
  const c = post('/containers/run', options);
  assert.equal(c.runtime_live, false);
  assert.equal(c.status, 'running');
  const path = '/containers/' + c.id;
  assert.throws(() => post('/containers/run', options), /already in use/);
  assert.ok(get('/containers').some(row => row.id === c.id));
  assert.ok(!browser().get('/containers').some(row => row.id === c.id));
  assert.throws(() => remove(path), /Stop/);
  post(path + '/policy', { restart: 'always' });
  assert.equal(post(path + '/restart').restart_count, 1);
  assert.equal(post(path + '/stop').runtime_live, false);
  assert.ok(!get('/containers').some(row => row.id === c.id));
  assert.equal(get('/containers?all=1').find(row => row.id === c.id).restart, 'always');
  assert.equal(post(path + '/start').status, 'running');
  assert.ok(get('/logs/' + c.id).total_lines >= 4);
  assert.ok(get('/stats/' + c.id + '?history=15').datapoints.length);
  assert.ok(get('/dns').entries.some(entry => entry.container_id === c.id));
  post(path + '/stop');
  remove(path);
  assert.ok(!get('/containers?all=1').some(row => row.id === c.id));
});

test('the practice terminal buffers keystrokes, treats shell syntax as text and closes', () => {
  const { post } = browser();
  const c = post('/containers/run', { image: 'alpine:3.22', runtime: 'docker' });
  const path = '/containers/' + c.id + '/terminal';
  const session = path + '/' + post(path).session;
  assert.match(post(session, { input: 'pw' }).output, /Practice terminal/);
  assert.match(post(session, { input: 'd\r' }).output, /\r\n\/\r\n/);
  assert.match(post(session, { input: 'echo $(whoami)\r' }).output, /\r\n\$\(whoami\)\r\n/);
  assert.match(post(session, { input: 'sh\r' }).output, /unavailable/);
  assert.equal(post(session, { input: 'exit\r' }).closed, true);
  assert.equal(post(session).closed, true);
});

test('practice stacks, commits and checkpoints use only simulated data', () => {
  const { get, post } = browser();
  const stack = post('/stacks/up', { file: 'stacks/test.json' });
  const [c] = get('/stacks/' + stack.name).containers;
  const checkpointDir = 'checkpoints/example';
  post('/checkpoints/' + c.id, { checkpointDir });
  post('/commit', { id: c.id, name: 'sample', tag: 'v1' });
  assert.ok(get('/registry').some(image => image.name === 'sample'));
  post('/stacks/down', { name: stack.name });
  assert.equal(get('/stacks').length, 0);
  const restored = post('/checkpoints/restore', { checkpointDir, name: 'copy' });
  assert.equal(restored.runtime_live, false);
  assert.equal(restored.image, c.image);
});

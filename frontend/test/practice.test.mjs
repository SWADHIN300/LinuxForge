import assert from 'node:assert/strict';
import test from 'node:test';
import { practiceRequest } from '../lib/practice.mjs';

function browser() {
  const store = new Map();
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

test('practice containers persist independently in each browser', () => {
  const { get, post, remove } = browser();
  const options = { name: 'alpha', runtime: 'docker', image: 'alpine:3.22' };
  const c = post('/containers/run', options);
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
  const { get, post } = browser();
  const path = '/containers/' + get('/containers')[0].id + '/terminal';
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

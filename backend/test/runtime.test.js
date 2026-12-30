const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const app = require('../src/app');
const docker = require('../src/lib/docker');

const key = randomBytes(32).toString('hex');
let server, origin;

before(async () => {
    process.env.LINUXFORGE_API_KEY = key;
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

async function api(path, body, status = 200) {
    const method = body === null ? 'DELETE' : body === undefined ? 'GET' : 'POST';
    const response = await fetch(origin + '/api/' + path, {
        method, headers: { 'content-type': 'application/json', 'x-linuxforge-key': key },
        body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    assert.equal(response.status, status, path + ' ' + JSON.stringify(data));
    return data;
}

test('only liveness is public, including when no key is configured', async () => {
    for (const route of ['/api/containers', '/api/registry', '/exports/file']) {
        assert.equal((await fetch(origin + route)).status, 401);
    }
    assert.equal((await fetch(origin + '/api/healthz')).status, 200);
    delete process.env.LINUXFORGE_API_KEY;
    try {
        await api('containers', undefined, 503);
    } finally {
        process.env.LINUXFORGE_API_KEY = key;
    }
});

test('validate IDs, policies and launch options before contacting the daemon', async () => {
    await api('containers/main/start', {}, 400);
    await api('containers/abcd1234/terminal', {}, 400);
    await api('containers/run', { runtime: 'docker', image: 'test', restart: 'invalid' }, 400);
    assert.equal(docker.policy('on-failure').MaximumRetryCount, 5);
});

test('multibyte log frames and CPU deltas', () => {
    const frame = Buffer.from('2026-12-30T00:00:00Z test ✓\n');
    const header = Buffer.alloc(8);
    header.writeUInt32BE(frame.length, 4);
    assert.equal(docker.parseLogs(Buffer.concat([header, frame])).lines[0].message, 'test ✓');
    const cpu = n => ({ cpu_usage: { total_usage: n }, system_cpu_usage: n * 10, online_cpus: 2 });
    assert.equal(docker.metrics({ cpu_stats: cpu(20), precpu_stats: cpu(10), memory_stats: {} }).cpu_percent, 20);
});

test('real Docker lifecycle, live monitoring, policy and PTY', {
    skip: process.env.TEST_DOCKER !== '1', timeout: 60000,
}, async t => {
    const image = 'alpine:3.22';
    assert.ok((await api('containers/runtime')).images.includes(image));
    const row = await api('containers/run', {
        runtime: 'docker', image, command: 'echo online; exec sleep 180',
    }, 201);
    const id = row.id;
    const path = 'containers/' + id;
    let removed = false;
    t.after(async () => {
        if (!removed) {
            const { container } = await docker.owned(id);
            await container.remove({ force: true, v: true });
        }
    });
    assert.ok(row.runtime_live);
    assert.ok((await api('containers')).some(c => c.id === id));
    assert.equal((await api('logs/' + id)).lines[0].message, 'online');
    assert.ok((await api('stats/' + id)).memory_usage > 0);
    assert.ok((await api('stats/' + id + '?history=60')).datapoints.length);
    await api(path, null, 409);
    const { session } = await api(path + '/terminal', { cols: 75, rows: 20 }, 201);
    const terminal = path + '/terminal/' + session;
    let output = '';
    for (let i = 0; i < 12 && !output.includes('65534'); i++) {
        output += (await api(terminal, i === 0 ? { input: 'id -u\r', cols: 90, rows: 30 } : {})).output;
    }
    assert.match(output, /65534/);
    await api(terminal, null);
    await api(terminal, {}, 404);
    await new Promise(resolve => setTimeout(resolve, 1200));
    const { container } = await docker.owned(id);
    assert.equal((await container.top()).Processes.length, 1, 'Shell should exit on disconnect');
    assert.equal((await api(path + '/policy', { restart: 'on-failure' })).restart, 'on-failure');
    assert.ok((await api(path + '/restart', {})).runtime_live);
    assert.equal((await api(path + '/stop', {})).runtime_live, false);
    assert.ok(!(await api('containers')).some(c => c.id === id));
    assert.ok((await api('containers?all=1')).some(c => c.id === id));
    assert.ok((await api(path + '/start', {})).runtime_live);
    await api(path + '/stop', {});
    await api(path, null);
    removed = true;
});

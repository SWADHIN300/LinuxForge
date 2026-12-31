const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const app = require('../src/app');
const docker = require('../src/lib/docker');
const { bridge } = require('../src/lib/simulator');
const { hubImage, bindings, mounts } = require('../src/lib/dockerOptions');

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

test('inventory distinguishes partial results from a WSL and Docker outage and recovers', async t => {
    const native = t.mock.method(bridge.commit, 'containers', async () => {
        throw Object.assign(new Error('WSL timeout'), { code: 'ETIMEDOUT' });
    });
    const dockerRows = [{ name: 'app', status: 'exited' }];
    const managed = t.mock.method(docker, 'list', async all => all ? dockerRows : []);
    const inventory = () => fetch(origin + '/api/containers?all=1', { headers: { 'x-linuxforge-key': key } });
    const partial = await inventory();
    assert.equal(partial.status, 200);
    assert.equal(partial.headers.get('x-linuxforge-unavailable'), 'native');
    assert.deepEqual(await partial.json(), dockerRows);
    managed.mock.mockImplementation(async () => { throw new Error('Docker offline'); });
    assert.match((await api('containers?all=1', undefined, 503)).error, /WSL timed out/);
    native.mock.mockImplementation(async () => []);
    const nativeOnly = await inventory();
    assert.equal(nativeOnly.headers.get('x-linuxforge-unavailable'), 'docker');
    assert.deepEqual(await nativeOnly.json(), []);
    managed.mock.mockImplementation(async () => dockerRows);
    const recovered = await inventory();
    assert.equal(recovered.headers.get('x-linuxforge-unavailable'), null);
    assert.deepEqual(await recovered.json(), dockerRows);
});

test('validate IDs, policies and launch options before contacting the daemon', async () => {
    await api('containers/main/start', {}, 400);
    await api('containers/deploy', { source: 'https://example.com/project' }, 400);
    await api('containers/abcd1234abcd/share', {}, 400);
    await api('containers/main/unshare', {}, 400);
    await api('containers/abcd1234/terminal', {}, 400);
    await api('containers/run', { runtime: 'docker', image: 'test', restart: 'invalid' }, 400);
    assert.equal(docker.policy('on-failure').MaximumRetryCount, 5);
});

test('native simulation is not a successful launch, but short-lived commands are', async t => {
    const run = t.mock.method(bridge.containers, 'run', async () => ({
        status: 'simulated', runtime_live: false,
    }));
    const body = { image: 'alpine:3.18' };
    assert.match((await api('containers/run', body, 503)).error, /No native process/);
    run.mock.mockImplementation(async () => ({ status: 'exited', runtime_live: false }));
    assert.equal((await api('containers/run', body, 201)).status, 'exited');
});

test('Docker Hub references, optional restrictions and invalid launch settings', async () => {
    const previous = process.env.LINUXFORGE_IMAGES;
    try {
        delete process.env.LINUXFORGE_IMAGES;
        assert.equal(hubImage('docker.io/library/redis'), 'redis:latest');
        assert.equal(hubImage('owner/my-app:v1'), 'owner/my-app:v1');
        for (const image of ['example.com/app', 'localhost/image', 'bad:1:2', '/etc/passwd', '--opt', 'a/b/c']) {
            await api('containers/pull', { image }, 400);
        }
        process.env.LINUXFORGE_IMAGES = 'alpine:3.22, redis:latest';
        await api('containers/pull', { image: 'owner/my-app:v2' }, 403);
        assert.equal(hubImage('redis'), 'redis:latest');
    } finally {
        if (previous === undefined) delete process.env.LINUXFORGE_IMAGES;
        else process.env.LINUXFORGE_IMAGES = previous;
    }
    const port = { host: 8080, container: 80 };
    const volume = { name: 'site', target: '/data' };
    assert.deepEqual(bindings([port, { ...port, protocol: 'udp' }])['80/udp'],
        [{ HostIp: '127.0.0.1', HostPort: '8080' }]);
    assert.equal(mounts([volume])[0].Source, 'linuxforge-site');
    for (const extra of [
        { ports: [port, port] }, { ports: [{ ...port, host: 0 }] }, { ports: [{ ...port, container: 65536 }] },
        { ports: [{ ...port, protocol: 'sctp' }] }, { volumes: [volume, volume] },
        { volumes: [{ ...volume, name: '/home' }] }, { volumes: [{ ...volume, readOnly: 'no' }] },
        ...['/', '/proc/1', '/a/../data', 'data', '/dev'].map(target => ({ volumes: [{ ...volume, target }] })),
    ]) await api('containers/run', { runtime: 'docker', image: 'test', ...extra }, 400);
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
    assert.equal((await api(path + '/stop', {})).status, 'exited');
    assert.ok(!(await api('containers')).some(c => c.id === id));
    assert.ok((await api('containers?all=1')).some(c => c.id === id));
    assert.ok((await api(path + '/start', {})).runtime_live);
    assert.equal((await api(path + '/start', {})).status, 'running');
    await api(path + '/stop', {});
    await api(path, null);
    removed = true;
});

test('published HTTP port and named volume survive container replacement', {
    skip: process.env.TEST_DOCKER !== '1', timeout: 60000,
}, async t => {
    const listener = require('node:net').createServer().listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const host = listener.address().port;
    listener.close();
    const name = 'test-' + randomBytes(8).toString('hex');
    const volume = new (require('dockerode'))().getVolume('linuxforge-' + name);
    const ports = [{ host, container: 8080, protocol: 'tcp' }];
    let current;
    t.after(async () => {
        if (current) {
            const { container } = await docker.owned(current.id);
            await container.remove({ force: true, v: true });
        }
        await volume.remove().catch(e => { if (e.statusCode !== 404) throw e; });
    });
    for (const readOnly of [false, true]) {
        const volumes = [{ name, target: '/data', readOnly }];
        const prepare = readOnly ? 'if touch /data/other; then exit 1; fi' : 'echo persisted > /data/index.html';
        current = await api('containers/run', {
            runtime: 'docker', image: 'alpine:3.22', ports, volumes,
            command: prepare + ' && { printf "HTTP/1.1 200 OK\\r\\nConnection: close\\r\\n\\r\\n"; cat /data/index.html; } | nc -l -p 8080 -w 1',
        }, 201);
        assert.deepEqual(current.ports, ports);
        assert.deepEqual(current.volumes, volumes);
        assert.ok((await api('containers/runtime')).volumes.includes(name));
        let html;
        for (let i = 0; i < 30 && !html; i++) {
            await new Promise(resolve => setTimeout(resolve, 150));
            html = await fetch('http://127.0.0.1:' + host, { signal: AbortSignal.timeout(1000) })
                .then(r => r.text()).catch(() => '');
        }
        assert.equal(html.trim(), 'persisted');
        await api('containers/' + current.id + '/stop', {});
        await api('containers/' + current.id, null);
        current = null;
    }
});

test('pull a public image through the authenticated streaming endpoint', {
    skip: process.env.TEST_PULL !== '1', timeout: 120000,
}, async () => {
    const image = 'busybox:1.37';
    const response = await fetch(origin + '/api/containers/pull', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-linuxforge-key': key },
        body: JSON.stringify({ image }),
    });
    const events = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(events.at(-1), { image });
    assert.ok((await api('containers/runtime')).images.includes(image));
});

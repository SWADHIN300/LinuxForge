const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { settings, deploy, recipe } = require('../src/lib/repository');
const { shareApp, stop, publicUrl, revokeOrphans } = require('../src/lib/sharing');
const docker = require('../src/lib/docker');

const input = { source: 'https://github.com/owner/demo.git', hostPort: 8080, appPort: 3000 };

test('only GitHub HTTPS or local checkouts, relative subdirectories and valid ports are accepted', () => {
    assert.ok(settings({ ...input, branch: 'feature/web', directory: 'apps/web' }).github);
    for (const source of ['file:///tmp', 'http://localhost/test', 'https://github.com@evil.test/a/b',
        'https://github.com/a/..', 'https://github.com/a/b?key=x', 'git@host:repo', '--upload-pack=bad', '//server/share']) {
        assert.throws(() => settings({ ...input, source }));
    }
    for (const extra of [{ directory: '../web' }, { directory: 'foo/.git' }, { branch: '--help' },
        { hostPort: 0 }, { appPort: 70000 }, { hostPort: '80' }, { name: '--invalid' }]) {
        assert.throws(() => settings({ ...input, ...extra }));
    }
    const previous = process.env.LINUXFORGE_IMAGES;
    try {
        process.env.LINUXFORGE_IMAGES = 'alpine:3.22';
        assert.throws(() => settings(input), /disabled/);
    } finally {
        if (previous === undefined) delete process.env.LINUXFORGE_IMAGES;
        else process.env.LINUXFORGE_IMAGES = previous;
    }
});

async function fixture(t) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lf-repo-'));
    t.after(() => fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }));
    return dir;
}

test('detects npm start, Vite and existing Dockerfile without running host scripts', async t => {
    const dir = await fixture(t);
    await assert.rejects(recipe(dir, 3000, await fixture(t)), /Dockerfile/);
    const generate = async pkg => {
        await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify(pkg));
        return fs.readFile(await recipe(dir, 3000, await fixture(t)), 'utf8');
    };
    assert.match(await generate({ scripts: { start: 'node app.js' } }), /PORT=3000/);
    assert.match(await generate({ scripts: { build: 'vite build' }, devDependencies: { vite: '6' } }), /\/app\/dist/);
    await fs.writeFile(path.join(dir, 'Dockerfile'), 'FROM scratch');
    assert.equal(await recipe(dir, 3000, await fixture(t)), path.join(dir, 'Dockerfile'));
});

test('sharing waits for DNS and a working HTTPS link and revokes it on stop', async t => {
    const id = 'a'.repeat(12);
    const calls = [];
    const responses = [
        Response.json({ Status: 3 }),
        Response.json({ Status: 0, Answer: [{ type: 1, data: '192.0.2.1' }] }),
        new Response(null, { status: 502 }),
        new Response('ready'),
    ];
    const probe = t.mock.method(globalThis, 'fetch', async (url, options) => {
        calls.push([url, options.redirect, publicUrl(id)]);
        return responses.shift();
    });
    let config, removed = false;
    const wait = () => new Promise(() => {});
    const helper = {
        start: async () => {}, wait, remove: async () => { removed = true; },
        logs: async () => Buffer.from('https://bad-link.trycloudflare.com.example.org\nhttps://example-test.trycloudflare.com'),
    };
    const client = { createContainer: async options => { config = options; return helper; } };
    const row = { repository: false, runtime_live: true, ports: [{ protocol: 'tcp', container: 3000, host: 8080 }] };
    const runtime = {
        images: async () => ['cloudflare/cloudflared:latest'],
        owned: async () => ({ container: { id: id.repeat(5), wait }, row }),
    };
    const share = (signal = AbortSignal.timeout(12000)) => shareApp(client, runtime, id, signal, () => {});
    await assert.rejects(share(), /running repository/);
    row.repository = true;
    const { url } = await share();
    assert.equal(url, 'https://example-test.trycloudflare.com');
    const dns = 'https://cloudflare-dns.com/dns-query?type=A&name=example-test.trycloudflare.com';
    assert.deepEqual(calls, [
        [dns, 'error', undefined], [dns, 'error', undefined],
        [url, 'manual', undefined], [url, 'manual', undefined],
    ]);
    assert.equal(publicUrl(id), url);
    assert.equal(config.HostConfig.NetworkMode, 'container:' + id.repeat(5));
    assert.equal(config.Cmd.at(-1), 'http://127.0.0.1:3000');
    assert.equal(config.HostConfig.AutoRemove, true);
    await assert.rejects(share(), /already/);
    await stop(id);
    assert.equal(publicUrl(id), undefined);
    assert.equal(removed, true);

    removed = false;
    const controller = new AbortController();
    probe.mock.mockImplementation(async () => {
        controller.abort();
        return Response.json({ Status: 3 });
    });
    await assert.rejects(share(controller.signal), { name: 'AbortError' });
    assert.equal(publicUrl(id), undefined);
    assert.equal(removed, true);
});

test('startup revokes only matching LinuxForge tunnel helpers', async () => {
    const owner = 'b'.repeat(64);
    const helper = { Id: 'stale', Names: ['/linuxforge-share-' + owner.slice(0, 12)],
        Labels: { 'io.linuxforge.tunnel': owner }, Image: 'cloudflare/cloudflared:latest' };
    const removed = [];
    await revokeOrphans({
        listContainers: async () => [helper, { ...helper, Image: 'unrelated' }, { ...helper, Names: ['/other'] }],
        getContainer: id => ({ remove: async () => removed.push(id) }),
    });
    assert.deepEqual(removed, ['stale']);
});

test('build and serve only committed static files from a local repository', {
    skip: process.env.TEST_REPO !== '1', timeout: 150000,
}, async t => {
    const dir = await fixture(t);
    const git = (...args) => execFileSync('git', args, { cwd: dir, windowsHide: true });
    git('init', '-q', '-b', 'main');
    await fs.mkdir(path.join(dir, 'web'));
    await fs.writeFile(path.join(dir, 'web/index.html'), 'LinuxForge deployment check');
    await fs.writeFile(path.join(dir, 'web/.env'), 'SKIP_ME=1');
    git('add', '-f', 'web');
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
    await fs.writeFile(path.join(dir, 'web/index.html'), 'uncommitted');
    const listener = require('node:net').createServer().listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const hostPort = listener.address().port;
    listener.close();
    const name = 'lf-test-' + randomBytes(5).toString('hex');
    const options = settings({ source: dir, branch: 'main', directory: 'web', appPort: 3000, hostPort, name });
    const row = await deploy(options, AbortSignal.timeout(120000), console.log);
    const client = new (require('dockerode'))();
    t.after(async () => {
        await stop(row.id);
        const { container } = await docker.owned(row.id);
        await container.remove({ force: true, v: true });
        await client.getImage(row.image).remove();
    });
    assert.ok(row.runtime_live && row.repository);
    assert.equal(row.restart, 'no');
    assert.equal(row.publicUrl, undefined);
    const url = 'http://127.0.0.1:' + hostPort;
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    assert.equal(await response.text(), 'LinuxForge deployment check');
    assert.equal((await fetch(url + '/.env')).status, 404);
    assert.equal((await fetch(url + '/Dockerfile')).status, 404);

    // Use a second BusyBox process in the same namespace to exercise real
    // Docker networking and lifecycle without contacting a tunnel provider.
    const probe = {
        createContainer: options => client.createContainer({
            ...options, Image: row.image,
            Cmd: ['sh', '-c', 'wget -qO- "$1" | grep -q "deployment check" && echo https://local-probe.trycloudflare.com && sleep 30',
                'probe', options.Cmd.at(-1)],
        }),
    };
    const runtime = { owned: docker.owned, images: async () => ['cloudflare/cloudflared:latest'] };
    const localFetch = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (target, options) => {
        if (new URL(target).hostname === 'cloudflare-dns.com') throw new Error('DNS-over-HTTPS unavailable');
        return localFetch(url, options);
    });
    const result = await shareApp(probe, runtime, row.id, AbortSignal.timeout(10000), () => {});
    assert.equal(result.url, 'https://local-probe.trycloudflare.com');
    await docker.action(row.id, 'unshare');
    assert.equal(publicUrl(row.id), undefined);
    assert.equal((await docker.owned(row.id)).row.runtime_live, true);
});

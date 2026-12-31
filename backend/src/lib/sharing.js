const { setTimeout: delay } = require('node:timers/promises');
const { allowed, fail } = require('./dockerOptions');

const image = 'cloudflare/cloudflared:latest';
const label = 'io.linuxforge.tunnel';
const prefix = 'linuxforge-share-';
const active = new Map();

// Query Cloudflare before the first system lookup. Windows can cache an
// early "name not found" long after the new tunnel has registered.
async function waitForDns(url, signal) {
    const hostname = new URL(url).hostname;
    const deadline = Date.now() + 40000;
    try {
        while (Date.now() < deadline) {
            const dns = await fetch('https://cloudflare-dns.com/dns-query?type=A&name=' + hostname, {
                headers: { Accept: 'application/dns-json' }, redirect: 'error',
                signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
            });
            const data = await dns.json();
            const missing = data.Status === 3 || (data.Status === 0 && !data.Answer?.length);
            if (!dns.ok || !missing) return;
            await delay(3000, undefined, { signal });
        }
    } catch {
        // If DNS-over-HTTPS is unavailable, use the system resolver.
        signal.throwIfAborted();
    }
}

async function waitForPreview(url, signal, progress) {
    const deadline = Date.now() + 90000;
    progress('Waiting for Cloudflare to publish the hostname…');
    await waitForDns(url, signal);
    progress('Checking the public HTTPS link…');
    let problem;
    do {
        signal.throwIfAborted();
        try {
            // Never follow redirects supplied by the deployed application.
            const response = await fetch(url, {
                redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
            });
            await response.body?.cancel();
            if (response.status < 400 || [401, 403].includes(response.status)) return;
            problem = 'The public link returned HTTP ' + response.status +
                '. Check the app port and confirm the local link works.';
        } catch (error) {
            signal.throwIfAborted();
            problem = error.cause?.code === 'ENOTFOUND'
                ? 'This computer could not resolve the new trycloudflare.com hostname. Check DNS and retry.'
                : 'The public HTTPS check failed. Check your connection and confirm the local link works.';
        }
        await delay(2000, undefined, { signal });
    } while (Date.now() < deadline);
    throw new Error(problem);
}

function publicUrl(id) {
    return active.get(id)?.url;
}

async function stop(id) {
    const share = active.get(id);
    if (!share) return;
    share.controller.abort();
    if (share.helper) {
        await share.helper.remove({ force: true, v: true }).catch(error => {
            if (error.statusCode !== 404) throw error;
        });
    }
    if (active.get(id) === share) active.delete(id);
}

async function shareApp(client, runtime, id, requestSignal, progress) {
    if (!allowed(image)) fail(403, 'Public sharing is disabled by LINUXFORGE_IMAGES.');
    const { container, row } = await runtime.owned(id);
    const port = row.ports.find(p => p.protocol === 'tcp');
    if (!row.repository || !row.runtime_live || !port) fail(409, 'Choose a running repository deployment.');
    if (active.has(id)) fail(409, 'This app is already being shared.');
    const share = { controller: new AbortController() };
    active.set(id, share);
    const signal = AbortSignal.any([share.controller.signal, requestSignal]);
    try {
        if (!(await runtime.images()).includes(image)) {
            progress('Downloading Cloudflare Tunnel…');
            await runtime.pull(image, signal, progress);
        }
        signal.throwIfAborted();
        progress('Creating a temporary public HTTPS link…');
        // Join this app's network namespace. No host port or Docker socket is
        // forwarded, even if a different service reuses its published port.
        share.helper = await client.createContainer({
            name: prefix + id, Image: image, User: '65532:65532',
            Cmd: ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:' + port.container],
            Labels: { [label]: container.id },
            HostConfig: {
                NetworkMode: 'container:' + container.id, AutoRemove: true, ReadonlyRootfs: true,
                CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges'], Memory: 128 * 1024 * 1024,
                PidsLimit: 64, LogConfig: { Type: 'json-file', Config: { 'max-size': '1m', 'max-file': '1' } },
            },
        });
        signal.throwIfAborted();
        await share.helper.start();
        // An app can also exit on its own or be stopped from Docker Desktop.
        const cleanup = () => {
            if (!share.controller.signal.aborted && active.get(id) === share) stop(id).catch(console.error);
        };
        for (const target of [container, share.helper]) {
            target.wait({ abortSignal: share.controller.signal }).then(cleanup, cleanup);
        }
        for (let i = 0; i < 60; i++) {
            await delay(500, undefined, { signal });
            const logs = await share.helper.logs({ stdout: true, stderr: true, tail: 100 });
            const url = logs.toString().match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com(?=[\s/]|$)/i)?.[0];
            if (url) {
                await waitForPreview(url, signal, progress);
                signal.throwIfAborted();
                share.url = url;
                return { url };
            }
        }
        throw new Error('Cloudflare did not return a link. Check the Docker network and try again.');
    } catch (error) {
        if (active.get(id) === share) await stop(id);
        else if (share.helper) await share.helper.remove({ force: true }).catch(() => {});
        throw error;
    }
}

async function stopAll() {
    await Promise.all([...active.keys()].map(stop));
}

// A forced process exit can skip SIGTERM cleanup. On the next API startup
// revoke leftover links, checking the helper identity before removal.
async function revokeOrphans(client) {
    const helpers = await client.listContainers({
        all: true, filters: JSON.stringify({ label: [label] }), abortSignal: AbortSignal.timeout(4000),
    });
    for (const item of helpers) {
        const owner = item.Labels?.[label];
        if (!/^[a-f0-9]{64}$/.test(owner) || item.Image !== image) continue;
        const id = owner.slice(0, 12);
        if (!active.has(id) && item.Names.includes('/' + prefix + id)) {
            await client.getContainer(item.Id).remove({ force: true, v: true }).catch(error => {
                if (error.statusCode !== 404) throw error;
            });
        }
    }
}

module.exports = { shareApp, publicUrl, stop, stopAll, revokeOrphans };

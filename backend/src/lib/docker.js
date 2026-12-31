const Docker = require('dockerode');
const { randomBytes } = require('node:crypto');
const { createInterface } = require('node:readline');
const { fail, allowed, bindings, mounts, volumePrefix } = require('./dockerOptions');
const sharing = require('./sharing');

const docker = new Docker();
const label = 'io.linuxforge.managed';
const managed = 'dashboard-v1';
const repoLabel = 'io.linuxforge.repository';
const histories = new Map();

function isDocker(id) {
    return /^[0-9a-f]{12}$/.test(id);
}

function policy(name) {
    if (!['no', 'always', 'on-failure', 'unless-stopped'].includes(name)) {
        fail(400, 'Choose a valid restart policy.');
    }
    return { Name: name, MaximumRetryCount: name === 'on-failure' ? 5 : 0 };
}

async function images() {
    const local = await docker.listImages({ abortSignal: AbortSignal.timeout(4000) });
    const tags = new Set(local.flatMap(image => image.RepoTags || []));
    return [...tags].filter(tag => tag !== '<none>:<none>' && allowed(tag)).sort();
}

async function pull(image, signal, progress) {
    const stream = await docker.pull('docker.io/' + image, { abortSignal: signal });
    try {
        for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
            if (!line.trim()) continue;
            const event = JSON.parse(line);
            if (event.error || event.errorDetail) throw new Error(event.errorDetail?.message || event.error);
            if (event.status) progress([event.status, event.progress].filter(Boolean).join(' '));
        }
        await docker.getImage(image).inspect();
    } finally {
        stream.destroy();
    }
}

function managedVolume(info) {
    return info.Name.startsWith(volumePrefix) && info.Labels?.[label] === managed &&
        info.Driver === 'local' && !Object.keys(info.Options || {}).length;
}

async function volumes() {
    const result = await docker.listVolumes({
        filters: JSON.stringify({ label: [label + '=' + managed] }), abortSignal: AbortSignal.timeout(4000),
    });
    return (result.Volumes || []).filter(managedVolume).map(v => v.Name.slice(volumePrefix.length)).sort();
}

// Docker creates empty volumes owned by root. Only initialize new ones, using
// a fixed utility image and a fixed command, never the requested app image.
async function prepareVolume(source) {
    const volume = docker.getVolume(source);
    try {
        if (!managedVolume(await volume.inspect())) fail(409, 'That volume name is already in use outside LinuxForge.');
        return;
    } catch (error) {
        if (error.statusCode !== 404) throw error;
    }
    const utility = 'alpine:3.22';
    if (!allowed(utility) || !(await images()).includes(utility)) {
        fail(400, 'Pull alpine:3.22 first. LinuxForge uses it to prepare new writable volumes.');
    }
    const token = randomBytes(12).toString('hex');
    const owner = 'io.linuxforge.initializer';
    await docker.createVolume({ Name: source, Driver: 'local', Labels: { [label]: managed, [owner]: token } });
    const info = await volume.inspect();
    if (!managedVolume(info) || info.Labels[owner] !== token) fail(409, 'Volume name already in use. Try again.');
    try {
        const helper = await docker.createContainer({
            Image: utility, User: '0:0', Entrypoint: ['/bin/chown'], Cmd: ['65534:65534', '/data'],
            HostConfig: {
                NetworkMode: 'none', ReadonlyRootfs: true, CapDrop: ['ALL'], CapAdd: ['CHOWN'],
                SecurityOpt: ['no-new-privileges'], PidsLimit: 8, Memory: 32 * 1024 * 1024,
                Mounts: [{ Type: 'volume', Source: source, Target: '/data', VolumeOptions: { NoCopy: true } }],
            },
        });
        try {
            await helper.start();
            const result = await helper.wait({ abortSignal: AbortSignal.timeout(10000) });
            if (result.StatusCode !== 0) fail(500, 'Could not initialize the Docker volume.');
        } finally {
            await helper.remove({ force: true, v: true });
        }
    } catch (error) {
        await volume.remove().catch(() => {});
        throw error;
    }
}

function describe(info) {
    const state = info.State;
    return {
        id: info.Id.slice(0, 12),
        name: info.Name.replace(/^\//, ''),
        image: info.Config.Image,
        repository: info.Config.Labels?.[repoLabel] === 'true',
        publicUrl: sharing.publicUrl(info.Id.slice(0, 12)),
        runtime: 'docker',
        runtime_mode: 'Docker',
        status: state.Status,
        runtime_live: state.Status === 'running' && state.Pid > 0,
        ports: Object.entries(info.HostConfig.PortBindings || {}).flatMap(([key, values]) => {
            const [port, protocol] = key.split('/');
            return (values || []).map(v => ({ host: Number(v.HostPort), container: Number(port), protocol }));
        }),
        volumes: (info.HostConfig.Mounts || []).filter(m => m.Type === 'volume' && m.Source.startsWith(volumePrefix))
            .map(m => ({ name: m.Source.slice(volumePrefix.length), target: m.Target, readOnly: !!m.ReadOnly })),
        health_status: state.Health?.Status || 'unconfigured',
        ip: info.NetworkSettings.Networks?.bridge?.IPAddress || '',
        created_at: info.Created,
        restart: info.HostConfig.RestartPolicy.Name,
        restart_count: info.RestartCount,
        exit_code: state.ExitCode,
    };
}

// Never use a user-provided name or short ID for a mutation. Resolve to the
// full immutable ID and verify ownership before handing out a Docker handle.
async function owned(id) {
    if (!isDocker(id)) fail(400, 'Invalid Docker ID.');
    const info = await docker.getContainer(id).inspect();
    if (!info.Id.startsWith(id) || info.Config.Labels?.[label] !== managed) {
        fail(404, 'LinuxForge container not found.');
    }
    return { container: docker.getContainer(info.Id), row: describe(info) };
}

async function list(all) {
    const abortSignal = AbortSignal.timeout(4000);
    const summaries = await docker.listContainers({
        all, filters: JSON.stringify({ label: [label + '=' + managed] }),
        abortSignal,
    });
    const rows = await Promise.all(summaries.map(async item => {
        try {
            return describe(await docker.getContainer(item.Id).inspect({ abortSignal }));
        } catch (err) {
            if (err.statusCode !== 404) throw err;
        }
    }));
    return rows.filter(row => row && (all || row.runtime_live));
}

async function launch({ image, name, command = '', restart = 'no', ports, volumes }, repository = false) {
    const restartPolicy = policy(restart);
    const PortBindings = bindings(ports);
    const Mounts = mounts(volumes);
    if (name && (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,62}$/.test(name))) {
        fail(400, 'Use 2–63 letters, digits, dots, hyphens or underscores for the name.');
    }
    if (typeof command !== 'string' || command.length > 4096 || command.includes('\0')) {
        fail(400, 'Invalid startup command.');
    }
    if (!(await images()).includes(image)) fail(400, 'Choose a local image or pull it from Docker Hub first.');
    for (const source of new Set(Mounts.map(m => m.Source))) await prepareVolume(source);
    const container = await docker.createContainer({
        Image: image, name: name || 'lf-' + randomBytes(5).toString('hex'),
        Labels: { [label]: managed, [repoLabel]: String(repository) },
        User: '65534:65534',
        ExposedPorts: Object.fromEntries(Object.keys(PortBindings).map(key => [key, {}])),
        ...(command.trim() ? { Cmd: ['/bin/sh', '-c', command] } : {}),
        HostConfig: {
            PortBindings, Mounts,
            RestartPolicy: restartPolicy, CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges'],
            PidsLimit: 128, Memory: 256 * 1024 * 1024, NanoCpus: 1000000000,
            LogConfig: { Type: 'json-file', Config: { 'max-size': '5m', 'max-file': '2' } },
        },
    });
    try {
        await container.start();
    } catch (error) {
        await container.remove({ v: true }).catch(() => {});
        throw error;
    }
    return describe(await container.inspect());
}

// Docker returns 304 when the container is already in the requested state.
// Continue to inspect it so the API still returns the current state as JSON.
function ignoreAlreadyInState(error) {
    if (error.statusCode !== 304) throw error;
}

async function action(id, op, restart) {
    const { container, row } = await owned(id);
    if (['stop', 'restart', 'remove', 'unshare'].includes(op)) await sharing.stop(id);
    switch (op) {
        case 'unshare': break;
        case 'start': await container.start().catch(ignoreAlreadyInState); break;
        case 'stop': await container.stop({ t: 5 }).catch(ignoreAlreadyInState); break;
        case 'restart': await container.restart({ t: 5 }); break;
        case 'policy': await container.update({ RestartPolicy: policy(restart) }); break;
        case 'remove':
            if (!['created', 'exited', 'dead'].includes(row.status)) fail(409, 'Stop the container first.');
            await container.remove({ v: true });
            histories.delete(id);
            return { id, removed: true };
        default: fail(400, 'Unknown operation.');
    }
    return describe(await container.inspect());
}

function parseLogs(buffer) {
    const lines = [];
    // Non-TTY Docker logs carry a separate eight-byte header per frame.
    for (let offset = 0; offset + 8 <= buffer.length;) {
        const size = buffer.readUInt32BE(offset + 4);
        offset += 8;
        const line = buffer.toString('utf8', offset, offset + size).replace(/\r?\n$/, '');
        const split = line.indexOf(' ');
        lines.push({ timestamp: line.slice(0, split), message: line.slice(split + 1) });
        offset += size;
    }
    return { lines, total_lines: lines.length };
}

async function logs(id, count) {
    const { container } = await owned(id);
    const tail = Math.min(500, Math.max(1, parseInt(count, 10) || 100));
    return parseLogs(await container.logs({ stdout: true, stderr: true, timestamps: true, tail }));
}

function metrics(s) {
    const cpu = s.cpu_stats;
    const prev = s.precpu_stats;
    const delta = cpu.cpu_usage.total_usage - (prev.cpu_usage?.total_usage || 0);
    const system = cpu.system_cpu_usage - prev.system_cpu_usage;
    const networks = Object.values(s.networks || {});
    const total = field => networks.reduce((sum, n) => sum + n[field], 0);
    return {
        timestamp: Math.floor(Date.parse(s.read) / 1000),
        cpu_percent: system > 0 && delta >= 0 ? +(100 * delta * (cpu.online_cpus || 1) / system).toFixed(2) : 0,
        memory_usage: s.memory_stats.usage || 0,
        net_rx_bytes: total('rx_bytes'), net_tx_bytes: total('tx_bytes'),
    };
}

async function stats(id, minutes) {
    const { container, row } = await owned(id);
    if (!row.runtime_live) fail(409, 'Container is stopped.');
    const history = histories.get(id) || [];
    if (minutes !== undefined) {
        const cutoff = Date.now() / 1000 - Math.min(1440, Math.max(1, Number(minutes) || 60)) * 60;
        return { datapoints: history.filter(p => p.timestamp >= cutoff) };
    }
    const sample = metrics(await container.stats({ stream: false, abortSignal: AbortSignal.timeout(8000) }));
    if (history.at(-1)?.timestamp !== sample.timestamp) {
        history.push({ ...sample, net_rx: sample.net_rx_bytes, net_tx: sample.net_tx_bytes });
        if (history.length > 3600) history.shift();
        histories.set(id, history);
    }
    return sample;
}

module.exports = { fail, isDocker, policy, images, pull, volumes, owned, list, launch, action, parseLogs, logs, metrics, stats };
module.exports.share = (id, signal, progress) => sharing.shareApp(docker, module.exports, id, signal, progress);
module.exports.revokeOrphans = () => sharing.revokeOrphans(docker);

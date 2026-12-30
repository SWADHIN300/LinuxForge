const Docker = require('dockerode');
const { randomBytes } = require('node:crypto');

const docker = new Docker();
const label = 'io.linuxforge.managed';
const managed = 'dashboard-v1';
const histories = new Map();

function fail(status, message) {
    throw Object.assign(new Error(message), { status });
}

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
    const allowed = (process.env.LINUXFORGE_IMAGES || 'alpine:3.22').split(',').map(s => s.trim());
    const local = await docker.listImages({ abortSignal: AbortSignal.timeout(4000) });
    const tags = new Set(local.flatMap(image => image.RepoTags || []));
    return allowed.filter(name => tags.has(name));
}

function describe(info) {
    const state = info.State;
    return {
        id: info.Id.slice(0, 12),
        name: info.Name.replace(/^\//, ''),
        image: info.Config.Image,
        runtime: 'docker',
        runtime_mode: 'Docker',
        status: state.Status,
        runtime_live: state.Status === 'running' && state.Pid > 0,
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
    const summaries = await docker.listContainers({
        all, filters: JSON.stringify({ label: [label + '=' + managed] }),
        abortSignal: AbortSignal.timeout(4000),
    });
    const rows = await Promise.all(summaries.map(async item => {
        try {
            return describe(await docker.getContainer(item.Id).inspect());
        } catch (err) {
            if (err.statusCode !== 404) throw err;
        }
    }));
    return rows.filter(row => row && (all || row.runtime_live));
}

async function launch({ image, name, command = '', restart = 'no' }) {
    const restartPolicy = policy(restart);
    if (name && (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,62}$/.test(name))) {
        fail(400, 'Use 2–63 letters, digits, dots, hyphens or underscores for the name.');
    }
    if (typeof command !== 'string' || command.length > 4096 || command.includes('\0')) {
        fail(400, 'Invalid startup command.');
    }
    if (!(await images()).includes(image)) fail(400, 'Choose an allowed local Docker image.');
    const container = await docker.createContainer({
        Image: image, name: name || 'lf-' + randomBytes(5).toString('hex'),
        Labels: { [label]: managed },
        User: '65534:65534', WorkingDir: '/tmp',
        ...(command.trim() ? { Cmd: ['/bin/sh', '-c', command] } : {}),
        HostConfig: {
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

async function action(id, op, restart) {
    const { container, row } = await owned(id);
    switch (op) {
        case 'start': await container.start(); break;
        case 'stop': await container.stop({ t: 5 }); break;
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

module.exports = { fail, isDocker, policy, images, owned, list, launch, action, parseLogs, logs, metrics, stats };

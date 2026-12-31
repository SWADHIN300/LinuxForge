const path = require('node:path');

function fail(status, message) {
    throw Object.assign(new Error(message), { status });
}

function allowed(image) {
    const configured = process.env.LINUXFORGE_IMAGES;
    return !configured || configured.split(',').some(tag => tag.trim() === image);
}

function hubImage(input) {
    const ref = input.replace(/^docker\.io\//, '').replace(/^library\//, '');
    const [repository, tag = 'latest', ...extra] = ref.split(':');
    const parts = repository.split('/');
    if (ref.length > 255 || extra.length || !/^[\w][\w.-]{0,127}$/.test(tag) ||
        parts.length > 2 || (parts.length === 2 && (parts[0].includes('.') || parts[0] === 'localhost')) ||
        !parts.every(part => /^[a-z0-9]+(?:(?:[.]|__?|-+)[a-z0-9]+)*$/.test(part))) {
        fail(400, 'Enter a public Docker Hub image such as alpine:3.22 or owner/image:tag.');
    }
    const image = repository + ':' + tag;
    if (!allowed(image)) fail(403, 'This image is outside the configured LINUXFORGE_IMAGES list.');
    return image;
}

function bindings(ports = []) {
    if (!Array.isArray(ports) || ports.length > 16) fail(400, 'Provide up to 16 port mappings.');
    const published = new Set();
    const result = {};
    for (const mapping of ports) {
        const { host, container, protocol = 'tcp' } = mapping || {};
        if (![host, container].every(p => Number.isInteger(p) && p >= 1 && p <= 65535) ||
            !['tcp', 'udp'].includes(protocol)) {
            fail(400, 'Use TCP or UDP and port numbers from 1 to 65535.');
        }
        const key = host + '/' + protocol;
        if (published.has(key)) fail(400, 'Duplicate host port ' + key + '.');
        published.add(key);
        (result[container + '/' + protocol] ??= []).push({ HostIp: '127.0.0.1', HostPort: String(host) });
    }
    return result;
}

const volumePrefix = 'linuxforge-';

function mounts(volumes = []) {
    if (!Array.isArray(volumes) || volumes.length > 8) fail(400, 'Provide up to eight named volumes.');
    const targets = new Set();
    return volumes.map(volume => {
        const { name, target, readOnly = false } = volume || {};
        if (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(name) ||
            typeof readOnly !== 'boolean') fail(400, 'Use a volume name of 1–63 letters, digits, dots, underscores or hyphens.');
        if (typeof target !== 'string' || target.length > 512 || !/^\/[\w./-]+$/.test(target) ||
            target.endsWith('/') || target !== path.posix.resolve(target) || /^\/(dev|sys|proc)(\/|$)/.test(target)) {
            fail(400, 'Choose an absolute container directory such as /data.');
        }
        if (targets.has(target)) fail(400, 'Duplicate volume path ' + target + '.');
        targets.add(target);
        return {
            Type: 'volume', Source: volumePrefix + name, Target: target, ReadOnly: readOnly,
            VolumeOptions: { NoCopy: true },
        };
    });
}

module.exports = { fail, allowed, hubImage, bindings, mounts, volumePrefix };

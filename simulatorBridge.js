/*
 * simulatorBridge.js — Node.js bridge to mycontainer C binary
 *
 * Supports a Unix-socket request path on Linux/WSL hosts and
 * falls back to direct binary execution when the socket server
 * is unavailable or the caller is running on Windows.
 */

const { execFile } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const PROJECT_DIR = __dirname;
const LINUX_BINARY_NAME = process.env.MYCONTAINER_BINARY ||
    (fs.existsSync(path.join(PROJECT_DIR, 'mycontainer_linux')) ? 'mycontainer_linux' : 'mycontainer');
const BINARY = path.resolve(PROJECT_DIR, LINUX_BINARY_NAME);
const IS_WINDOWS = process.platform === 'win32';
const SOCKET_PATH = process.env.MYCONTAINER_SOCKET || '/tmp/mycontainer.sock';

function toWslPath(targetPath) {
    const resolved = path.resolve(targetPath).replace(/\\/g, '/');
    const driveMatch = resolved.match(/^([A-Za-z]):(\/.*)$/);

    if (!driveMatch) {
        return resolved;
    }

    return `/mnt/${driveMatch[1].toLowerCase()}${driveMatch[2]}`;
}

function splitArgs(args) {
    if (Array.isArray(args)) {
        return args.map((arg) => String(arg));
    }

    if (typeof args !== 'string' || args.trim() === '') {
        return [];
    }

    const tokens = [];
    let current = '';
    let quote = null;
    let escaping = false;
    let started = false;

    for (const ch of args) {
        if (!/\s/.test(ch) || escaping || quote !== null) started = true;
        if (escaping) {
            current += ch;
            escaping = false;
            continue;
        }

        if (ch === '\\' && quote !== "'") {
            escaping = true;
            continue;
        }

        if ((ch === '"' || ch === "'")) {
            if (quote === ch) {
                quote = null;
                continue;
            }
            if (quote === null) {
                quote = ch;
                continue;
            }
        }

        if (/\s/.test(ch) && quote === null) {
            if (started) {
                tokens.push(current);
                current = '';
                started = false;
            }
            continue;
        }

        current += ch;
    }

    if (escaping || quote !== null) {
        throw new Error('Unable to parse command arguments');
    }

    if (started) {
        tokens.push(current);
    }

    return tokens;
}

function normalizePathArg(targetPath) {
    if (typeof targetPath !== 'string' || targetPath.length === 0) {
        return targetPath;
    }

    if (IS_WINDOWS) {
        if (targetPath.startsWith('/')) return targetPath;
        if (path.isAbsolute(targetPath)) {
            return toWslPath(targetPath);
        }
        return targetPath.replace(/\\/g, '/');
    }

    return targetPath;
}

function executeDirect(argv) {
    return new Promise((resolve, reject) => {
        // A stalled WSL startup must not outlast the dashboard proxy on polling reads.
        const inventory = IS_WINDOWS && argv[1] === 'ls' && ['commit', 'image'].includes(argv[0]);
        const options = {
            cwd: PROJECT_DIR,
            maxBuffer: 1024 * 1024,
            timeout: inventory ? 5000 : 30000,
            windowsHide: true,
        };

        const binary = LINUX_BINARY_NAME.startsWith('/') ? LINUX_BINARY_NAME : toWslPath(BINARY);
        const args = IS_WINDOWS ? ['--cd', toWslPath(PROJECT_DIR), '--exec', binary, ...argv] : argv;
        execFile(IS_WINDOWS ? 'wsl' : BINARY, args, options, (err, stdout, stderr) => {
            if (err) {
                if (inventory && err.killed) {
                    return reject(Object.assign(new Error('WSL did not respond within 5 seconds. Check Ubuntu and Docker Desktop.'), {
                        status: 503, code: 'ETIMEDOUT',
                    }));
                }
                const message = stderr.trim() || (IS_WINDOWS && stdout.trim()) || 'Simulator command failed';
                return reject(Object.assign(new Error(message), { code: err.code, stderr: stderr.trim() }));
            }
            resolve(stdout.trim());
        });
    });
}

function shouldUseSocket() {
    return !IS_WINDOWS && process.env.MYCONTAINER_NO_SOCKET !== '1';
}

function shouldFallbackToDirect(err) {
    return err?.beforeConnect && ['ENOENT', 'ECONNREFUSED'].includes(err.code);
}

function executeViaSocket(argv) {
    return new Promise((resolve, reject) => {
        const client = net.createConnection(SOCKET_PATH);
        let buffer = '';
        let settled = false;
        let connected = false;

        const fail = (err) => {
            if (settled) return;
            settled = true;
            client.destroy();
            reject(err);
        };

        client.setEncoding('utf8');
        client.setTimeout(30000, () => fail(new Error('Simulator socket timed out')));

        client.on('connect', () => {
            connected = true;
            client.write(`${JSON.stringify({ argv })}\n`);
        });

        client.on('data', (chunk) => {
            buffer += chunk;
            const newlineIndex = buffer.indexOf('\n');
            if (newlineIndex === -1) {
                return;
            }

            const line = buffer.slice(0, newlineIndex);
            buffer = buffer.slice(newlineIndex + 1);

            try {
                const message = JSON.parse(line);
                settled = true;
                client.end();
                if (message.ok) {
                    resolve((message.stdout || '').trim());
                } else {
                    const stderr = (message.stderr || '').trim();
                    reject(Object.assign(new Error(stderr || message.error || 'Socket bridge request failed'), {
                        stderr, code: message.code || 1,
                    }));
                }
            } catch (err) {
                fail(err);
            }
        });

        client.on('error', (err) => fail(Object.assign(err, { beforeConnect: !connected })));
        client.on('end', () => fail(new Error('Simulator socket closed without a response')));
    });
}

function execute(argv) {
    if (shouldUseSocket()) {
        return executeViaSocket(argv).catch((err) => {
            if (shouldFallbackToDirect(err)) {
                return executeDirect(argv);
            }
            throw err;
        });
    }

    return executeDirect(argv);
}

/**
 * Execute a mycontainer command and return the result.
 * Accepts either a shell-like string or an argv array.
 * @param {string|string[]} args
 * @returns {Promise<Object>} Parsed JSON output or raw output object
 */
function run(args) {
    const argv = splitArgs(args);

    return execute(argv).then((stdout) => {
        if (!stdout) {
            return { output: '', raw: true };
        }

        try {
            return JSON.parse(stdout);
        } catch {
            return { output: stdout, raw: true };
        }
    });
}

const registry = {
    list: () => run(['image', 'ls', '--json']),
    push: (name, tag, rootfsPath) =>
        run(['image', 'push', `${name}:${tag}`, normalizePathArg(rootfsPath)]),
    build: (contextDir, name, tag, options = {}) => {
        const argv = ['image', 'build', normalizePathArg(contextDir), `${name}:${tag}`];
        if (options.node) argv.push('--node');
        if (options.cmd) argv.push(`--cmd=${options.cmd}`);
        argv.push('--json');
        return run(argv);
    },
    pull: (name, tag) => run(['image', 'pull', `${name}:${tag}`]),
    remove: (name, tag) => run(['image', 'rm', `${name}:${tag}`]),
    inspect: (name, tag) => run(['image', 'inspect', `${name}:${tag}`, '--json']),
    sign: (name, tag, key) => {
        const argv = ['image', 'sign', `${name}:${tag}`, '--json'];
        if (key) argv.push(`--key=${key}`);
        return run(argv);
    },
    verify: (name, tag, key) => {
        const argv = ['image', 'verify', `${name}:${tag}`, '--json'];
        if (key) argv.push(`--key=${key}`);
        return run(argv);
    },
};

const commit = {
    containers: async () => {
        const rows = await run(['commit', 'ls', '--live', '--json']);
        if (rows.some(row => row.runtime_live !== true)) {
            throw new Error('Rebuild the LinuxForge engine to verify live containers.');
        }
        return rows;
    },
    create: (id, name, tag, description = '') => {
        const argv = ['commit', id, `${name}:${tag}`];
        if (description) {
            argv.push(`--description=${description}`);
        }
        argv.push('--json');
        return run(argv);
    },
    history: () => run(['commit', 'history', '--json']),
};

const containers = {
    remove: (id) => run(['rm', id, '--json']),
    run: ({ name, image, rootless = true, privileged = false, cpuset, command }) => {
        const argv = ['run'];
        const commandArgs = [];
        if (name) argv.push(`--name=${name}`);
        if (image) argv.push(`--image=${image}`);
        if (privileged) {
            argv.push('--privileged');
        } else if (rootless) {
            argv.push('--rootless');
        }
        if (cpuset) argv.push(`--cpuset=${cpuset}`);
        if (Array.isArray(command)) {
            commandArgs.push(...command.map(String));
        } else if (typeof command === 'string' && command.length > 0) {
            commandArgs.push(...splitArgs(command));
        }
        argv.push('--json');
        argv.push(...commandArgs);
        return run(argv);
    },
};

const network = {
    init: () => run(['network', 'init']),
    topology: () => run(['network', 'ls', '--json']),
    connect: (sourceId, targetId) =>
        run(['network', 'connect', sourceId, targetId]),
    disconnect: (sourceId, targetId) =>
        run(['network', 'disconnect', sourceId, targetId]),
    inspect: (id) => run(['network', 'inspect', id, '--json']),
    destroy: () => run(['network', 'destroy']),
};

module.exports = {
    registry,
    commit,
    containers,
    network,
    run,
    executeDirect,
    BINARY,
    IS_WINDOWS,
    SOCKET_PATH,
};

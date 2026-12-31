const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { createInterface } = require('node:readline');
const { bindings, fail } = require('./dockerOptions');
const docker = require('./docker');

function settings(body) {
    if (process.env.LINUXFORGE_IMAGES) fail(403, 'Repository builds are disabled by LINUXFORGE_IMAGES.');
    const { source, branch = '', directory = '', hostPort, appPort, name = '' } = body || {};
    if (typeof source !== 'string' || !source || source.length > 1024 || /[\0\r\n]/.test(source)) {
        fail(400, 'Enter a GitHub URL or absolute local Git repository path.');
    }
    const github = /^https:\/\/github\.com\/([a-z0-9-]+)\/([a-z0-9_.-]+?)\/?$/i.exec(source);
    if (github ? /^\.{1,2}$/.test(github[2]) : !path.isAbsolute(source) || /^[/\\]{2}/.test(source)) {
        fail(400, 'Use https://github.com/owner/repo or an absolute local Git repository path.');
    }
    if (typeof branch !== 'string' || (branch && (!/^[\w][\w./-]{0,150}$/.test(branch) || branch.includes('..')))) {
        fail(400, 'Invalid branch or tag.');
    }
    if (typeof directory !== 'string' || directory.length > 256 ||
        (directory && !directory.split('/').every(part => /^[\w-][\w. -]*$/.test(part)))) {
        fail(400, 'Use a relative project directory such as apps/web.');
    }
    if (typeof name !== 'string' || (name && !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,62}$/.test(name))) {
        fail(400, 'Choose a container name of 2–63 letters, digits, dots, hyphens or underscores.');
    }
    const ports = [{ host: hostPort, container: appPort }];
    bindings(ports);
    return { source, github: !!github, branch, directory, name, ports, appPort };
}

function run(tool, args, signal, progress, env = process.env) {
    return new Promise((resolve, reject) => {
        const child = spawn(tool, args, { env, signal, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let last = '';
        for (const input of [child.stdout, child.stderr]) {
            createInterface({ input, crlfDelay: Infinity }).on('line', line => {
                if (line.trim()) progress(last = line.slice(-1200));
            });
        }
        child.once('error', err => reject(err.code === 'ENOENT' ? new Error('Install ' + tool + ' on the backend machine.') : err));
        child.once('close', code => code === 0 ? resolve() : reject(new Error(last || tool + ' failed.')));
    });
}

// Work only on a disposable checkout. Never follow repository links or include
// Git metadata, dependency caches or common credential files in the context.
async function cleanCheckout(root) {
    for (const entry of await fs.readdir(root, { withFileTypes: true })) {
        const file = path.join(root, entry.name);
        if (/^(\.git|\.env(?:\..*)?|\.npmrc|\.netrc|\.ssh|\.aws|node_modules|.*\.(pem|key|p12))$/i.test(entry.name)) {
            await fs.rm(file, { recursive: true, force: true });
        } else if (entry.isSymbolicLink()) {
            fail(400, 'Repository links are unsupported. Remove symlinks from the build context.');
        } else if (entry.isDirectory()) {
            await cleanCheckout(file);
        }
    }
}

async function recipe(root, port, work) {
    const files = await fs.readdir(root);
    if (files.includes('Dockerfile')) return path.join(root, 'Dockerfile');
    const web = 'FROM busybox:1.37\nWORKDIR /site\n';
    const serve = 'USER 65534:65534\nEXPOSE ' + port + '\nCMD ["httpd","-f","-p","' + port + '","-h","/site"]\n';
    let contents;
    if (files.includes('package.json')) {
        const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
        const install = files.includes('package-lock.json') ? 'npm ci' : 'npm install';
        const build = pkg.scripts?.build ? 'RUN npm run build\n' : '';
        contents = 'FROM node:22-alpine AS build\nWORKDIR /app\nCOPY . .\nRUN ' + install + '\n' + build;
        if (pkg.scripts?.start) {
            contents += 'ENV NODE_ENV=production HOST=0.0.0.0 HOSTNAME=0.0.0.0 HOME=/tmp PORT=' + port +
                '\nUSER 65534:65534\nEXPOSE ' + port + '\nCMD ["npm","start"]\n';
        } else if (build && (pkg.devDependencies?.vite || pkg.dependencies?.vite)) {
            // Serve client-side routes such as /saved on a direct visit too.
            contents += 'FROM caddy:2-alpine\nCOPY --from=build /app/dist/ /site/\n' +
                "RUN printf '%s\\n' '{' '  admin off' '  persist_config off' '}' ':" + port +
                " {' '  root * /site' '  try_files {path} /index.html' '  file_server' '}' > /etc/caddy/Caddyfile\n" +
                'USER 65534:65534\nEXPOSE ' + port + '\n';
        } else {
            fail(400, 'Add an npm start script, a Vite build script, or a Dockerfile.');
        }
    } else if (files.includes('index.html')) {
        contents = web + 'COPY . .\n' + serve;
    } else {
        fail(400, 'Select a directory containing a Dockerfile, package.json or static index.html.');
    }
    // Keep the generated file outside COPY . so static sites never serve it.
    const file = path.join(work, 'Dockerfile');
    await fs.writeFile(file, contents, { flag: 'wx' });
    return file;
}

async function deploy(options, signal, progress) {
    const { github, source, branch, directory, appPort, name, ports } = options;
    if (!github) {
        const stat = await fs.lstat(path.join(source, '.git')).catch(() => null);
        if (!stat || stat.isSymbolicLink()) fail(400, 'Choose a local Git checkout containing a .git directory or file.');
    }
    const work = await fs.mkdtemp(path.join(os.tmpdir(), 'linuxforge-build-'));
    const checkout = path.join(work, 'repo');
    const suffix = randomBytes(6).toString('hex');
    const image = 'linuxforge/app:' + suffix;
    try {
        progress('Checking out committed files…');
        const args = ['clone', '--depth=1', '--single-branch', '--no-local', '--no-tags',
            ...(branch ? ['--branch', branch] : []), '--', source, checkout];
        await run('git', args, signal, progress, {
            ...process.env, GIT_ALLOW_PROTOCOL: github ? 'https' : 'file', GIT_TERMINAL_PROMPT: '0',
            GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(work, 'empty.gitconfig'), GIT_LFS_SKIP_SMUDGE: '1',
        });
        await cleanCheckout(checkout);
        const root = path.join(checkout, directory);
        if (!(await fs.stat(root).catch(() => null))?.isDirectory()) fail(400, 'Project directory not found.');
        const file = await recipe(root, appPort, work);
        progress(path.dirname(file) === root ? 'Building your Dockerfile…' : 'Building an automatically generated Dockerfile…');
        await run('docker', ['build', '--load', '--progress=plain', '--tag', image, '--file', file, root], signal, progress);
        signal.throwIfAborted();
        progress('Starting ' + image + '…');
        const base = path.basename(source).replace(/\.git$/i, '').replace(/[^a-z0-9_-]/gi, '-')
            .replace(/^[-_]+/, '').slice(0, 50).toLowerCase() || 'app';
        return await docker.launch({ image, name: name || base + '-' + suffix.slice(0, 6), ports, restart: 'no' }, true);
    } finally {
        await fs.rm(work, { recursive: true, force: true, maxRetries: 3 });
    }
}

module.exports = { settings, deploy, recipe };

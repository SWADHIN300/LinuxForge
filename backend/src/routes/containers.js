const express = require('express');

const { asyncHandler, requireString } = require('../lib/http');
const { bridge } = require('../lib/simulator');
const docker = require('../lib/docker');
const repository = require('../lib/repository');
const { hubImage } = require('../lib/dockerOptions');

const router = express.Router();

router.get('/runtime', asyncHandler(async (_req, res) => {
    try {
        const [images, volumes] = await Promise.all([docker.images(), docker.volumes()]);
        res.json({ available: true, images, volumes });
    } catch {
        res.json({ available: false, images: [], error: 'Start Docker and check daemon access.' });
    }
}));

// Emit progress while Docker is working and cancel unfinished work on disconnect.
async function streamTask(res, work) {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15 * 60 * 1000)]);
    res.on('close', () => controller.abort());
    res.type('application/x-ndjson');
    const send = event => !res.destroyed && res.write(JSON.stringify(event) + '\n');
    const heartbeat = setInterval(() => send({}), 10000);
    try {
        send(await work(signal, status => send({ status })));
    } catch (error) {
        send({ error: signal.aborted ? 'Operation cancelled or timed out.' : error.message || 'Docker operation failed.' });
    } finally {
        clearInterval(heartbeat);
        res.end();
    }
}

router.post('/pull', asyncHandler(async (req, res) => {
    const image = hubImage(requireString(req.body?.image, 'image'));
    await streamTask(res, async (signal, progress) => {
        progress('Connecting to Docker Hub…');
        await docker.pull(image, signal, progress);
        return { image };
    });
}));

router.post('/deploy', asyncHandler(async (req, res) => {
    const options = repository.settings(req.body);
    await streamTask(res, async (signal, progress) => ({
        container: await repository.deploy(options, signal, progress),
    }));
}));

router.post('/:id/share', asyncHandler(async (req, res) => {
    if (req.body?.public !== true) return res.status(400).json({ error: 'Confirm public access to this app.' });
    await streamTask(res, (signal, progress) => docker.share(req.params.id, signal, progress));
}));

router.get('/', asyncHandler(async (req, res) => {
    const [native, managed] = await Promise.allSettled([
        bridge.commit.containers(), docker.list(req.query.all === '1'),
    ]);
    if (native.status === 'rejected' && managed.status === 'rejected') {
        const error = native.reason?.code === 'ETIMEDOUT'
            ? 'WSL timed out and Docker is unavailable. Check Ubuntu and Docker Desktop.'
            : 'Neither the LinuxForge engine nor Docker is reachable. Check both services.';
        return res.status(503).json({ error });
    }
    if (native.status === 'rejected' || managed.status === 'rejected') {
        res.set('X-LinuxForge-Unavailable', native.status === 'rejected' ? 'native' : 'docker');
    }
    res.json([...(native.value || []), ...(managed.value || [])]);
}));

router.use('/:id/terminal', require('./terminal'));
for (const op of ['start', 'stop', 'restart', 'policy', 'unshare']) {
    router.post('/:id/' + op, asyncHandler(async (req, res) => {
        res.json(await docker.action(req.params.id, op, req.body?.restart));
    }));
}

router.delete('/:id', asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (docker.isDocker(id)) return res.json(await docker.action(id, 'remove'));
    if (!/^[0-9a-f]{8}$/.test(id)) {
        return res.status(400).json({ error: 'Invalid container ID.' });
    }
    try {
        res.json(await bridge.containers.remove(id));
    } catch (err) {
        if (err.code === 3) err.status = 404;
        if (err.code === 4) err.status = 409;
        throw err;
    }
}));

router.post('/run', asyncHandler(async (req, res) => {
    const image = requireString(req.body && req.body.image, 'image');
    if (req.body.runtime === 'docker') return res.status(201).json(await docker.launch(req.body));
    const command = req.body.command ?? '';
    if (typeof command !== 'string' && !(Array.isArray(command) && command.every((arg) => typeof arg === 'string'))) {
        return res.status(400).json({ error: 'command must be a string or an array of strings' });
    }
    const result = await bridge.containers.run({
        name: req.body && req.body.name ? String(req.body.name).trim() : '',
        image,
        rootless: req.body && req.body.rootless !== false,
        privileged: Boolean(req.body && req.body.privileged),
        cpuset: req.body && req.body.cpuset ? String(req.body.cpuset).trim() : '',
        command,
    });

    // Older engines may report a successful launch without starting a process.
    if (result.runtime_live !== true && result.status !== 'exited') {
        return res.status(503).json({
            error: result.failure_reason || 'No native process started. Check the engine or choose Docker.',
        });
    }
    res.status(201).json(result);
}));

module.exports = router;

const express = require('express');

const { bridge } = require('../lib/simulator');
const { asyncHandler, run } = require('../lib/http');

const router = express.Router();
const docker = require('../lib/docker');

router.get('/', asyncHandler(async (_req, res) => {
    res.json([...(await bridge.commit.containers()), ...(await docker.list(false).catch(() => []))]);
}));

router.get('/:id', asyncHandler(async (req, res) => {
    if (docker.isDocker(req.params.id)) return res.json(await docker.logs(req.params.id, req.query.tail));
    const argv = ['logs', req.params.id];

    if (req.query.tail) {
        argv.push(`--tail=${Number(req.query.tail) || 10}`);
    }

    argv.push('--json');
    res.json(await run(argv));
}));

router.delete('/:id', asyncHandler(async (req, res) => {
    if (docker.isDocker(req.params.id)) return res.status(405).json({ error: 'Docker manages log retention.' });
    res.json(await run(['logs', req.params.id, '--clear', '--json']));
}));

module.exports = router;

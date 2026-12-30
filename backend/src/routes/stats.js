const express = require('express');
const { liveContainerFilter } = require('../lib/simulator');

const { asyncHandler, run } = require('../lib/http');

const router = express.Router();
const docker = require('../lib/docker');

router.get('/', asyncHandler(async (_req, res) => {
    const rows = await run(['stats', '--all', '--json']);
    const managed = await docker.list(false).catch(() => []);
    const samples = await Promise.all(managed.map(async ({ id }) => ({
        container_id: id, ...await docker.stats(id),
    })));
    res.json([...rows.filter(await liveContainerFilter()), ...samples]);
}));

router.get('/:id', asyncHandler(async (req, res) => {
    if (docker.isDocker(req.params.id)) return res.json(await docker.stats(req.params.id, req.query.history));
    const argv = ['stats', req.params.id];

    if (req.query.history) {
        argv.push(`--history=${Number(req.query.history) || 60}`);
    }

    argv.push('--json');
    res.json(await run(argv));
}));

module.exports = router;

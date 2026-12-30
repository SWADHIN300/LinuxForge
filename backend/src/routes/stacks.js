const express = require('express');
const { liveContainerFilter } = require('../lib/simulator');

const { asyncHandler, requireString, run } = require('../lib/http');

const router = express.Router();

router.get('/', asyncHandler(async (_req, res) => {
    const stacks = await run(['stack', 'ls', '--json']);
    const isLive = await liveContainerFilter();
    res.json(stacks.map(stack => ({ ...stack, containers: stack.containers.filter(isLive) })));
}));

router.post('/up', asyncHandler(async (req, res) => {
    const file = requireString(req.body && req.body.file, 'file');
    res.status(201).json(await run(['stack', 'up', file, '--json']));
}));

router.post('/down', asyncHandler(async (req, res) => {
    const target = requireString(
        (req.body && (req.body.name || req.body.file || req.body.target)),
        'name or file'
    );
    res.json(await run(['stack', 'down', target, '--json']));
}));

router.get('/:name', asyncHandler(async (req, res) => {
    const stack = await run(['stack', 'status', req.params.name, '--json']);
    stack.containers = stack.containers.filter(await liveContainerFilter());
    res.json(stack);
}));

module.exports = router;

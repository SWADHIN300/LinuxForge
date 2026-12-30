const express = require('express');
const { liveContainerFilter } = require('../lib/simulator');

const { asyncHandler, run } = require('../lib/http');

const router = express.Router();

router.get('/', asyncHandler(async (_req, res) => {
    const rows = await run(['health', '--all', '--json']);
    res.json(rows.filter(await liveContainerFilter()));
}));

router.post('/:id/run', asyncHandler(async (req, res) => {
    res.json(await run(['health', req.params.id, '--run', '--json']));
}));

router.get('/:id', asyncHandler(async (req, res) => {
    res.json(await run(['health', req.params.id, '--json']));
}));

module.exports = router;

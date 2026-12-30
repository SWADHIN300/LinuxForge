const express = require('express');
const { liveContainerFilter } = require('../lib/simulator');

const { asyncHandler, run } = require('../lib/http');

const router = express.Router();

router.get('/', asyncHandler(async (_req, res) => {
    const rows = await run(['stats', '--all', '--json']);
    res.json(rows.filter(await liveContainerFilter()));
}));

router.get('/:id', asyncHandler(async (req, res) => {
    const argv = ['stats', req.params.id];

    if (req.query.history) {
        argv.push(`--history=${Number(req.query.history) || 60}`);
    }

    argv.push('--json');
    res.json(await run(argv));
}));

module.exports = router;

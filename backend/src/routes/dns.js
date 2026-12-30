const express = require('express');
const { liveContainerFilter } = require('../lib/simulator');

const { asyncHandler, run } = require('../lib/http');

const router = express.Router();

router.get('/', asyncHandler(async (_req, res) => {
    const dns = await run(['dns', 'ls', '--json']);
    dns.entries = dns.entries.filter(await liveContainerFilter());
    res.json(dns);
}));

router.post('/update', asyncHandler(async (_req, res) => {
    res.json(await run(['dns', 'update', '--json']));
}));

module.exports = router;

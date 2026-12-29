const express = require('express');

const { asyncHandler, requireString } = require('../lib/http');
const { bridge } = require('../lib/simulator');

const router = express.Router();

router.get('/', asyncHandler(async (_req, res) => {
    res.json(await bridge.commit.containers());
}));

router.post('/run', asyncHandler(async (req, res) => {
    const image = requireString(req.body && req.body.image, 'image');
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

    res.status(201).json(result);
}));

module.exports = router;

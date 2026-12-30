const express = require('express');

const { asyncHandler, requireString } = require('../lib/http');
const { bridge } = require('../lib/simulator');

const router = express.Router();

router.get('/', asyncHandler(async (_req, res) => {
    res.json(await bridge.commit.containers());
}));

router.delete('/:id', asyncHandler(async (req, res) => {
    const { id } = req.params;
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

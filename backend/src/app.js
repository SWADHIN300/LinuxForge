const express = require('express');
const path = require('path');
const { ensureDir } = require('./lib/data');

const logsRoute = require('./routes/logs');
const statsRoute = require('./routes/stats');
const healthRoute = require('./routes/health');
const volumesRoute = require('./routes/volumes');
const stacksRoute = require('./routes/stacks');
const securityRoute = require('./routes/security');
const dnsRoute = require('./routes/dns');
const exportRoute = require('./routes/export');
const checkpointsRoute = require('./routes/checkpoints');
const registryRoute = require('./routes/registry');
const containersRoute = require('./routes/containers');

const app = express();
const { bridge, liveContainerFilter } = require('./lib/simulator');
const { asyncHandler } = require('./lib/http');
const exportsDir = path.join(__dirname, '..', 'exports');

app.get('/api/healthz', (_req, res) => res.json({ ok: true }));
app.use(require('./lib/auth'));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

ensureDir(exportsDir);
app.use('/exports', express.static(exportsDir));

app.use('/api/logs', logsRoute);
app.use('/api/containers', containersRoute);
app.use('/api/stats', statsRoute);
app.use('/api/health', healthRoute);
app.use('/api/volumes', volumesRoute);
app.use('/api/stacks', stacksRoute);
app.use('/api/security', securityRoute);
app.use('/api/dns', dnsRoute);
app.use('/api/export', exportRoute);
app.use('/api/checkpoints', checkpointsRoute);
app.use('/api/registry', registryRoute);

app.get('/api/network', asyncHandler(async (_req, res) => {
    const topology = await bridge.network.topology();
    const isLive = await liveContainerFilter();
    topology.containers = topology.containers.filter(isLive).map(row => ({
        ...row, connected_to: row.connected_to.filter(isLive),
    }));
    res.json(topology);
}));

app.get('/api/commit', asyncHandler(async (_req, res) => {
    res.json(await bridge.commit.history());
}));

app.post('/api/commit', asyncHandler(async (req, res) => {
    const { id, name, tag, description = '' } = req.body || {};
    const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
    if (typeof id !== 'string' || !/^[0-9a-f]{8}$/.test(id) ||
        typeof name !== 'string' || !identifier.test(name) || name.length > 63 ||
        typeof tag !== 'string' || !identifier.test(tag) || tag.length > 31 ||
        typeof description !== 'string' || description.length > 1024) {
        return res.status(400).json({ error: 'Invalid container ID, image name, tag or description' });
    }
    res.status(201).json(await bridge.commit.create(id, name, tag, description));
}));

app.use((_req, res) => {
    res.status(404).json({ ok: false, error: 'Not found' });
});

app.use((err, _req, res, _next) => {
    const status = Number(err?.status || err?.statusCode) || 500;
    const message = err && err.message ? err.message : 'Unexpected server error';

    if (status >= 500) {
        console.error(err);
    }

    res.status(status).json({
        ok: false,
        error: message,
        details: err && err.details ? err.details : undefined,
    });
});

module.exports = app;

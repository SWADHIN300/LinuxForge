const express = require('express');
const { randomBytes } = require('node:crypto');
const { asyncHandler } = require('../lib/http');
const { owned, fail } = require('../lib/docker');

const router = express.Router({ mergeParams: true });
const sessions = new Map();

function dimensions({ cols = 80, rows = 24 } = {}) {
    if (![cols, rows].every(n => Number.isInteger(n) && n > 0 && n <= 1000)) {
        fail(400, 'Invalid terminal size.');
    }
    return { w: cols, h: rows };
}

function close(key) {
    const session = sessions.get(key);
    if (!session) return;
    sessions.delete(key);
    clearTimeout(session.timer);
    // Docker keeps the exec process alive after a disconnected PTY. Interrupt
    // foreground work, then send EOF at the shell prompt before detaching.
    if (!session.closed && session.stream.writable) {
        session.stream.write('\x03');
        setTimeout(() => {
            if (session.stream.writable) session.stream.write('\x04');
        }, 100).unref();
        setTimeout(() => session.stream.destroy(), 1000).unref();
    } else {
        session.stream.destroy();
    }
}

function touch(key, session) {
    clearTimeout(session.timer);
    session.timer = setTimeout(() => close(key), 60000);
    session.timer.unref();
}

router.post('/', asyncHandler(async (req, res) => {
    const size = dimensions(req.body);
    const { container, row } = await owned(req.params.id);
    if (!row.runtime_live) fail(409, 'Start the container first.');
    if (sessions.size >= 8) fail(429, 'Too many open terminals.');
    const exec = await container.exec({
        AttachStdin: true, AttachStdout: true, AttachStderr: true,
        Tty: true, Cmd: ['/bin/sh', '-i'], Env: ['TERM=xterm-256color'],
    });
    const stream = await exec.start({ hijack: true, stdin: true, Tty: true });
    const key = randomBytes(24).toString('hex');
    const session = { id: row.id, exec, stream, output: '', closed: false };
    sessions.set(key, session);
    touch(key, session);
    stream.setEncoding('utf8');
    stream.on('data', chunk => {
        session.output = (session.output + chunk).slice(-131072);
        session.wake?.();
    });
    const finish = () => {
        session.closed = true;
        session.wake?.();
    };
    stream.on('error', finish).on('end', finish).on('close', finish);
    try {
        await exec.resize(size);
        res.status(201).json({ session: key });
    } catch (error) {
        close(key);
        throw error;
    }
}));

router.use('/:session', (req, res, next) => {
    const session = sessions.get(req.params.session);
    if (!session || session.id !== req.params.id) {
        return res.status(404).json({ error: 'Terminal closed or expired.' });
    }
    res.locals.terminal = session;
    next();
});

router.post('/:session', asyncHandler(async (req, res) => {
    const session = res.locals.terminal;
    const { input = '', cols, rows } = req.body || {};
    if (typeof input !== 'string' || input.length > 8192) fail(400, 'Invalid input.');
    if (session.busy) fail(409, 'Terminal request already in progress.');
    session.busy = true;
    try {
        touch(req.params.session, session);
        if (!session.closed && (cols || rows)) await session.exec.resize(dimensions({ cols, rows }));
        if (!session.closed && input) session.stream.write(input);
        if (!session.closed && !session.output) {
            await new Promise(resolve => {
                const timer = setTimeout(resolve, 250);
                session.wake = () => { clearTimeout(timer); resolve(); };
            });
            session.wake = null;
        }
        res.json({ output: session.output, closed: session.closed });
        session.output = '';
        if (session.closed) close(req.params.session);
    } finally {
        session.busy = false;
    }
}));

router.delete('/:session', (req, res) => {
    close(req.params.session);
    res.json({ closed: true });
});

module.exports = router;

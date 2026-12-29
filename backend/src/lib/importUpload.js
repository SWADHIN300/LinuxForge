const fs = require('node:fs/promises');
const multer = require('multer');
const { ensureDir } = require('./data');
const { UPLOADS_DIR, asyncHandler, requireString, run, toSimulatorPath } = require('./http');

ensureDir(UPLOADS_DIR);
const upload = multer({ dest: UPLOADS_DIR });

module.exports = [upload.single('archive'), asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'archive is required' });
    try {
        const image = requireString(req.body && req.body.image, 'image');
        const result = await run(['import', toSimulatorPath(req.file.path), image, '--json']);
        res.status(201).json(result);
    } finally {
        await fs.unlink(req.file.path);
    }
})];

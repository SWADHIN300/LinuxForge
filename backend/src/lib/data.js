const fs = require('fs');
const { randomUUID } = require('crypto');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');

function ensureDir(targetPath) {
    fs.mkdirSync(targetPath, { recursive: true });
}

function dataPath(...segments) {
    ensureDir(DATA_DIR);
    return path.join(DATA_DIR, ...segments);
}

function readJson(fileName, fallback) {
    const target = dataPath(fileName);

    try {
        return JSON.parse(fs.readFileSync(target, 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') return fallback;
        throw error;
    }
}

function writeJson(fileName, value) {
    const target = dataPath(fileName);
    const serialized = JSON.stringify(value, null, 2);
    if (serialized === undefined) throw new TypeError('Value cannot be represented as JSON');
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
        fs.writeFileSync(temporary, `${serialized}\n`, { flag: 'wx' });
        fs.renameSync(temporary, target);
    } finally {
        fs.rmSync(temporary, { force: true });
    }
    return value;
}

module.exports = {
    DATA_DIR,
    dataPath,
    ensureDir,
    readJson,
    writeJson,
};

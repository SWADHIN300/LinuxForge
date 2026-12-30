const path = require('path');

const bridge = require(path.join(__dirname, '..', '..', '..', 'simulatorBridge'));

// Engine reports use either bare IDs or objects with id or container_id.
async function liveContainerFilter() {
    const ids = new Set((await bridge.commit.containers()).map(row => row.id));
    return row => ids.has(typeof row === 'string' ? row : row.container_id || row.id);
}

async function callOrNull(fn, fallback = null) {
    try {
        return await fn();
    } catch {
        return fallback;
    }
}

module.exports = {
    bridge,
    liveContainerFilter,
    callOrNull,
};

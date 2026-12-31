const path = require('node:path');
const fs = require('node:fs');
const env = path.resolve(__dirname, '../.env');
if (fs.existsSync(env)) process.loadEnvFile(env);
if (!/^[a-f0-9]{64}$/.test(process.env.LINUXFORGE_API_KEY || '')) {
    throw new Error('Run npm run setup in backend before starting LinuxForge.');
}
const app = require('./app');

const port = Number(process.env.PORT || 3001);

const server = app.listen(port, '127.0.0.1', () => {
    console.log(`mycontainer backend listening on ${port}`);
    require('./lib/docker').revokeOrphans().catch(error => {
        console.warn('Could not check for leftover public links:', error.message);
    });
});

for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, async () => {
        server.close();
        await require('./lib/sharing').stopAll();
        process.exit(0);
    });
}

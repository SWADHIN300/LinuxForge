const path = require('node:path');
const fs = require('node:fs');
const env = path.resolve(__dirname, '../.env');
if (fs.existsSync(env)) process.loadEnvFile(env);
if (!/^[a-f0-9]{64}$/.test(process.env.LINUXFORGE_API_KEY || '')) {
    throw new Error('Run npm run setup in backend before starting LinuxForge.');
}
const app = require('./app');

const port = Number(process.env.PORT || 3001);

app.listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log(`mycontainer backend listening on ${port}`);
});

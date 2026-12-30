// Pair the local servers without putting the credential in browser code or Git.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { parseEnv } = require('node:util');

const files = [path.join(__dirname, '.env'), path.resolve(__dirname, '../frontend/.env.local')];
const values = files.map(file => fs.existsSync(file)
    ? parseEnv(fs.readFileSync(file, 'utf8')).LINUXFORGE_API_KEY
    : undefined);
const key = values.find(Boolean) || randomBytes(32).toString('hex');
if (!/^[a-f0-9]{64}$/.test(key) || values.some(value => value !== undefined && value !== key)) {
    throw new Error('Check LINUXFORGE_API_KEY in both local env files. Expected matching 64-character lowercase hex values.');
}
files.forEach((file, index) => {
    if (!values[index]) fs.appendFileSync(file, `\nLINUXFORGE_API_KEY=${key}\n`, { mode: 0o600 });
});
console.log('Local dashboard and API paired. Restart both servers after setup.');

const { timingSafeEqual } = require('node:crypto');

function authenticate(req, res, next) {
    res.set('Cache-Control', 'no-store');
    const key = process.env.LINUXFORGE_API_KEY;
    if (!/^[a-f0-9]{64}$/.test(key || '')) {
        return res.status(503).json({ error: 'API key unavailable. Run npm run setup in backend.' });
    }
    const token = Buffer.from(req.get('x-linuxforge-key') || '');
    if (token.length !== key.length || !timingSafeEqual(token, Buffer.from(key))) {
        return res.status(401).json({ error: 'API authentication required.' });
    }
    next();
}

module.exports = authenticate;

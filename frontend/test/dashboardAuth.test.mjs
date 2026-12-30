import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { beforeEach, test } from 'node:test';
import { createSession, isTunnel, readSession, validLogin } from '../lib/dashboardAuth.mjs';

const login = 'Basic ' + Buffer.from('user:test-password').toString('base64');
const request = value => ({ cookies: { get: () => ({ value }) } });

beforeEach(() => {
  process.env.DASHBOARD_AUTH_SHA256 = createHash('sha256').update(login).digest('hex');
  process.env.LINUXFORGE_API_KEY = '1'.repeat(64);
  process.env.API_BASE_URL = 'http://localhost:3001';
});

test('the dashboard accepts only the configured credentials', () => {
  assert.equal(validLogin(login), true);
  assert.equal(validLogin(''), false);
  assert.equal(validLogin(login + 'x'), false);
  process.env.DASHBOARD_AUTH_SHA256 = 'invalid';
  assert.equal(validLogin(login), false);
});

test('ordinary sessions omit credentials and fail after tampering or rotation', async () => {
  const token = await createSession(login);
  const session = await readSession(request(token));
  assert.equal(session.authorization, undefined);
  assert.ok(session.exp > Date.now() / 1000);
  assert.equal(await readSession(request('x' + token)), null);
  process.env.DASHBOARD_AUTH_SHA256 = '2'.repeat(64);
  assert.equal(await readSession(request(token)), null);
});

test('only the configured HTTPS tunnel can reuse the verified login', async () => {
  process.env.API_BASE_URL = 'http://example.ngrok-free.dev';
  assert.equal(isTunnel(), false);
  process.env.API_BASE_URL = 'https://example.ngrok-free.dev';
  const token = await createSession(login);
  assert.equal((await readSession(request(token))).authorization, login);
  process.env.API_BASE_URL = 'https://other.ngrok-free.dev';
  assert.equal(await readSession(request(token)), null);
});

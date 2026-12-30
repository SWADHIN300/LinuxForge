import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { EncryptJWT, jwtDecrypt } from 'jose';

export const sessionCookie = 'lf-session';

export function isTunnel() {
  if (!process.env.API_BASE_URL) return false;
  const url = new URL(process.env.API_BASE_URL);
  return url.protocol === 'https:' && url.hostname.endsWith('.ngrok-free.dev');
}

export function validLogin(authorization) {
  const expected = process.env.DASHBOARD_AUTH_SHA256;
  if (!authorization || !/^[a-f0-9]{64}$/i.test(expected || '')) return false;
  const digest = createHash('sha256').update(authorization).digest();
  return timingSafeEqual(digest, Buffer.from(expected, 'hex'));
}

function sessionKey() {
  // Bind sessions to this dashboard and invalidate them on credential rotation.
  return createHmac('sha256', process.env.DASHBOARD_AUTH_SHA256)
    .update('LinuxForge session v1')
    .update(process.env.LINUXFORGE_API_KEY || '')
    .update(process.env.API_BASE_URL || '')
    .digest();
}

export async function createSession(authorization) {
  // Only the protected tunnel needs the original Basic header on later requests.
  const claims = isTunnel() ? { authorization } : {};
  return new EncryptJWT(claims)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setExpirationTime('8h')
    .encrypt(sessionKey());
}

export async function readSession(request) {
  const token = request.cookies.get(sessionCookie)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtDecrypt(token, sessionKey(), {
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
      requiredClaims: ['exp'],
    });
    return payload;
  } catch {
    return null;
  }
}

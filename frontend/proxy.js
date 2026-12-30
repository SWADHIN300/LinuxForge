import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

export function proxy(request) {
  const expected = process.env.DASHBOARD_AUTH_SHA256;
  if (expected) {
    // Challenge on page load so the browser also authenticates same-origin API calls.
    const authorization = request.headers.get('authorization') || '';
    const digest = createHash('sha256').update(authorization).digest();
    const configured = Buffer.from(expected, 'hex');
    if (configured.length !== digest.length || !timingSafeEqual(digest, configured)) {
      return new Response('Sign in to LinuxForge.', {
        status: 401,
        headers: {
          'WWW-Authenticate': 'Basic realm="LinuxForge"',
          'Cache-Control': 'private, no-store',
        },
      });
    }
  }

  const backend = process.env.API_BASE_URL;
  const isBackendRequest = /^\/(api|exports)(\/|$)/.test(request.nextUrl.pathname);
  if (isBackendRequest) {
    const host = request.headers.get('host') || '';
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
    if (!expected && (process.env.VERCEL || !local)) {
      return new Response('Dashboard sign-in required.', { status: 403 });
    }
    const origin = request.headers.get('origin');
    if ((origin && origin !== `${request.nextUrl.protocol}//${host}`) ||
        request.headers.get('sec-fetch-site') === 'cross-site') {
      return new Response('Cross-origin request denied.', { status: 403 });
    }
    const headers = new Headers(request.headers);
    // The existing ngrok traffic policy also checks the dashboard login.
    // Forward it only after verification and only to that HTTPS tunnel.
    const destination = backend ? new URL(backend) : null;
    const tunnel = destination?.protocol === 'https:' &&
      destination.hostname.endsWith('.ngrok-free.dev');
    if (!expected || !tunnel) headers.delete('authorization');
    headers.delete('cookie');
    headers.delete('x-linuxforge-key');
    const key = process.env.LINUXFORGE_API_KEY;
    if (key) headers.set('x-linuxforge-key', key);
    if (tunnel) {
      headers.set('ngrok-skip-browser-warning', '1');
    }
    return NextResponse.next({ request: { headers } });
  }

  return NextResponse.next();
}

export const config = {
  matcher: '/((?!_next/static|_next/image|favicon.ico).*)',
};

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

    const origin = request.headers.get('origin');
    if (!['GET', 'HEAD'].includes(request.method) && origin && origin !== request.nextUrl.origin) {
      return new Response('Cross-origin request denied.', { status: 403 });
    }
  }

  const backend = process.env.API_BASE_URL;
  const isBackendRequest = /^\/(api|exports)(\/|$)/.test(request.nextUrl.pathname);
  if (isBackendRequest && backend && new URL(backend).hostname.endsWith('.ngrok-free.dev')) {
    const headers = new Headers(request.headers);
    headers.set('ngrok-skip-browser-warning', '1');
    return NextResponse.next({ request: { headers } });
  }

  return NextResponse.next();
}

export const config = {
  matcher: '/((?!_next/static|_next/image|favicon.ico).*)',
};

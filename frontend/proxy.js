import { NextResponse } from 'next/server';
import { isTunnel, readSession, validLogin } from './lib/dashboardAuth.mjs';

export async function proxy(request) {
  const expected = process.env.DASHBOARD_AUTH_SHA256;
  const { pathname, search } = request.nextUrl;
  const isBackendRequest = /^\/(api|exports)(\/|$)/.test(pathname);
  if (pathname === '/session') return NextResponse.next();
  if (pathname === '/login') {
    if (!expected) return NextResponse.redirect(new URL('/', request.url));
    const response = NextResponse.next();
    response.headers.set('Permissions-Policy', 'publickey-credentials-get=(), publickey-credentials-create=()');
    response.headers.set('Content-Security-Policy', "frame-ancestors 'none'; form-action 'self'");
    return response;
  }

  let authorization;
  if (expected) {
    const session = await readSession(request);
    // Keep explicit API credentials working without triggering a browser dialog.
    const header = isBackendRequest && request.headers.get('authorization');
    if (session) {
      authorization = session.authorization;
    } else if (validLogin(header)) {
      authorization = header;
    } else if (isBackendRequest || request.method !== 'GET') {
      return NextResponse.json({ error: 'Sign in to LinuxForge.' }, {
        status: 401, headers: { 'Cache-Control': 'private, no-store' },
      });
    } else {
      const login = new URL('/login', request.url);
      if (pathname !== '/' || search) login.searchParams.set('next', pathname + search);
      return NextResponse.redirect(login);
    }
  }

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
    headers.delete('authorization');
    headers.delete('cookie');
    headers.delete('x-linuxforge-key');
    const key = process.env.LINUXFORGE_API_KEY;
    if (key) headers.set('x-linuxforge-key', key);
    if (isTunnel()) {
      if (authorization) headers.set('authorization', authorization);
      headers.set('ngrok-skip-browser-warning', '1');
    }
    return NextResponse.next({ request: { headers } });
  }

  return NextResponse.next();
}

export const config = {
  matcher: '/((?!_next/static|_next/image|favicon.ico).*)',
};

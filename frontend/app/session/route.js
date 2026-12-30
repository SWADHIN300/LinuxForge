import { NextResponse } from 'next/server';
import { createSession, sessionCookie, validLogin } from '@/lib/dashboardAuth.mjs';

export async function POST(request) {
  if (!process.env.DASHBOARD_AUTH_SHA256) {
    return NextResponse.redirect(new URL('/', request.url), 303);
  }
  const host = request.headers.get('host');
  const origin = request.headers.get('origin');
  if (origin !== `${request.nextUrl.protocol}//${host}` ||
      request.headers.get('sec-fetch-site') === 'cross-site') {
    return new Response('Cross-origin request denied.', { status: 403 });
  }
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return new Response(null, { status: 415 });
  }

  const form = await request.formData();
  // Next.js can normalize loopback addresses to localhost. Keep the cookie
  // and redirect on the exact origin the browser used for the form.
  const login = new URL('/login', origin);
  if (form.get('action') === 'logout') {
    const response = NextResponse.redirect(login, 303);
    response.cookies.delete(sessionCookie);
    return response;
  }

  const next = form.get('next');
  const target = new URL(/^\/(?!\/)[a-z0-9/-]*(\?.*)?$/i.test(next) ? next : '/', origin);
  const username = form.get('username');
  const password = form.get('password');
  const authorization = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
  if (!username || username.includes(':') || !password || !validLogin(authorization)) {
    login.searchParams.set('error', 'invalid');
    login.searchParams.set('next', target.pathname + target.search);
    return NextResponse.redirect(login, 303);
  }

  const response = NextResponse.redirect(target, 303);
  response.cookies.set(sessionCookie, await createSession(authorization), {
    httpOnly: true,
    sameSite: 'lax',
    secure: request.nextUrl.protocol === 'https:',
    path: '/',
  });
  return response;
}

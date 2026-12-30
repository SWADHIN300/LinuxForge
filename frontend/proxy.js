import { NextResponse } from 'next/server';

export function proxy(request) {
  const host = request.headers.get('host') || '';
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  if (process.env.VERCEL || process.env.NEXT_PUBLIC_PRACTICE === 'true' || !local) {
    return new Response(null, { status: 404 });
  }

  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if ((origin && origin !== request.nextUrl.protocol + '//' + host) ||
      (site && site !== 'same-origin' && site !== 'none')) {
    return new Response('Cross-origin request denied.', { status: 403 });
  }
  const headers = new Headers(request.headers);
  headers.delete('authorization');
  headers.delete('cookie');
  headers.delete('x-linuxforge-key');
  const key = process.env.LINUXFORGE_API_KEY;
  if (key) headers.set('x-linuxforge-key', key);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ['/api/:path*', '/exports/:path*'],
};

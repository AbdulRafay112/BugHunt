import { NextResponse } from 'next/server';

const DEFAULT_BACKEND_URL = 'http://192.168.0.110:3081/api';
const adminReads = /^admin\/(?:me|rounds\/current|teams|activity|overview|judge-errors)$/;
const adminWrites = /^admin\/(?:login|logout|announcements|rounds\/[12]\/(?:start|pause|resume|extend|end)|rounds\/2\/extend-break|teams\/[1-9]\d*\/(?:replace-code|release-session))$/;
const loopbackHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

function organizerOrigin(request) {
  const host = request.headers.get('host');
  return process.env.ORGANIZER_ORIGIN || (loopbackHost.test(host ?? '') ? `http://${host}` : null);
}

async function proxyRequest(request, context) {
  const backendUrl = (process.env.BACKEND_URL || DEFAULT_BACKEND_URL).replace(/\/$/, '');
  const { path = [] } = await context.params;
  const method = request.method.toUpperCase();
  const subPath = path.join('/');
  const admin = path[0]?.toLowerCase() === 'admin';
  if (!path.every(segment => /^[A-Za-z0-9_-]+$/.test(segment)) ||
      (admin && !((method === 'GET' && adminReads.test(subPath)) || (method === 'POST' && adminWrites.test(subPath))))) {
    return NextResponse.json({ error: { code: 'not_found', message: 'Route not found.' } }, { status: 404 });
  }
  const url = new URL(request.url);
  const allowedOrigin = admin && organizerOrigin(request);
  if (admin && method === 'POST' &&
      (!allowedOrigin || request.headers.get('origin') !== allowedOrigin ||
       request.headers.get('x-bughunt-admin') !== '1')) {
    return NextResponse.json({ error: { code: 'forbidden', message: 'Same-origin organizer request required.' } }, { status: 403 });
  }
  const targetUrl = `${backendUrl}/${subPath}${url.search}`;

  const headers = new Headers();
  const accept = request.headers.get('accept');
  if (accept) headers.set('accept', accept);
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const authorization = request.headers.get('authorization');
  if (authorization && !admin) headers.set('authorization', authorization);
  const cookie = request.headers.get('cookie');
  if (cookie && admin) headers.set('cookie', cookie);
  if (admin && method === 'POST') headers.set('x-bughunt-admin', '1');

  const hasBody = !['GET', 'HEAD'].includes(method);
  const body = hasBody ? await request.text() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body: hasBody && body ? body : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });

    const resHeaders = new Headers();
    const resType = upstream.headers.get('content-type');
    if (resType) resHeaders.set('content-type', resType);
    if (admin) {
      resHeaders.set('cache-control', 'no-store');
      for (const value of upstream.headers.getSetCookie()) resHeaders.append('set-cookie', value);
    }
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) resHeaders.set('retry-after', retryAfter);
    if (upstream.status === 204) return new NextResponse(null, { status: 204, headers: resHeaders });

    const payload = await upstream.arrayBuffer();
    return new NextResponse(payload, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: 'upstream_unreachable',
          message:
            'Unable to reach the Bug Hunt API.',
        },
      },
      { status: 502 }
    );
  }
}

export async function GET(request, context) {
  return proxyRequest(request, context);
}

export async function POST(request, context) {
  return proxyRequest(request, context);
}

export async function PUT(request, context) {
  return proxyRequest(request, context);
}

export async function PATCH(request, context) {
  return proxyRequest(request, context);
}

export async function DELETE(request, context) {
  return proxyRequest(request, context);
}

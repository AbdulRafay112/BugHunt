import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';

const DEFAULT_BACKEND_URL = 'http://192.168.0.110:3081/api';
const adminReads = /^admin\/(?:me|rounds\/current|teams|activity|overview|judge-errors)$/;
const adminWrites = /^admin\/(?:login|logout|announcements|judge-errors\/retry|rounds\/[12]\/(?:start|pause|resume|extend|end)|rounds\/2\/extend-break|teams\/[1-9]\d*\/(?:replace-code|release-session|disqualify|restore))$/;
const loopbackHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;
const organizerCookie = 'bughunt_organizer';
const teamCookie = 'bughunt_team';
const validToken = /^[A-Za-z0-9_-]{43}$/;
const sessionKey = token => createHash('sha256').update(`browser-session:${token}`).digest('base64url');

function organizerOrigin(request) {
  const host = request.headers.get('host');
  return process.env.ORGANIZER_ORIGIN || (loopbackHost.test(host ?? '') ? `http://${host}` : null);
}

async function proxyRequest(request, context) {
  const backendUrl = (process.env.BACKEND_URL || DEFAULT_BACKEND_URL).replace(/\/$/, '');
  const { path = [] } = await context.params;
  const method = request.method.toUpperCase();
  const subPath = path.join('/');
  const authPath = subPath.toLowerCase();
  const admin = path[0]?.toLowerCase() === 'admin';
  if (!path.every(segment => /^[A-Za-z0-9_-]+$/.test(segment)) ||
      (admin && !((method === 'GET' && adminReads.test(subPath)) || (method === 'POST' && adminWrites.test(subPath))))) {
    return NextResponse.json({ error: { code: 'not_found', message: 'Route not found.' } }, { status: 404 });
  }
  const url = new URL(request.url);
  const allowedOrigin = admin && organizerOrigin(request);
  const host = request.headers.get('host');
  const port = loopbackHost.test(host ?? '') && host.match(/:(\d{1,5})$/)?.[1];
  // Browsers share cookies between ports on the same host. Keep local rehearsal sessions separate.
  const browserCookie = port ? `${organizerCookie}_${port}` : organizerCookie;
  const playerCookie = port ? `${teamCookie}_${port}` : teamCookie;
  const playerToken = admin ? null : request.cookies.get(playerCookie)?.value;
  const hasPlayerCookie = validToken.test(playerToken ?? '');
  const playerOrigin = process.env.TEAM_ORIGIN || (host && `${loopbackHost.test(host) ? 'http' : 'https'}://${host}`);
  const isWrite = !['GET', 'HEAD'].includes(method);
  if (authPath === 'auth/login' && method !== 'POST') {
    return NextResponse.json({ error: { code: 'method_not_allowed', message: 'Use POST to sign in.' } },
      { status: 405, headers: { Allow: 'POST' } });
  }
  if (!admin && isWrite && (!playerOrigin || request.headers.get('origin') !== playerOrigin)) {
    return NextResponse.json({ error: { code: 'forbidden', message: 'Open the team site to continue.' } }, { status: 403 });
  }
  const expectedSession = request.headers.get('x-bughunt-team-session');
  if (!admin && expectedSession && (!hasPlayerCookie || sessionKey(playerToken) !== expectedSession)) {
    return NextResponse.json({ error: { code: 'unauthorized', message: 'Your team session has changed.' } }, { status: 401 });
  }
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
  if (hasPlayerCookie) headers.set('authorization', `Bearer ${playerToken}`);
  else if (authorization && authPath === 'auth/logout') headers.set('authorization', authorization);
  if (admin) {
    const session = request.cookies.get(browserCookie);
    if (/^[A-Za-z0-9_-]{43}$/.test(session?.value ?? '')) {
      headers.set('cookie', `${organizerCookie}=${session.value}`);
    }
  }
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
      for (const value of upstream.headers.getSetCookie()) {
        const prefix = `${organizerCookie}=`;
        resHeaders.append('set-cookie', value.startsWith(prefix)
          ? `${browserCookie}=${value.slice(prefix.length)}` : value);
      }
    }
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) resHeaders.set('retry-after', retryAfter);
    const allow = upstream.headers.get('allow');
    if (allow) resHeaders.set('allow', allow);
    if (!admin && (hasPlayerCookie || authPath.startsWith('auth/'))) resHeaders.set('cache-control', 'no-store');
    if (authPath === 'auth/login' && upstream.ok) {
      const { token, team } = await upstream.json();
      if (!validToken.test(token ?? '')) throw new Error('Missing team session');
      const response = NextResponse.json({ team, sessionKey: sessionKey(token) }, { headers: resHeaders });
      response.cookies.set(playerCookie, token, {
        path: '/api', httpOnly: true, sameSite: 'strict', secure: !loopbackHost.test(host ?? ''), maxAge: 12 * 60 * 60,
      });
      return response;
    }
    if (authPath === 'auth/me' && method === 'GET' && upstream.ok && hasPlayerCookie) {
      return NextResponse.json({ team: await upstream.json(), sessionKey: sessionKey(playerToken) }, { headers: resHeaders });
    }
    if (upstream.status === 204) {
      const response = new NextResponse(null, { status: 204, headers: resHeaders });
      if (authPath === 'auth/logout') response.cookies.set(playerCookie, '', {
        path: '/api', httpOnly: true, sameSite: 'strict', secure: !loopbackHost.test(host ?? ''), maxAge: 0,
      });
      return response;
    }

    const payload = method === 'HEAD' ? null : await upstream.arrayBuffer();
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

export async function HEAD(request, context) {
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

export async function OPTIONS(request, context) {
  return proxyRequest(request, context);
}

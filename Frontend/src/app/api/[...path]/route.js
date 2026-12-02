import { NextResponse } from 'next/server';

const DEFAULT_BACKEND_URL = 'http://192.168.0.110:3081/api';

async function proxyRequest(request, context) {
  const backendUrl = (process.env.BACKEND_URL || DEFAULT_BACKEND_URL).replace(/\/$/, '');
  const { path = [] } = await context.params;
  const subPath = Array.isArray(path) ? path.join('/') : String(path || '');
  const url = new URL(request.url);
  const targetUrl = `${backendUrl}/${subPath}${url.search}`;

  const headers = new Headers();
  const accept = request.headers.get('accept');
  if (accept) headers.set('accept', accept);
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const authorization = request.headers.get('authorization');
  if (authorization) headers.set('authorization', authorization);
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);

  if (subPath.startsWith('admin') && process.env.ROUND_ADMIN_KEY) {
    headers.set('x-admin-key', process.env.ROUND_ADMIN_KEY);
    headers.set('authorization', `Bearer ${process.env.ROUND_ADMIN_KEY}`);
  }

  const method = request.method.toUpperCase();
  const hasBody = !['GET', 'HEAD'].includes(method);
  const body = hasBody ? await request.text() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body: hasBody && body ? body : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });

    if (upstream.status === 204) {
      return new NextResponse(null, { status: 204 });
    }

    const resHeaders = new Headers();
    const resType = upstream.headers.get('content-type');
    if (resType) resHeaders.set('content-type', resType);
    const setCookie = upstream.headers.get('set-cookie');
    if (setCookie) resHeaders.set('set-cookie', setCookie);

    const payload = await upstream.arrayBuffer();
    return new NextResponse(payload, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: {
          code: 'upstream_unreachable',
          message:
            err?.message ||
            `Unable to reach backend API at ${backendUrl}. Ensure the backend is running or update BACKEND_URL.`,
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

const accountOrigin = 'https://warningsignslive.netlify.app';
const sessionCookies = new Set(['nf_jwt', 'nf_refresh']);

function errorResponse(error, status, headers = {}) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export async function bridgeAccount(request, path) {
  const allowed = path.endsWith('/account-data') ? ['GET', 'PUT'] : ['GET', 'POST'];
  if (!allowed.includes(request.method)) {
    return errorResponse('Método não permitido.', 405, { Allow: allowed.join(', ') });
  }
  const isWrite = request.method !== 'GET';
  if (isWrite && request.headers.get('Origin') !== new URL(request.url).origin) {
    return errorResponse('Origem da solicitação inválida.', 403);
  }

  const headers = new Headers({
    Accept: 'application/json',
    'User-Agent': 'Warning-Signs-Cloudflare/1.0',
  });
  const cookies = (request.headers.get('Cookie') || '').split(';')
    .map(cookie => cookie.trim()).filter(cookie => sessionCookies.has(cookie.split('=', 1)[0]));
  if (cookies.length) headers.set('Cookie', cookies.join('; '));
  if (isWrite) {
    if (request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return errorResponse('O corpo da solicitação deve ser JSON.', 415);
    }
    headers.set('Origin', accountOrigin);
    headers.set('Content-Type', 'application/json');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(accountOrigin + path, {
      method: request.method, headers, body: isWrite ? request.body : undefined,
      redirect: 'manual', signal: controller.signal,
    });
    if (!upstream.headers.get('Content-Type')?.includes('application/json')) {
      return errorResponse('O serviço de contas está indisponível.', 502);
    }
    const data = await upstream.json();
    const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
    for (const cookie of upstream.headers.getSetCookie()) {
      const [pair, ...attributes] = cookie.split(';');
      if (!sessionCookies.has(pair.split('=', 1)[0])) continue;
      // Scope the session to this hostname and keep it inaccessible to scripts.
      const kept = attributes.filter(attribute => !/^\s*(?:domain|secure|httponly)\s*(?:=|$)/i.test(attribute));
      responseHeaders.append('Set-Cookie', [pair, ...kept, ' Secure', ' HttpOnly'].join(';'));
    }
    return Response.json(data, { status: upstream.status, headers: responseHeaders });
  } catch {
    return errorResponse('O serviço de contas está indisponível.', 502);
  } finally {
    clearTimeout(timer);
  }
}

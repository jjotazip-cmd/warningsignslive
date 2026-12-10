const roomPattern = /^(sala|grupo):[a-z0-9]{3,12}:(geral|cinema|jogos)$/;
const mediaRoomPattern = /^ws-[a-f0-9-]{36}$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const json = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store' },
});

function cloudUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'wss:' && url.hostname.endsWith('.livekit.cloud') &&
      !url.port && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/'
      ? url.origin : null;
  } catch { return null; }
}
function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function encodeJson(value) { return encode(encoder.encode(JSON.stringify(value))); }
function decode(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}
function signingKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' },
    false, ['sign', 'verify']);
}
async function sign(key, input) {
  return encode(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(input))));
}
async function watchTicket(secret, room, mediaRoom) {
  const key = await signingKey('warning-signs-livekit-watch:' + secret);
  const payload = encodeJson({ room, mediaRoom, exp: Date.now() + 8 * 3600000 });
  return payload + '.' + await sign(key, payload);
}
async function readWatchTicket(secret, ticket, room) {
  if (typeof ticket !== 'string' || ticket.length > 1800) return null;
  try {
    const [payload, signature, extra] = ticket.split('.');
    if (!payload || !signature || extra !== undefined) return null;
    const key = await signingKey('warning-signs-livekit-watch:' + secret);
    if (!await crypto.subtle.verify('HMAC', key, decode(signature), encoder.encode(payload))) return null;
    const data = JSON.parse(decoder.decode(decode(payload)));
    return data.room === room && data.exp > Date.now() && mediaRoomPattern.test(data.mediaRoom)
      ? data.mediaRoom : null;
  } catch { return null; }
}
async function accessToken(env, mediaRoom, publish) {
  const now = Math.floor(Date.now() / 1000);
  const input = encodeJson({ typ: 'JWT', alg: 'HS256' }) + '.' + encodeJson({
    iss: env.LIVEKIT_API_KEY, sub: crypto.randomUUID(), nbf: now - 5, exp: now + 300,
    video: {
      room: mediaRoom, roomJoin: true, canPublish: publish, canSubscribe: !publish, canPublishData: false,
      ...(publish ? { canPublishSources: ['screen_share', 'screen_share_audio'] } : {}),
    },
  });
  return input + '.' + await sign(await signingKey(env.LIVEKIT_API_SECRET), input);
}
export async function serveLiveKitMedia(request, env) {
  const url = cloudUrl(env.LIVEKIT_URL);
  const enabled = env.ENABLE_LIVEKIT === '1' && !!(url && env.LIVEKIT_API_KEY &&
    env.LIVEKIT_API_SECRET && env.LIVEKIT_LIMIT);
  if (request.method === 'GET') return json({ enabled });
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);
  if (!enabled) return json({ error: 'Servidor de vídeo indisponível.' }, 503);
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    return json({ error: 'Origem da solicitação inválida.' }, 403);
  }
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!(await env.LIVEKIT_LIMIT.limit({ key: ip })).success) {
    return json({ error: 'Muitas tentativas. Aguarde e tente novamente.' }, 429);
  }
  if (Number(request.headers.get('Content-Length')) > 3000) return json({ error: 'Solicitação muito grande.' }, 413);
  let data;
  try {
    const text = await request.text();
    if (text.length > 3000) return json({ error: 'Solicitação muito grande.' }, 413);
    data = JSON.parse(text);
  } catch { return json({ error: 'Solicitação inválida.' }, 400); }
  const { room, action, ticket } = data || {};
  if (typeof room !== 'string' || !roomPattern.test(room)) return json({ error: 'Sala inválida.' }, 400);

  if (action === 'publish') {
    const mediaRoom = 'ws-' + crypto.randomUUID();
    return json({
      url, token: await accessToken(env, mediaRoom, true),
      ticket: await watchTicket(env.LIVEKIT_API_SECRET, room, mediaRoom),
    });
  }
  if (action === 'watch') {
    const mediaRoom = await readWatchTicket(env.LIVEKIT_API_SECRET, ticket, room);
    if (!mediaRoom) return json({ error: 'Transmissão inválida.' }, 403);
    return json({ url, token: await accessToken(env, mediaRoom, false) });
  }
  return json({ error: 'Operação desconhecida.' }, 400);
}

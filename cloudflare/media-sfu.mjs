const endpoint = 'https://rtc.live.cloudflare.com/v1/apps/';
const roomPattern = /^(sala|grupo):[a-z0-9]{3,12}:(geral|cinema|jogos)$/;
const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const publicationTracks = new Set(['screen-video', 'screen-audio']);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const json = (data, status = 200) => Response.json(data, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decode(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}
async function sign(key, data) {
  const payload = encode(encoder.encode(JSON.stringify({ ...data, exp: Date.now() + 6 * 3600000 })));
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return payload + '.' + encode(new Uint8Array(signature));
}
async function verify(key, token, scope, room) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  try {
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra !== undefined ||
        !await crypto.subtle.verify('HMAC', key, decode(signature), encoder.encode(payload))) return null;
    const data = JSON.parse(decoder.decode(decode(payload)));
    return data.scope === scope && data.room === room && data.exp > Date.now() &&
      idPattern.test(data.session || '') ? data : null;
  } catch { return null; }
}
function description(value, type) {
  return value?.type === type && typeof value.sdp === 'string' &&
    value.sdp.length <= 35000 && value.sdp.startsWith('v=0') ? { type, sdp: value.sdp } : null;
}
function localTracks(value) {
  if (!Array.isArray(value) || !value.length || value.length > 2) return null;
  const names = new Set();
  const mids = new Set();
  for (const track of value) {
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(track?.mid || '') ||
        !publicationTracks.has(track.name) || names.has(track.name) || mids.has(track.mid)) return null;
    names.add(track.name); mids.add(track.mid);
  }
  return names.has('screen-video') ? value.map(({ mid, name }) => ({
    location: 'local', mid, trackName: name,
  })) : null;
}
async function callSfu(env, path, method, body) {
  const response = await fetch(endpoint + env.REALTIME_SFU_APP_ID + path, {
    method, redirect: 'manual', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + env.REALTIME_SFU_APP_SECRET, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok || result.errorCode) throw new Error('SFU request failed');
  return result;
}
export async function serveRoomMedia(request, env) {
  const enabled = env.ENABLE_REALTIME_SFU === '1' &&
    idPattern.test(env.REALTIME_SFU_APP_ID || '') && !!env.REALTIME_SFU_APP_SECRET && !!env.MEDIA_LIMIT;
  if (request.method === 'GET') return json({ enabled });
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);
  if (!enabled) return json({ error: 'Servidor de vídeo indisponível.' }, 503);
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    return json({ error: 'Origem da solicitação inválida.' }, 403);
  }
  if (!(await env.MEDIA_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' })).success) {
    return json({ error: 'Muitas tentativas. Aguarde e tente novamente.' }, 429);
  }
  if (Number(request.headers.get('Content-Length')) > 60000) return json({ error: 'Solicitação muito grande.' }, 413);
  let body;
  try {
    const text = await request.text();
    if (text.length > 60000) return json({ error: 'Solicitação muito grande.' }, 413);
    body = JSON.parse(text);
  } catch { return json({ error: 'Solicitação inválida.' }, 400); }
  const { room, action } = body || {};
  if (typeof room !== 'string' || !roomPattern.test(room)) return json({ error: 'Sala inválida.' }, 400);

  try {
    const key = await crypto.subtle.importKey('raw',
      encoder.encode('warning-signs-media:' + env.REALTIME_SFU_APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    if (action === 'session') {
      const result = await callSfu(env, '/sessions/new', 'POST');
      if (!idPattern.test(result.sessionId || '')) throw new Error('Invalid SFU session');
      return json({ session: await sign(key, { scope: 'session', room, session: result.sessionId }) });
    }

    const own = await verify(key, body.session, 'session', room);
    if (!own) return json({ error: 'Sessão de vídeo inválida.' }, 403);
    const path = '/sessions/' + own.session;
    if (action === 'publish') {
      const tracks = localTracks(body.tracks);
      const offer = description(body.description, 'offer');
      if (!tracks || !offer) return json({ error: 'A transmissão precisa de uma faixa de vídeo.' }, 400);
      const result = await callSfu(env, path + '/tracks/new', 'POST', { sessionDescription: offer, tracks });
      const answer = description(result.sessionDescription, 'answer');
      const published = tracks.map(t => t.trackName).filter(name =>
        result.tracks?.some(track => track.trackName === name && !track.errorCode));
      if (!answer || !published.includes('screen-video')) throw new Error('No published video');
      return json({ description: answer, publication: await sign(key, { scope: 'publication', room,
        session: own.session, tracks: published }) });
    }
    if (action === 'subscribe') {
      const remote = await verify(key, body.publication, 'publication', room);
      if (!remote || remote.session === own.session) return json({ error: 'Transmissão inválida.' }, 403);
      const tracks = remote.tracks.filter(name => publicationTracks.has(name)).map(trackName => ({
        location: 'remote', sessionId: remote.session, trackName,
      }));
      const result = await callSfu(env, path + '/tracks/new', 'POST', { tracks });
      const offer = description(result.sessionDescription, 'offer');
      if (!offer || !result.tracks?.some(track => track.trackName === 'screen-video' && !track.errorCode)) {
        throw new Error('No subscribed video');
      }
      return json({ description: offer });
    }
    if (action === 'answer') {
      const answer = description(body.description, 'answer');
      if (!answer) return json({ error: 'Resposta de conexão inválida.' }, 400);
      await callSfu(env, path + '/renegotiate', 'PUT', { sessionDescription: answer });
      return json({ connected: true });
    }
    return json({ error: 'Operação desconhecida.' }, 400);
  } catch {
    return json({ error: 'O servidor de vídeo não concluiu a conexão.' }, 502);
  }
}

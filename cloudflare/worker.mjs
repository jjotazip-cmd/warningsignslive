const functions = '/.netlify/functions/';
const previewTurnEndpoint = 'https://warningsignslive.netlify.app/.netlify/functions/turn-credentials';

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

async function turnCredentials(env) {
  const { METERED_APP_NAME, METERED_API_KEY } = env;
  let upstream = new URL(previewTurnEndpoint);
  if (METERED_APP_NAME || METERED_API_KEY) {
    if (!METERED_API_KEY || !/^[a-z0-9-]+$/i.test(METERED_APP_NAME ?? '')) {
      return json({ error: 'Configuração TURN incompleta.' }, 503);
    }
    upstream = new URL(`https://${METERED_APP_NAME}.metered.live/api/v1/turn/credentials`);
    upstream.searchParams.set('apiKey', METERED_API_KEY);
  }

  try {
    const response = await fetch(upstream, { redirect: 'error', signal: AbortSignal.timeout(5500) });
    if (!response.ok) return json({ error: 'O serviço TURN não respondeu.' }, 502);
    const servers = await response.json();
    if (!Array.isArray(servers) || !servers.length) {
      return json({ error: 'O serviço TURN enviou uma resposta inválida.' }, 502);
    }
    return json(servers);
  } catch {
    return json({ error: 'Falha ao consultar o serviço TURN.' }, 502);
  }
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === functions + 'turn-credentials') {
      if (request.method !== 'GET') return json({ error: 'Método não permitido.' }, 405, { Allow: 'GET' });
      return turnCredentials(env);
    }
    if (path === functions + 'account' || path === functions + 'account-data') {
      return json({ error: 'A prévia da Cloudflare funciona com acesso de convidado.' }, 501);
    }
    return env.ASSETS.fetch(request);
  },
};

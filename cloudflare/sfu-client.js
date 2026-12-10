let sfuAvailable = false, sfuWatchMode = false, sfuPublication = null;
const sfuEndpoint = '/api/room-media';
const sfuRoom = room => [room.kind, room.code, room.channel || 'geral'].join(':');

fetch(sfuEndpoint, { cache: 'no-store' }).then(response => response.ok ? response.json() : null)
  .then(config => {
    sfuAvailable = config?.enabled === true && typeof RTCPeerConnection === 'function';
    if (sfuAvailable && space) bcast();
  }).catch(() => {});

async function sfuRequest(room, action, fields = {}) {
  const response = await fetch(sfuEndpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ action, room: sfuRoom(room), ...fields }),
  });
  if (!response.ok) throw new Error('O servidor de vídeo recusou a conexão.');
  return response.json();
}
async function sfuConfiguration() {
  const relay = await loadRoomRelayConfig();
  return {
    iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }, ...(relay?.iceServers ?? [])],
    bundlePolicy: 'max-bundle',
  };
}
async function gatheredSfuDescription(pc) {
  if (pc.iceGatheringState !== 'complete') {
    await new Promise(resolve => {
      function done() {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', changed);
        resolve();
      }
      function changed() { if (pc.iceGatheringState === 'complete') done(); }
      const timer = setTimeout(done, 4200);
      pc.addEventListener('icegatheringstatechange', changed);
      changed();
    });
  }
  const { type, sdp } = pc.localDescription;
  return { type, sdp };
}
function stopSfuPublication() {
  sfuPublication?.pc?.close();
  sfuPublication = null;
}
async function createSfuPublication(record) {
  const { room, stream } = record;
  const [config, { session }] = await Promise.all([sfuConfiguration(), sfuRequest(room, 'session')]);
  if (sfuPublication !== record) throw new Error('Transmissão encerrada.');
  const pc = record.pc = new RTCPeerConnection(config);
  const transceivers = stream.getTracks().filter(track => track.readyState === 'live')
    .map(track => ({ track, transceiver: pc.addTransceiver(track, { direction: 'sendonly', streams: [stream] }) }));
  await pc.setLocalDescription(await pc.createOffer());
  const description = await gatheredSfuDescription(pc);
  if (sfuPublication !== record) throw new Error('Transmissão encerrada.');
  const tracks = transceivers.map(({ track, transceiver }) => ({
    mid: transceiver.mid, name: track.kind === 'video' ? 'screen-video' : 'screen-audio',
  }));
  const result = await sfuRequest(room, 'publish', { session, description, tracks });
  if (sfuPublication !== record) throw new Error('Transmissão encerrada.');
  await pc.setRemoteDescription(result.description);
  return result.publication;
}
async function sendSfuPublication(id, requestId) {
  if (!sfuAvailable || !sharing || !myStream || !space || typeof requestId !== 'string') return;
  const room = space, stream = myStream;
  if (sfuPublication?.stream !== stream || sfuPublication?.room !== room ||
      ['failed', 'closed'].includes(sfuPublication?.pc?.connectionState)) {
    stopSfuPublication();
    const record = { room, stream, pc: null };
    sfuPublication = record;
    record.ready = createSfuPublication(record);
  }
  const record = sfuPublication;
  try {
    const publication = await record.ready;
    if (sfuPublication === record && space === room && myStream === stream && sharing) {
      sendRoomMessage({ t: 'sfu-published', target: id, requestId, publication });
    }
  } catch {
    if (sfuPublication === record) stopSfuPublication();
    if (space === room && myStream === stream && sharing) {
      sendRoomMessage({ t: 'sfu-unavailable', target: id, requestId });
    }
  }
}
function trySfuFallback() {
  if (!sfuWatchMode || !watching) return false;
  beginWatchAttempt(watching, false, false);
  return true;
}
async function receiveSfuPublication(id, data) {
  if (!sfuWatchMode || !watchAccepting || inCall || watching !== id ||
      data.requestId !== watchRequestId || typeof data.publication !== 'string') return;
  const room = space;
  const call = { peerConnection: null, close() { this.peerConnection?.close(); } };
  inCall = call;
  clearInterval(watchRetry); watchRetry = null;
  showPlayerStart('Conectando ao servidor de vídeo…');
  try {
    const [config, { session }] = await Promise.all([sfuConfiguration(), sfuRequest(room, 'session')]);
    if (inCall !== call) return;
    const pc = call.peerConnection = new RTCPeerConnection(config);
    pc.addEventListener('connectionstatechange', () => {
      if (inCall === call && pc.connectionState === 'failed') trySfuFallback();
    });
    const stream = new MediaStream();
    pc.addEventListener('track', ({ track }) => {
      if (inCall !== call) return;
      if (!stream.getTracks().includes(track)) stream.addTrack(track);
      if (track.kind === 'video') {
        player.srcObject = stream;
        startPlayerAudio();
      }
    });
    const { description: offer } = await sfuRequest(room, 'subscribe', { session, publication: data.publication });
    if (inCall !== call) return;
    await pc.setRemoteDescription(offer);
    await pc.setLocalDescription(await pc.createAnswer());
    const description = await gatheredSfuDescription(pc);
    if (inCall !== call) return;
    await sfuRequest(room, 'answer', { session, description });
    if (inCall === call) startViewerProbe(call);
  } catch {
    if (inCall === call) trySfuFallback();
  }
}

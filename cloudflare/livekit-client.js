let liveKitAvailable = false, liveKitWatchMode = false;
let liveKitSdkPromise = null, liveKitPublication = null;
const liveKitEndpoint = '/api/livekit-media';
const liveKitRoom = room => [room.kind, room.code, room.channel || 'geral'].join(':');

fetch(liveKitEndpoint, { cache: 'no-store' }).then(response => response.ok ? response.json() : null)
  .then(config => {
    liveKitAvailable = config?.enabled === true && typeof RTCPeerConnection === 'function';
    if (liveKitAvailable && space) bcast();
  }).catch(() => {});

function liveKitSdk() {
  if (window.LivekitClient) return Promise.resolve(window.LivekitClient);
  if (liveKitSdkPromise) return liveKitSdkPromise;
  liveKitSdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/livekit-client@2.26.3/dist/livekit-client.umd.js';
    script.integrity = 'sha384-g+JnYDMRw2v8aUuqGfwPsYxX6Zm+G0OyBebeLZJV60vNdvpbiNvrywpMOVpM5j0b';
    script.crossOrigin = 'anonymous';
    const failed = () => {
      clearTimeout(timeout);
      script.remove();
      reject(new Error('O cliente LiveKit não carregou.'));
    };
    const timeout = setTimeout(failed, 10000);
    script.onload = () => {
      clearTimeout(timeout);
      if (window.LivekitClient) resolve(window.LivekitClient);
      else failed();
    };
    script.onerror = failed;
    document.head.append(script);
  }).catch(error => {
    liveKitSdkPromise = null;
    throw error;
  });
  return liveKitSdkPromise;
}

async function liveKitRequest(room, action, ticket) {
  const response = await fetch(liveKitEndpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ action, room: liveKitRoom(room), ticket }),
  });
  if (!response.ok) throw new Error('O servidor de vídeo recusou a conexão.');
  return response.json();
}
function stopLiveKitPublication() {
  const record = liveKitPublication;
  liveKitPublication = null;
  if (record?.connection) void record.connection.disconnect(false).catch(() => {});
}
async function publishToLiveKit(record) {
  const [sdk, access] = await Promise.all([liveKitSdk(), liveKitRequest(record.room, 'publish')]);
  if (liveKitPublication !== record) throw new Error('Transmissão encerrada.');
  const connection = record.connection = new sdk.Room({ stopLocalTrackOnUnpublish: false });
  await connection.connect(access.url, access.token, { autoSubscribe: false });
  if (liveKitPublication !== record) {
    await connection.disconnect(false);
    throw new Error('Transmissão encerrada.');
  }
  const stream = record.stream;
  const [video] = stream.getVideoTracks().filter(track => track.readyState === 'live');
  if (!video) throw new Error('A captura de vídeo terminou.');
  await connection.localParticipant.publishTrack(video, { source: sdk.Track.Source.ScreenShare, simulcast: false });
  if (liveKitPublication !== record) throw new Error('Transmissão encerrada.');
  const [audio] = stream.getAudioTracks().filter(track => track.readyState === 'live');
  if (audio) {
    try { await connection.localParticipant.publishTrack(audio, { source: sdk.Track.Source.ScreenShareAudio }); }
    catch (error) { console.warn('Não foi possível adicionar o áudio ao vídeo:', error.name); }
  }
  return access.ticket;
}
async function announceLiveKitPublication(id, requestId) {
  if (!liveKitAvailable || !sharing || !myStream || !space || typeof requestId !== 'string') return;
  const room = space, stream = myStream;
  if (liveKitPublication?.stream !== stream || liveKitPublication?.room !== room ||
      liveKitPublication?.connection?.state === 'disconnected') {
    stopLiveKitPublication();
    const record = { room, stream, connection: null };
    liveKitPublication = record;
    record.ready = publishToLiveKit(record);
  }
  const record = liveKitPublication;
  try {
    const ticket = await record.ready;
    if (liveKitPublication === record && space === room && myStream === stream && sharing) {
      sendRoomMessage({ t: 'livekit-published', target: id, requestId, ticket });
    }
  } catch {
    if (liveKitPublication === record) stopLiveKitPublication();
    if (space === room && myStream === stream && sharing) {
      sendRoomMessage({ t: 'livekit-unavailable', target: id, requestId });
    }
  }
}
function tryLiveKitFallback() {
  if (!liveKitWatchMode || !watching) return false;
  beginWatchAttempt(watching, false, false);
  return true;
}
async function receiveLiveKitPublication(id, data) {
  if (!liveKitWatchMode || !watchAccepting || inCall || watching !== id ||
      data.requestId !== watchRequestId || typeof data.ticket !== 'string') return;
  const room = space;
  const call = { connection: null, close() { if (this.connection) void this.connection.disconnect().catch(() => {}); } };
  inCall = call;
  clearInterval(watchRetry); watchRetry = null;
  showPlayerStart('Conectando ao servidor de vídeo…');
  try {
    const [sdk, access] = await Promise.all([liveKitSdk(), liveKitRequest(room, 'watch', data.ticket)]);
    if (inCall !== call) return;
    const connection = call.connection = new sdk.Room();
    const stream = new MediaStream();
    connection.on(sdk.RoomEvent.TrackSubscribed, track => {
      if (inCall !== call) return;
      const media = track.mediaStreamTrack;
      if (!stream.getTracks().includes(media)) stream.addTrack(media);
      if (track.kind === 'video') {
        player.srcObject = stream;
        startPlayerAudio();
      }
    });
    connection.on(sdk.RoomEvent.TrackUnsubscribed, track => stream.removeTrack(track.mediaStreamTrack));
    connection.on(sdk.RoomEvent.Disconnected, () => { if (inCall === call) tryLiveKitFallback(); });
    await connection.connect(access.url, access.token, { autoSubscribe: true });
    if (inCall === call) startViewerProbe(call);
    else await connection.disconnect();
  } catch {
    if (inCall === call) tryLiveKitFallback();
  }
}

import { readFile } from 'node:fs/promises';

export async function stageLiveKit(html) {
  const client = await readFile(new URL('livekit-client.js', import.meta.url), 'utf8');
  function change(from, to) {
    if (html.split(from).length !== 2) throw new Error('O fluxo de vídeo mudou. Confira a integração LiveKit.');
    html = html.replace(from, () => to);
  }
  change('const state=()=>({t:', client + '\nconst state=()=>({liveKitMedia:liveKitAvailable,t:');
  change('nativeMedia:d.nativeMedia===true,', 'nativeMedia:d.nativeMedia===true,liveKitMedia:d.liveKitMedia===true,');
  change("  const packet={t:'watch',requestId:watchRequestId,relay:!!watchRelay};",
    `  if(liveKitWatchMode){
    if(!sendRoomMessage({t:'livekit-watch',target:id,requestId:watchRequestId}))tryLiveKitFallback();
    return;
  }
  const packet={t:'watch',requestId:watchRequestId,relay:!!watchRelay};`);
  change('function beginWatchAttempt(id,relay){', 'function beginWatchAttempt(id,relay,preferLiveKit=true){');
  change('  watchRelay=relay?loadRoomRelayConfig():null;', `  watchRelay=relay?loadRoomRelayConfig():null;
  liveKitWatchMode=!relay&&preferLiveKit&&liveKitAvailable&&members[id]?.liveKitMedia===true&&roomSignal?.ready;`);
  change('    requestStream(id);\n    let attempts=0;', `    requestStream(id);
    if(watching!==id||watchRequestId!==requestId)return;
    const maxAttempts=liveKitWatchMode?6:4;
    let attempts=0;`);
  change('      if(++attempts>=4){', '      if(++attempts>=maxAttempts){');
  change('function tryViewerRelay(){', 'function tryViewerRelay(){\n  if(tryLiveKitFallback())return true;');
  change('  watching=null;watchRequestId=null;watchRelay=null;',
    '  watching=null;watchRequestId=null;watchRelay=null;liveKitWatchMode=false;');
  change("  }else if(d.t==='video-relay-unavailable'", `  }else if(d.t==='livekit-watch'&&roomSignal?.ready&&roomMembers.has(id)){
    void announceLiveKitPublication(id,d.requestId);
  }else if(d.t==='livekit-published'){
    void receiveLiveKitPublication(id,d);
  }else if(d.t==='livekit-unavailable'&&id===watching&&d.requestId===watchRequestId){
    tryLiveKitFallback();
  }else if(d.t==='video-relay-unavailable'`);
  change('function stop(){\n', 'function stop(){\n  stopLiveKitPublication();\n');
  return html;
}

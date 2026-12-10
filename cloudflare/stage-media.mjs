import { readFile } from 'node:fs/promises';

export async function stageMedia(html) {
  const client = await readFile(new URL('sfu-client.js', import.meta.url), 'utf8');
  function change(from, to) {
    if (html.split(from).length !== 2) throw new Error('O fluxo de vídeo mudou. Confira a integração SFU.');
    html = html.replace(from, () => to);
  }
  change('const state=()=>({t:', client + '\nconst state=()=>({sfuMedia:sfuAvailable,t:');
  change('nativeMedia:d.nativeMedia===true,', 'nativeMedia:d.nativeMedia===true,sfuMedia:d.sfuMedia===true,');
  change("  const packet={t:'watch',requestId:watchRequestId,relay:!!watchRelay};",
    `  if(sfuWatchMode){
    if(!sendRoomMessage({t:'sfu-watch',target:id,requestId:watchRequestId}))trySfuFallback();
    return;
  }
  const packet={t:'watch',requestId:watchRequestId,relay:!!watchRelay};`);
  change('function beginWatchAttempt(id,relay){', 'function beginWatchAttempt(id,relay,preferSfu=true){');
  change('  watchRelay=relay?loadRoomRelayConfig():null;', `  watchRelay=relay?loadRoomRelayConfig():null;
  sfuWatchMode=!relay&&preferSfu&&sfuAvailable&&members[id]?.sfuMedia===true&&roomSignal?.ready;
  `.trimEnd());
  change('    requestStream(id);\n    let attempts=0;', `    requestStream(id);
    if(watching!==id||watchRequestId!==requestId)return;
    const maxAttempts=sfuWatchMode?6:4;
    let attempts=0;`);
  change('      if(++attempts>=4){', '      if(++attempts>=maxAttempts){');
  change('function tryViewerRelay(){', 'function tryViewerRelay(){\n  if(trySfuFallback())return true;');
  change('  watching=null;watchRequestId=null;watchRelay=null;',
    '  watching=null;watchRequestId=null;watchRelay=null;sfuWatchMode=false;');
  change("  }else if(d.t==='video-relay-unavailable'", `  }else if(d.t==='sfu-watch'&&roomSignal?.ready&&roomMembers.has(id)){
    void sendSfuPublication(id,d.requestId);
  }else if(d.t==='sfu-published'){
    void receiveSfuPublication(id,d);
  }else if(d.t==='sfu-unavailable'&&id===watching&&d.requestId===watchRequestId){
    trySfuFallback();
  }else if(d.t==='video-relay-unavailable'`);
  change('function stop(){\n', 'function stop(){\n  stopSfuPublication();\n');
  return html;
}

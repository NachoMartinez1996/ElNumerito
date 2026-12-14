/* PWA-Standards: actualización directa, verificación de publicación e historial. */
(function(root){
  const inflight=new WeakMap();
  function compare(a,b){const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return Math.sign(d)}return 0}
  const valid=v=>typeof v==='string'&&/^\d+(?:\.\d+)*$/.test(v);
  function format(d,current){
    if(!d||d.type!=='PWA_RELEASE_NOTES'||!valid(d.version)||typeof d.notes!=='string')return 'No hay novedades detalladas disponibles.';
    current=current||document.querySelector('meta[name="pwa-version"]')?.content;
    const history=Array.isArray(d.history)?d.history.filter(x=>Array.isArray(x)&&valid(x[0])&&typeof x[1]==='string'&&x[1].trim()):[];
    const entries=new Map(history);entries.set(d.version,d.notes);
    const ordered=[...entries].sort((a,b)=>compare(a[0],b[0]));
    if(!valid(current))return 'Versión '+d.version+' · '+d.notes+' (No se pudo determinar la versión instalada.)';
    const pending=ordered.filter(x=>compare(x[0],current)>0&&compare(x[0],d.version)<=0);
    const incomplete=!history.length||compare(current,ordered[0][0])<0;
    return 'Desde '+current+' hasta '+d.version+': '+(pending.length?pending.map(([v,n])=>'v'+v+' · '+n).join(' | '):'Versión '+d.version+' · '+d.notes)+(incomplete?' | El historial anterior al registro disponible puede estar incompleto.':'');
  }
  function waitInstall(w,ms=45000){return new Promise((resolve,reject)=>{let timer;const done=()=>{if(!['installed','activated','redundant'].includes(w.state))return;clearTimeout(timer);w.removeEventListener('statechange',done);w.state==='redundant'?reject(Error('La descarga no se completó.')):resolve()};timer=setTimeout(()=>{w.removeEventListener('statechange',done);reject(Error('La descarga sigue pendiente.'))},ms);w.addEventListener('statechange',done);done()})}
  function workerVersion(w){return new Promise((resolve,reject)=>{if(!w){reject(Error('No hay versión preparada.'));return}const channel=new MessageChannel();const finish=(error,value)=>{clearTimeout(timer);channel.port1.close();error?reject(error):resolve(value)};const timer=setTimeout(()=>finish(Error('No se pudo identificar la versión preparada.')),4000);channel.port1.onmessage=e=>{const d=e.data;d?.type==='PWA_RELEASE_NOTES'&&valid(d.version)?finish(null,d.version):finish(Error('Versión preparada desconocida.'))};try{w.postMessage({type:'PWA_GET_RELEASE_NOTES'},[channel.port2])}catch(e){finish(e)}})}
  async function published(reg){const url=new URL('pwa-release.json',reg.scope);url.searchParams.set('check',Date.now()+'-'+Math.random().toString(36).slice(2));const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(url,{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('No se pudo consultar la publicación.');const d=await r.json();if(!valid(d.version))throw Error('Versión publicada desconocida.');return d.version}finally{clearTimeout(timer)}}
  async function verify(reg){if(!reg||navigator.onLine===false)throw Error('Sin conexión para comprobar la última versión.');for(let attempt=0;attempt<2;attempt++){let found=null;const observe=()=>{found=reg.installing||found};reg.addEventListener('updatefound',observe);try{await reg.update();const installing=reg.installing||found;if(installing)await waitInstall(installing);const target=reg.waiting||reg.active;const expected=await published(reg),actual=await workerVersion(target);if(actual===expected&&target===(reg.waiting||reg.active)&&!reg.installing)return reg.waiting||null;}finally{reg.removeEventListener('updatefound',observe)}}throw Error('La publicación y la descarga aún no coinciden. Volvé a intentar.')}
  function check(reg){if(!reg)return Promise.reject(Error('Actualización no disponible.'));if(inflight.has(reg))return inflight.get(reg);const promise=verify(reg).finally(()=>inflight.delete(reg));inflight.set(reg,promise);return promise}
  root.PWALatest={check,format,compare,waitInstall,workerVersion};
})(globalThis);

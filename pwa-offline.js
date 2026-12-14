/* Estado verificable de recursos locales. No confirma sincronización remota. */
(()=>{const panel=document.getElementById('pwa-offline-readiness');if(!panel)return;
const summary=panel.querySelector('summary'),status=panel.querySelector('[data-offline-status]'),missing=panel.querySelector('[data-offline-missing]'),button=panel.querySelector('button');const version=document.querySelector('meta[name="pwa-version"]')?.content;
let seq=0;
function show(title,detail,paths=[]){summary.textContent=title;status.textContent=detail;missing.replaceChildren();for(const path of paths){const li=document.createElement('li');li.textContent=path;missing.append(li);}missing.hidden=!paths.length;}
async function check(){const id=++seq;show('Preparación sin conexión: comprobando…','Estamos revisando los archivos guardados en este dispositivo.');
if(!('serviceWorker'in navigator)){show('Modo sin conexión no disponible','Este navegador no permite preparar la aplicación.');return;}
const worker=navigator.serviceWorker.controller;if(!worker){show('Modo sin conexión pendiente','Todavía no se activó la preparación. Mantené la aplicación abierta con internet; luego volvé a comprobar.');return;}
let port,timer;try{const response=await new Promise((resolve,reject)=>{const channel=new MessageChannel();port=channel.port1;timer=setTimeout(()=>reject(Error('Sin respuesta')),6000);port.onmessage=e=>resolve(e.data);worker.postMessage({type:'PWA_OFFLINE_CHECK'},[channel.port2]);});if(id!==seq)return;
if(response?.version!==version){show('Preparación sin conexión pendiente','La página y la versión activa aún no coinciden. Terminá la actualización y volvé a comprobar.');return;}
if(response.error||!Array.isArray(response.missing)){show('No se pudo comprobar el modo sin conexión','Reintentá con internet. Tus datos no se modificaron.');return;}
if(response.missing.length){show('Modo sin conexión incompleto','Faltan '+response.missing.length+' recursos. Mantené la conexión y volvé a comprobar. Si persiste, revisá la actualización.',response.missing);return;}
show('Recursos básicos listos para usar sin conexión','Los archivos básicos de esta versión están guardados. Consultá abajo qué funciones requieren internet o datos adicionales.');
}catch{if(id===seq)show('Modo sin conexión sin confirmar','No pudimos comprobar los archivos de la versión activa. Reintentá con internet.');}finally{clearTimeout(timer);port?.close();}}
button.addEventListener('click',check);window.addEventListener('online',check);window.addEventListener('pageshow',check);window.addEventListener('focus',check);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});navigator.serviceWorker?.addEventListener('controllerchange',check);navigator.serviceWorker?.ready.then(check).catch(()=>{});check();
})();

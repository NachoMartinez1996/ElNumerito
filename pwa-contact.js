/* Componente autónomo, local y sin servicios de terceros. Configurar data-* en el script. */
(() => {
 'use strict';
 const cfg=document.currentScript.dataset, name=cfg.app||document.title, version=cfg.version||'No indicada';
 const css=document.createElement('style');
 css.textContent='#pwa-contact-dialog:not([open]),#pwa-contact-dialog [hidden]{display:none!important}#pwa-contact-dialog[open]{display:block;overscroll-behavior:contain;line-height:1.45;overflow-wrap:anywhere}#pwa-contact-dialog a[aria-disabled=true]{opacity:.7;cursor:default}#pwa-contact-dialog{box-sizing:border-box;width:min(430px,calc(100vw - 28px));max-height:85vh;max-height:85dvh;overflow:auto;margin:auto;padding:18px;border:1px solid GrayText;border-radius:14px;background:Canvas;color:CanvasText;color-scheme:light dark;text-align:left;font:inherit;position:fixed;inset:0;max-width:100%;}#pwa-contact-dialog::backdrop{background:#0009}#pwa-contact-dialog h2{font-size:1.2rem;margin:0 0 .6rem;color:inherit}#pwa-contact-dialog p{margin:.6rem 0;color:inherit;overflow-wrap:anywhere}#pwa-contact-dialog label{display:block;margin:.6rem 0 .2rem;color:inherit}#pwa-contact-dialog select,#pwa-contact-dialog textarea{box-sizing:border-box;display:block;width:100%;max-width:100%;min-width:0;min-height:44px;padding:.55rem;border:1px solid GrayText;border-radius:7px;background:Canvas;color:CanvasText;font:inherit;font-size:max(1rem,16px)}#pwa-contact-dialog textarea{resize:vertical}#pwa-contact-dialog .pwa-contact-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:.7rem}#pwa-contact-dialog .pwa-contact-actions button,#pwa-contact-dialog .pwa-contact-actions a{box-sizing:border-box;display:inline-flex;justify-content:center;align-items:center;min-height:44px;max-width:100%;width:auto;margin:0;padding:.55rem .7rem;border:1px solid GrayText;border-radius:7px;font:inherit;background:Canvas;color:CanvasText;text-decoration:none;overflow-wrap:anywhere;white-space:normal;cursor:pointer}#pwa-contact-dialog :focus-visible{outline:2px solid Highlight;outline-offset:2px}';
 document.head.append(css);
 const d=document.createElement('dialog');d.id='pwa-contact-dialog';d.setAttribute('aria-labelledby','pwa-contact-heading');
 d.innerHTML='<h2 id="pwa-contact-heading">Contacto y sugerencias</h2><p>¿Encontraste un error o tenés una idea para mejorar esta aplicación? Escribile al desarrollador.</p><label for="pwa-contact-kind">Motivo</label><select id="pwa-contact-kind"><option>Sugerencia</option><option>Propuesta de mejora</option><option>Informe de error</option><option>Consulta</option></select><label for="pwa-contact-message">Mensaje</label><textarea id="pwa-contact-message" rows="4" maxlength="1500" placeholder="Contame qué mejorarías…"></textarea><p>El mensaje incluye la aplicación y su versión. No adjunta datos privados. Revisalo antes de enviarlo.</p><p id="pwa-contact-status" role="status" aria-live="polite"></p><div class="pwa-contact-actions"><a id="pwa-contact-wa" target="_blank" rel="noopener noreferrer">WhatsApp</a><a id="pwa-contact-tg" target="_blank" rel="noopener noreferrer">Telegram</a><a id="pwa-contact-mail">Correo electrónico</a><button type="button" id="pwa-contact-copy">Copiar mensaje</button><button type="button" id="pwa-contact-close">Cerrar</button></div>';
 document.body.append(d);
 const $=id=>d.querySelector('#pwa-contact-'+id), kind=$('kind'), message=$('message'), status=$('status');
 const text=()=>name+' · Versión '+version+'\nMotivo: '+kind.value+'\n\n'+message.value.trim();
 const wa=cfg.whatsapp?'https://wa.me/'+cfg.whatsapp:'',tg=cfg.telegram?'https://t.me/'+cfg.telegram:'',mail=cfg.email?'mailto:'+cfg.email:'';
 const links=[[$('wa'),wa,'wa'],[$('tg'),tg,'tg'],[$('mail'),mail,'mail']];
 function sync(){
  const encoded=encodeURIComponent(text().toWellFormed?.() ?? text().replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g,c=>c.length===2?c:'�'));
  for(const [a,url,type] of links){
   a.hidden=!url;
   if(!url)continue;
   a.setAttribute('aria-disabled',String(!navigator.onLine));
   if(!navigator.onLine){a.removeAttribute('href');continue;}
   a.href=type==='mail'?url+'?subject='+encodeURIComponent(name+' — '+kind.value)+'&body='+encoded:url+'?text='+encoded;
  }
 }
 function notice(){
  sync();
  status.textContent=!navigator.onLine?'Sin conexión. Podés copiar el mensaje para enviarlo más tarde.':
   links.some(([,url])=>url)?'Elegí un canal y enviá el mensaje desde ese servicio.':'Podés copiar el mensaje. Todavía no hay canales configurados.';
 }
 for(const [a] of links)a.addEventListener('click',e=>{if(!navigator.onLine){e.preventDefault();notice();}});
 kind.addEventListener('change',notice);message.addEventListener('input',notice);
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(text());status.textContent='Mensaje copiado.';}catch{const t=document.createElement('textarea');t.value=text();t.setAttribute('aria-label','Mensaje para copiar manualmente');d.append(t);t.focus();t.select();let ok=false;try{ok=document.execCommand('copy')}catch{}if(ok){t.remove();status.textContent='Mensaje copiado.'}else{status.textContent='Copiá manualmente el texto seleccionado.';t.addEventListener('blur',()=>t.remove(),{once:true})}}};
 let opener;
 for(const b of document.querySelectorAll('[data-pwa-contact-open]'))b.addEventListener('click',()=>{opener=b;const root=document.documentElement,body=document.body;const theme=[root.dataset.theme,root.dataset.pwaTheme,body.dataset.theme,body.dataset.pwaTheme].find(x=>x==='dark'||x==='light');d.style.colorScheme=theme||(root.classList.contains('dark')||body.classList.contains('dark')?'dark':getComputedStyle(root).colorScheme);notice();d.showModal();d.scrollTop=0;kind.focus({preventScroll:true});});
 $('close').onclick=()=>d.close();d.addEventListener('close',()=>opener?.focus?.());window.addEventListener('online',notice);window.addEventListener('offline',notice);sync();
})();

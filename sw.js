const CACHE_NAME = 'numeritos-v4.8.27';
const ASSETS = ["./pwa-offline.js","./pwa-latest.js?v=1",'./index.html','./pwa-contact.js?v=1','./styles.css?v=4.8.27','./app.js?v=4.8.27','./minimax.mjs?v=4.8.9','./pwa-dialogs.js?v=1','./manifest.json','./android-chrome-192x192.png','./android-chrome-512x512.png','./apple-touch-icon.png','./favicon.ico','./favicon-16x16.png','./favicon-32x32.png'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(ASSETS.map(url => new Request(url, {cache:'reload'})));
    // La nueva versión queda en espera hasta que el jugador decida actualizar.
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('numeritos-') && k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {if(new URL(event.request.url).pathname===new URL("pwa-release.json",self.registration.scope).pathname)return;
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (req.mode === 'navigate') {
      // Mantener HTML, JS y CSS de la misma versión hasta activar el nuevo worker.
      const shell = await cache.match('./index.html');
      if (shell) return shell;
      try { return await fetch(req); } catch { return Response.error(); }
    }
    const cached = await cache.match(req);
    if (cached) return cached;
    try {
      const response = await fetch(req);
      if (response.ok) await cache.put(req, response.clone());
      return response;
    } catch { return Response.error(); }
  })());
});

// Actualizar estos datos en cada publicación.
self.addEventListener('message',event=>{if(event.data?.type==='PWA_GET_RELEASE_NOTES'&&event.ports[0])event.ports[0].postMessage({"type":"PWA_RELEASE_NOTES","version":"4.8.27","notes":"Pie fijo compacto con versión, compartir y actualización; preferencias, instalación, contacto y diagnóstico offline en un menú aparte. Se conservan los datos y las funciones.","history":[["4.8.19","Agregamos Contacto y sugerencias para enviar ideas, consultas o informes de errores con el nombre y la versión de la aplicación."],["4.8.20","La búsqueda comprueba la última publicación, permite saltar versiones intermedias y muestra las novedades acumuladas disponibles antes de instalar. Se conservan los datos."],["4.8.21","Aviso comprobable de preparación sin conexión, recursos faltantes y funciones que requieren internet."],["4.8.22","Se corrige la interfaz móvil: pantallas centradas, pestañas adaptables y controles PWA en un pie sin recortes. Se conservan las partidas y el historial."],["4.8.23","El entrenador lógico explica los nuevos avances al comparar dígitos sustituidos, aciertos y posiciones, con menos texto estadístico. El repaso acumulado sigue siendo opcional."],["4.8.24","Las sugerencias distinguen resultados garantizados de promedios: con dos candidatos, si uno no es la solución, lo es el otro. Se corrigen singular, plural y redundancias también en el análisis de partidas."],["4.8.25","Ahora podés enviar un intento pulsando Enter o Intro desde cualquiera de las cuatro casillas, con las mismas validaciones que el botón."],["4.8.26","El entrenador explica los aciertos compartidos entre intentos y las deducciones por contradicción, con razones de presencia y posiciones, sin revelar el número secreto."],["4.8.27","Pie fijo compacto con versión, compartir y actualización; preferencias, instalación, contacto y diagnóstico offline en un menú aparte. Se conservan los datos y las funciones."]]});});

// Protocolo de comprobación de la caché de esta versión.
self.addEventListener('message',event=>{if(event.data?.type!=='PWA_OFFLINE_CHECK'||!event.ports[0])return;
event.waitUntil((async()=>{const port=event.ports[0];try{const missing=[];const cache=await caches.open(CACHE_NAME);for(const path of ASSETS){const u=new URL(path,self.registration.scope);const response=await cache.match(u.href);if(!response||!response.ok)missing.push(u.origin===self.location.origin?decodeURIComponent(u.pathname.slice(new URL(self.registration.scope).pathname.length))+u.search:u.href);}port.postMessage({version:"4.8.27",missing});}catch{port.postMessage({version:"4.8.27",error:true});}})());});


import { elegirMinimax } from './minimax.mjs?v=4.8.9';
// ===== Firebase =====
const firebaseConfig = {
  apiKey: "AIzaSyCOLLXFxys_peIkzRY1gdpstkV67O5u1DQ",
  authDomain: "elnumerito.firebaseapp.com",
  databaseURL: "https://elnumerito-default-rtdb.firebaseio.com",
  projectId: "elnumerito",
  storageBucket: "elnumerito.firebasestorage.app",
  messagingSenderId: "245889053539",
  appId: "1:245889053539:web:e4c394949e08b40e3d5956",
  measurementId: "G-N4LNQL9KM1"
};

let db = null;
let firebaseApi = null;
let firebasePromise = null;
let onlineUid = null;
const ONLINE_PATH = 'partidas_v2';
let operacionLobby = false;
let generacionEscucha = 0;
let reconectando = false;
let reintentoSala = null;
const ONLINE_SESSION_KEY = 'numeritos-online-session-v2';

// ===== Estado Local =====
const LS = window.localStorage;
let jugadorId = LS.getItem('jugadorId') || generarId();
LS.setItem('jugadorId', jugadorId);

let miSala = LS.getItem('salaId') || null;
let miRol = LS.getItem('rol') || null;
let miNombre = LS.getItem('nombre') || '';
try {
  const guardada = JSON.parse(LS.getItem(ONLINE_SESSION_KEY) || 'null');
  if (guardada && /^[A-HJ-NP-Z2-9]{6}$/.test(guardada.sala) && ['jugador_1','jugador_2'].includes(guardada.rol) && guardada.uid && (!miSala || /^[A-HJ-NP-Z2-9]{6}$/.test(miSala))) {
    miSala = guardada.sala; miRol = guardada.rol; miNombre = guardada.nombre;
    LS.setItem('salaId', miSala); LS.setItem('rol', miRol); LS.setItem('nombre', miNombre);
    LS.setItem('onlineProtocol', '2'); LS.setItem('onlineUid', guardada.uid);
  }
} catch {}
let datosSala = null;
let listenerSala = null;
let botTimer = null;
let botTurnoEnProceso = false;
let ultimoTurnoBot = null;
let revisandoPartidaTerminada = false;
let leyendaRevisionActivada = false;

const LOCAL_SALA_ID = 'LOCAL';
const LOCAL_MACHINE_KEY = 'partidaMaquinaLocal';
const ENTRENAMIENTO_KEY = 'partidaEntrenamientoLocal';
const LEGENDARIO_KEY = 'partidaLegendarioLocal';
const ENTRENAMIENTO_SALA_ID = 'ENTRENAMIENTO';
const LEGENDARIO_SALA_ID = 'LEGENDARIO';
const DIGITOS_DESCARTE = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const BOT_ID = 'maquina';
const NOMBRES_DIFICULTAD = {
  facil: 'Máquina fácil',
  media: 'Máquina media',
  dificil: 'Máquina difícil'
};
let numerosPosiblesCache = null;

// ===== Elementos DOM =====
const pantallas = {
  lobby: document.getElementById('pantalla-lobby'),
  config: document.getElementById('pantalla-config'),
  juego: document.getElementById('pantalla-juego')
};
const overlayUltimaChance = document.getElementById('overlay-ultima-chance');
const overlayResultado = document.getElementById('overlay-resultado');
const overlayAyuda = document.getElementById('overlay-ayuda');
const btnAyuda = document.getElementById('btn-ayuda');
const btnCerrarAyuda = document.getElementById('btn-cerrar-ayuda');
const btnVerResultado = document.getElementById('btn-ver-resultado');
const btnAbandonarJuego = document.getElementById('btn-abandonar-juego');
const descartesDigitos = document.getElementById('descartes-digitos');
const avisoOffline = document.getElementById('offline-aviso');
const juegoLayoutContainer = document.getElementById('juego-layout-container');

// ===== Utilidades =====
function generarId() {
  return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function generarCodigoSala() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (const byte of crypto.getRandomValues(new Uint8Array(6))) code += chars[byte % chars.length];
  return code;
}
function mostrarPantalla(nombre) {
  Object.values(pantallas).forEach(p => p.classList.remove('activa'));
  if (pantallas[nombre]) pantallas[nombre].classList.add('activa');
}
function mostrarError(elId, msg) {
  const el = document.getElementById(elId);
  if (el) { el.textContent = msg; setTimeout(() => { el.textContent = ''; }, 4000); }
}

async function cargarFirebase({ recuperar = false } = {}) {
  if (!navigator.onLine) throw new Error('Sin conexión para partidas online.');
  if (firebaseApi) return firebaseApi;
  if (firebasePromise) return firebasePromise;
  firebasePromise = (async () => {
    const [appModule, databaseModule, authModule] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.14.0/firebase-database.js'),
      import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js')
    ]);
    const app = appModule.getApps().length ? appModule.getApp() : appModule.initializeApp(firebaseConfig);
    const auth = authModule.getAuth(app);
    await auth.authStateReady();
    if (recuperar && !auth.currentUser) throw new Error('La identidad de la partida no está disponible');
    await authModule.setPersistence(auth, authModule.browserLocalPersistence);
    const user = auth.currentUser || (await authModule.signInAnonymously(auth)).user;
    onlineUid = user.uid;
    db = databaseModule.getDatabase(app);
    firebaseApi = {
      ref: databaseModule.ref, set: databaseModule.set, update: databaseModule.update,
      onValue: databaseModule.onValue, get: databaseModule.get, runTransaction: databaseModule.runTransaction
    };
    return firebaseApi;
  })().finally(() => { firebasePromise = null; });
  return firebasePromise;
}

function rutaSala(codigo = miSala) {
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(codigo || '')) throw new Error('Código de sala inválido');
  return `${ONLINE_PATH}/${codigo}`;
}

function errorOnline(error, fallback) {
  if (error?.code === 'auth/operation-not-allowed') return 'El acceso anónimo todavía no está habilitado en Firebase.';
  if (/permission.denied/i.test(error?.code || error?.message || '')) return 'No tenés permiso para esta sala, no existe o está ocupada.';
  return fallback;
}

async function operarLobby(tarea) {
  if (operacionLobby) return;
  operacionLobby = true;
  const botones = ['btn-crear','btn-unirse','btn-legendario-amigo','btn-jugar-maquina','btn-entrenar','btn-legendario-maquina'].map(id => document.getElementById(id));
  botones.forEach(el => el.disabled = true);
  try { await tarea(); }
  catch (error) { mostrarError('error-lobby', errorOnline(error, 'No se pudo conectar a la sala. Revisá tu conexión e intentá nuevamente.')); }
  finally { operacionLobby = false; botones.forEach(el => el.disabled = false); }
}

function recordarSalaOnline(codigo, rol, nombre) {
  miNombre = nombre; miRol = rol; miSala = codigo;
  datosSala = null;
  LS.setItem('nombre', nombre);
  LS.setItem('rol', rol);
  LS.setItem('salaId', codigo);
  LS.setItem('onlineProtocol', '2');
  LS.setItem('onlineUid', onlineUid);
  guardarSesionOnline();
  iniciarRegistroOnline();
  limpiarDescartesActuales();
  mostrarPantalla('config');
  document.getElementById('sala-id-config').textContent = codigo;
  document.getElementById('estado-sala-config').textContent = 'Conectando con la sala…';
}

function guardarSesionOnline() {
  if (!miSala || !miRol || !onlineUid) return;
  LS.setItem(ONLINE_SESSION_KEY, JSON.stringify({sala: miSala, rol: miRol, nombre: miNombre, uid: onlineUid}));
}
function mostrarReconectando(mensaje, reintentar = true) {
  reconectando = true;
  const enJuego = Boolean(datosSala && pantallas.juego.classList.contains('activa'));
  if (!enJuego) mostrarPantalla('config');
  document.getElementById('sala-id-config').textContent = miSala || '';
  document.getElementById('sala-id-juego').textContent = miSala || '';
  document.getElementById('estado-sala-config').textContent = 'Reconectando…';
  const aviso = document.getElementById('estado-conexion-sala');
  aviso.textContent = mensaje;
  aviso.hidden = false;
  document.getElementById('config-secreto').hidden = !datosSala;
  document.getElementById('btn-salir-reconexion').hidden = enJuego || Boolean(datosSala);
  document.getElementById('btn-enviar-intento').disabled = true;
  document.getElementById('btn-confirmar-secreto').disabled = true;
  document.getElementById('btn-listo').disabled = true;
  clearTimeout(reintentoSala);
  if (reintentar && navigator.onLine && miSala) {
    const codigo = miSala;
    reintentoSala = setTimeout(() => {
      if (reconectando && miSala === codigo) void iniciarEscuchaSala(codigo);
    }, 8000);
  }
}
function ocultarReconectando() {
  reconectando = false;
  clearTimeout(reintentoSala);
  document.getElementById('estado-conexion-sala').hidden = true;
  document.getElementById('btn-salir-reconexion').hidden = true;
  document.getElementById('config-secreto').hidden = false;
  document.getElementById('btn-enviar-intento').disabled = false;
  document.getElementById('btn-confirmar-secreto').disabled = false;
  document.getElementById('btn-listo').disabled = false;
}
async function crearSalaOnline(nombre, legendario = false) {
  const { ref, set } = await cargarFirebase();
  for (let intento = 0; intento < 3; intento++) {
    const codigo = generarCodigoSala();
    const sala = {
      estado: 'esperando', creadorId: onlineUid, turno: 'jugador_1', ronda: 1,
      jugador_1: { id: onlineUid, nombre, conectado: true, listo: false },
      jugador_2: { nombre: '', conectado: false, listo: false },
      ...(legendario ? { modo: 'legendario', secretoComun: generarNumeroSecreto() } : {})
    };
    try { await set(ref(db, rutaSala(codigo)), sala); }
    catch (error) {
      if (intento < 2 && /permission.denied/i.test(error?.code || error?.message || '')) continue;
      throw error;
    }
    recordarSalaOnline(codigo, 'jugador_1', nombre);
    await iniciarEscuchaSala(codigo);
    return;
  }
}

function esPartidaLocal(sala = datosSala) {
  return Boolean(sala?.local);
}
function esModoMaquina(sala = datosSala) {
  return sala?.modo === 'maquina';
}
function esModoEntrenamiento(sala = datosSala) {
  return sala?.modo === 'entrenamiento';
}
function esDesafioSiete(sala = datosSala) {
  return esModoEntrenamiento(sala) && sala.desafioSiete === true;
}
function esModoLegendario(sala = datosSala) {
  return sala?.modo === 'legendario';
}

// Protección de almacenamiento local: no es una frontera de seguridad contra
// el dueño del navegador. El juego sigue siendo completamente offline.
const clavesPartidaLocal = {
  maquina: LOCAL_MACHINE_KEY, entrenamiento: ENTRENAMIENTO_KEY, legendario: LEGENDARIO_KEY
};
let claveLocalPromise = null;
let colaGuardado = Promise.resolve();
let epocaGuardado = 0;

function avisoGuardado(mensaje) {
  const el = document.getElementById('aviso-guardado-local');
  el.textContent = mensaje;
  el.hidden = !mensaje;
}

function abrirBovedaLocal() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('elnumerito-boveda-local-v1', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('claves');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Almacenamiento bloqueado'));
  });
}

function obtenerClaveLocal() {
  if (claveLocalPromise) return claveLocalPromise;
  claveLocalPromise = (async () => {
    if (!globalThis.crypto?.subtle || !globalThis.indexedDB) throw new Error('Almacenamiento cifrado no disponible');
    const boveda = await abrirBovedaLocal();
    try {
      // La transacción de escritura selecciona una única clave incluso entre pestañas.
      const candidata = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      return await new Promise((resolve, reject) => {
        const tx = boveda.transaction('claves', 'readwrite');
        const store = tx.objectStore('claves');
        let clave;
        const req = store.get('partidas');
        req.onsuccess = () => {
          clave = req.result || candidata;
          if (!req.result) store.put(clave, 'partidas');
        };
        tx.oncomplete = () => resolve(clave);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Transacción cancelada'));
      });
    } finally { boveda.close(); }
  })().catch(error => { claveLocalPromise = null; throw error; });
  return claveLocalPromise;
}

async function cifrarPartidaLocal(partida, storageKey) {
  const clave = await obtenerClaveLocal();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const contenido = new TextEncoder().encode(JSON.stringify(partida));
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(storageKey) }, clave, contenido);
  return JSON.stringify({ version: 1, iv: Array.from(iv), cifrado: Array.from(new Uint8Array(cifrado)) });
}

async function descifrarPartidaLocal(registro, storageKey) {
  const clave = await obtenerClaveLocal();
  const datos = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Uint8Array.from(registro.iv), additionalData: new TextEncoder().encode(storageKey) }, clave, Uint8Array.from(registro.cifrado));
  return JSON.parse(new TextDecoder().decode(datos));
}

function guardarPartidaLocal() {
  const storageKey = clavesPartidaLocal[datosSala?.modo];
  if (!datosSala?.local || !storageKey) return Promise.resolve();
  if (!datosSala.idHistorial) datosSala.idHistorial = generarId();
  const partida = JSON.parse(JSON.stringify(datosSala));
  const epoca = epocaGuardado;
  colaGuardado = colaGuardado.then(async () => {
    if (epoca !== epocaGuardado) return;
    const cifrado = await cifrarPartidaLocal(partida, storageKey);
    if (epoca !== epocaGuardado) return;
    LS.setItem(storageKey, cifrado);
    avisoGuardado('');
  }).catch(() => {
    if (epoca === epocaGuardado) avisoGuardado('No se pudo guardar la partida de forma cifrada. Podés seguir jugando, pero no cierres la aplicación si querés conservarla.');
  });
  return colaGuardado;
}

async function cargarPartidaLocal() {
  const seleccion = { [LOCAL_SALA_ID]: LOCAL_MACHINE_KEY, [ENTRENAMIENTO_SALA_ID]: ENTRENAMIENTO_KEY, [LEGENDARIO_SALA_ID]: LEGENDARIO_KEY }[miSala];
  let activa = null;
  for (const storageKey of Object.values(clavesPartidaLocal)) {
    try {
      const registro = JSON.parse(LS.getItem(storageKey) || 'null');
      if (!registro) continue;
      const partida = registro.version === 1 ? await descifrarPartidaLocal(registro, storageKey) : registro;
      if (!esPartidaLocal(partida) || clavesPartidaLocal[partida.modo] !== storageKey) continue;
      // Migración sin borrar el original hasta disponer de una copia cifrada.
      const sinIdHistorial = !partida.idHistorial;
      if (sinIdHistorial) partida.idHistorial = generarId();
      if (registro.version !== 1 || sinIdHistorial) {
        try { LS.setItem(storageKey, await cifrarPartidaLocal(partida, storageKey)); }
        catch { avisoGuardado('No se pudo cifrar una partida anterior. El guardado original se conservó.'); }
      }
      if (storageKey === seleccion) activa = partida;
    } catch {
      avisoGuardado('No se pudo recuperar una partida guardada. No se borraron los datos originales.');
    }
  }
  return activa;
}

function aplicarCambioAnidado(obj, ruta, valor) {
  const partes = ruta.split('/');
  let actual = obj;
  partes.slice(0, -1).forEach(parte => {
    if (!actual[parte] || typeof actual[parte] !== 'object') actual[parte] = {};
    actual = actual[parte];
  });
  actual[partes[partes.length - 1]] = valor;
}

async function aplicarCambiosLocales(cambios) {
  Object.entries(cambios).forEach(([ruta, valor]) => aplicarCambioAnidado(datosSala, ruta, valor));
  const guardado = guardarPartidaLocal();
  manejarCambioEstado();
  await guardado;
}

function actualizarAvisoOffline(estado = {}) {
  if (!avisoOffline) return;

  avisoOffline.classList.remove('pendiente', 'sin-conexion');
  const offlineListo = estado.listo ?? LS.getItem('offlineListo') === '1';

  if (!navigator.onLine && offlineListo) {
    avisoOffline.textContent = 'Sin conexión: podés jugar contra la máquina.';
    return;
  }

  if (!navigator.onLine) {
    avisoOffline.textContent = 'Sin conexión: abrí la app una vez online para activar el modo offline.';
    avisoOffline.classList.add('sin-conexion');
    return;
  }

  if (offlineListo) {
    avisoOffline.textContent = 'Modo máquina disponible sin conexión.';
    return;
  }

  avisoOffline.textContent = 'Preparando juego sin conexión...';
  avisoOffline.classList.add('pendiente');
}

// Una versión nueva se instala en segundo plano y espera la decisión del jugador.
function gestionarActualizaciones(registro) {
  const aviso = document.getElementById('aviso-actualizacion');
  const boton = document.getElementById('btn-actualizar-app');
  const cerrar = document.getElementById('btn-posponer-actualizacion');
  const pendiente = document.getElementById('btn-actualizacion-pendiente');

  const releaseDetails=document.createElement('details'),releaseSummary=document.createElement('summary'),releaseNote=document.createElement('p');
  releaseSummary.textContent='¿Qué trae esta actualización?';releaseSummary.style.cursor='pointer';
  releaseDetails.style.cssText='margin:8px 0;max-height:35vh;overflow:auto;flex-basis:100%;min-width:0';
  releaseNote.style.cssText='margin:6px 0;overflow-wrap:anywhere';releaseNote.textContent='Consultá las novedades de esta versión.';
  releaseDetails.append(releaseSummary,releaseNote);aviso.insertBefore(releaseDetails,boton.parentElement);
  let releaseWorker=null,releaseRequest=0;
  function syncReleaseNotes(){const w=registro.waiting;if(w!==releaseWorker){releaseWorker=w;releaseRequest++;releaseDetails.open=false;releaseNote.textContent='Consultá las novedades de esta versión.';}}
  releaseDetails.addEventListener('toggle',()=>{if(!releaseDetails.open)return;const w=registro.waiting;const request=++releaseRequest;releaseNote.textContent='Consultando novedades…';if(!w){releaseNote.textContent='No hay una versión pendiente.';return;}const channel=new MessageChannel();const finish=value=>{channel.port1.close();if(request===releaseRequest&&w===registro.waiting)releaseNote.textContent=value;};const timer=setTimeout(()=>finish('No hay novedades detalladas disponibles para esta versión.'),2500);channel.port1.onmessage=e=>{clearTimeout(timer);const d=e.data;finish(PWALatest.format(d));};try{w.postMessage({type:'PWA_GET_RELEASE_NOTES'},[channel.port2]);}catch{clearTimeout(timer);finish('No se pudieron consultar las novedades.');}});
  let workerPospuesto = null;
  let aplicando = false;
  let ultimaConsulta = 0;
  function mostrar() {
    syncReleaseNotes();
    const waiting = registro.waiting;
    const disponible = Boolean(waiting && navigator.serviceWorker.controller);
    const pospuesto = disponible && waiting === workerPospuesto && !aplicando;
    aviso.hidden = !disponible || pospuesto;
    pendiente.hidden = !pospuesto;
    boton.disabled = !navigator.onLine || aplicando;
    if (!disponible) workerPospuesto = null;
  }
  function vigilar(worker) {
    if (!worker) return;
    worker.addEventListener('statechange', mostrar);
    mostrar();
  }
  function comprobar() {
    mostrar();
    if (!navigator.onLine || Date.now() - ultimaConsulta < 15000) return;
    ultimaConsulta = Date.now();
    void PWALatest.check(registro).then(mostrar).catch(() => {});
  }
  const manual=document.getElementById('pwa-manual-check'),status=document.getElementById('pwa-manual-feedback');
  manual.disabled=false;
  manual.onclick=async()=>{if(aplicando)return;workerPospuesto=null;mostrar();if(!navigator.onLine){status.textContent='Sin conexión: volvé a intentarlo al conectarte.';return;}manual.disabled=true;status.textContent='Buscando actualización…';try{await PWALatest.check(registro);vigilar(registro.installing);mostrar();status.textContent=registro.waiting?'Hay una actualización pendiente.':registro.installing?'Descargando nueva versión…':'No se encontró una nueva versión en esta comprobación.';}catch{status.textContent='No se pudo comprobar. Volvé a intentarlo.';}finally{manual.disabled=false;}};
  registro.addEventListener('updatefound', () => vigilar(registro.installing));
  vigilar(registro.installing);
  window.addEventListener('online', comprobar);
  window.addEventListener('offline', () => { boton.disabled = true; });
  window.addEventListener('focus', comprobar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) comprobar(); });
  setInterval(() => { if (!document.hidden) comprobar(); }, 60000);
  cerrar.addEventListener('click', () => {
    if (aplicando) return;
    workerPospuesto = registro.waiting;
    mostrar();
    if (!pendiente.hidden) pendiente.focus();
  });
  pendiente.addEventListener('click', () => {
    workerPospuesto = null;
    mostrar();
    if (!aviso.hidden) (boton.disabled ? cerrar : boton).focus();
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (aplicando) location.reload();
    else comprobar();
  });
  boton.addEventListener('click', async () => {
    const waiting = registro.waiting;
    if (!waiting || !navigator.onLine || aplicando) return;
    if (miSala && !await window.PWADialogs.confirm('La aplicación se recargará para actualizarse. ¿Actualizar ahora? Podés hacerlo al terminar la partida.')) return;
    aplicando = true;
    boton.disabled = true;
    boton.textContent = 'Actualizando…';
    cerrar.disabled = true;
    // No recargar antes de completar la cola de persistencia offline.
    await colaGuardado;
    let latest;try{latest=await PWALatest.check(registro)}catch{status.textContent='No se pudo comprobar la última publicación. Reintentá.';}
    if (!navigator.onLine || latest!==waiting) {
      aplicando = false;
      boton.textContent = 'Actualizar';
      cerrar.disabled = false;
      mostrar();
      return;
    }
    if (registro.waiting !== waiting) {
      // Otro cliente pudo activar la actualización durante el guardado.
      aplicando = false;
      boton.textContent = 'Actualizar';
      cerrar.disabled = false;
      mostrar();
      return;
    }
    waiting.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(() => {
      if (!aplicando) return;
      aplicando = false;
      boton.disabled = !navigator.onLine;
      boton.textContent = 'Actualizar';
      cerrar.disabled = false;
      mostrar();
    }, 15000);
  });
  mostrar();
  comprobar();
}

async function prepararJuegoOffline() {
  actualizarAvisoOffline();
  window.addEventListener('online', () => actualizarAvisoOffline());
  window.addEventListener('offline', () => actualizarAvisoOffline());

  if (!('serviceWorker' in navigator)) {
    avisoOffline.textContent = 'Tu navegador no permite guardar el juego sin conexión.';
    avisoOffline.classList.add('sin-conexion');
    return;
  }

  try {
    const registroExistente = await navigator.serviceWorker.getRegistration();
    if (registroExistente || navigator.serviceWorker.controller) {
      LS.setItem('offlineListo', '1');
      actualizarAvisoOffline({ listo: true });
    }

    const registro = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    gestionarActualizaciones(registro);
    await navigator.serviceWorker.ready;
    LS.setItem('offlineListo', '1');
    actualizarAvisoOffline({ listo: true });
  } catch {
    if (LS.getItem('offlineListo') === '1') actualizarAvisoOffline({ listo: true });
    else actualizarAvisoOffline({ listo: false });
  }
}

function obtenerClaveDescartes() {
  if (!miSala || !miRol) return null;
  return `descartes:${jugadorId}:${miSala}:${miRol}`;
}

function cargarDescartes() {
  const clave = obtenerClaveDescartes();
  if (!clave) return {};

  try {
    const guardado = JSON.parse(LS.getItem(clave) || 'null');
    if (Array.isArray(guardado)) {
      const estados = {};
      DIGITOS_DESCARTE.forEach(d => estados[d] = 0);
      guardado.forEach(d => { if (DIGITOS_DESCARTE.includes(d)) estados[d] = 2; });
      guardarDescartes(estados);
      return estados;
    }
    if (guardado && typeof guardado === 'object') {
      DIGITOS_DESCARTE.forEach(d => {
        if (!(d in guardado) || typeof guardado[d] !== 'number') guardado[d] = 0;
      });
      return guardado;
    }
  } catch {}

  const estados = {};
  DIGITOS_DESCARTE.forEach(d => estados[d] = 0);
  return estados;
}

function guardarDescartes(descartes) {
  const clave = obtenerClaveDescartes();
  if (!clave) return;
  const aGuardar = {};
  DIGITOS_DESCARTE.forEach(d => {
    const val = descartes[d];
    aGuardar[d] = (val === 1 || val === 2) ? val : 0;
  });
  LS.setItem(clave, JSON.stringify(aGuardar));
}

function renderizarDescartes() {
  if (!descartesDigitos) return;

  const descartes = cargarDescartes();
  descartesDigitos.innerHTML = '';
  DIGITOS_DESCARTE.forEach(digito => {
    const boton = document.createElement('button');
    const estado = descartes[digito] || 0;
    boton.type = 'button';
    boton.className = 'descarte-btn';
    if (estado === 1) boton.classList.add('marcado');
    else if (estado === 2) boton.classList.add('tachado');
    boton.dataset.digito = digito;
    boton.setAttribute('aria-pressed', estado === 0 ? 'false' : 'true');
    boton.textContent = digito;
    descartesDigitos.appendChild(boton);
  });
}

function limpiarDescartesActuales() {
  const clave = obtenerClaveDescartes();
  if (clave) LS.removeItem(clave);
  renderizarDescartes();
}

// ===== Validación de 4 dígitos sin repetir =====
function obtenerDigitosDeInputs(containerId) {
  const inputs = document.querySelectorAll(`#${containerId} .digito-input`);
  return Array.from(inputs).map(inp => inp.value.trim()).join('');
}
function limpiarInputs(containerId) {
  document.querySelectorAll(`#${containerId} .digito-input`).forEach(inp => { inp.value = ''; });
}
function validarDigitosUnicos(digitosStr) {
  if (digitosStr.length !== 4) return 'Deben ser exactamente 4 dígitos.';
  if (!/^\d{4}$/.test(digitosStr)) return 'Solo se permiten números.';
  if (new Set(digitosStr).size !== 4) return 'Los dígitos no deben repetirse.';
  return null;
}

// ===== Cálculo de Buenos y Regulares =====
function calcularBuenosRegulares(secreto, intento) {
  let buenos = 0, regulares = 0;
  for (let i = 0; i < 4; i++) {
    if (intento[i] === secreto[i]) buenos++;
    else if (secreto.includes(intento[i])) regulares++;
  }
  return { buenos, regulares };
}

function obtenerRolOponente(rol) {
  return rol === 'jugador_1' ? 'jugador_2' : 'jugador_1';
}

function obtenerIntentos(sala, rol) {
  const intentos = sala?.[rol]?.intentos;
  if (Array.isArray(intentos)) return intentos.filter(Boolean);
  if (!intentos) return [];
  return Object.values(intentos).filter(Boolean);
}

function obtenerNumerosPosibles() {
  if (numerosPosiblesCache) return numerosPosiblesCache;

  const numeros = [];
  for (let a = 0; a <= 9; a++) {
    for (let b = 0; b <= 9; b++) {
      for (let c = 0; c <= 9; c++) {
        for (let d = 0; d <= 9; d++) {
          const numero = `${a}${b}${c}${d}`;
          if (new Set(numero).size === 4) numeros.push(numero);
        }
      }
    }
  }
  numerosPosiblesCache = numeros;
  return numerosPosiblesCache;
}

function elegirAleatorio(lista) {
  return lista[Math.floor(Math.random() * lista.length)];
}

function generarNumeroSecreto() {
  const numeros = obtenerNumerosPosibles();
  const limite = Math.floor(0x100000000 / numeros.length) * numeros.length;
  const muestra = new Uint32Array(1);
  do { crypto.getRandomValues(muestra); } while (muestra[0] >= limite);
  return numeros[muestra[0] % numeros.length];
}

function obtenerNumeroAleatorioNoUsado(usados) {
  const disponibles = obtenerNumerosPosibles().filter(numero => !usados.has(numero));
  return elegirAleatorio(disponibles.length ? disponibles : obtenerNumerosPosibles());
}

function obtenerCandidatosPorPistas(intentos) {
  return obtenerNumerosPosibles().filter(candidato => {
    return intentos.every(intento => {
      const resultado = calcularBuenosRegulares(candidato, intento.numero);
      return resultado.buenos === intento.buenos && resultado.regulares === intento.regulares;
    });
  });
}

// Entrenador: recibe exclusivamente intentos y pistas visibles, nunca el secreto.
let firmaEntrenador = null;
let sugerenciaEntrenador = null;
function analizarPistasEntrenamiento(intentos) {
  const candidatos = obtenerCandidatosPorPistas(intentos);
  const presentes = [], descartados = [], posiciones = [];
  if (candidatos.length) {
    for (const digito of '0123456789') {
      if (candidatos.every(n => n.includes(digito))) presentes.push(digito);
      if (candidatos.every(n => !n.includes(digito))) descartados.push(digito);
    }
    for (let i = 0; i < 4; i++) {
      if (candidatos.every(n => n[i] === candidatos[0][i])) posiciones.push({posicion:i+1, digito:candidatos[0][i]});
    }
  }
  return { candidatos, presentes, descartados, posiciones };
}
function explicarGruposDisjuntos(intentos, sinExplicar, porConfirmar) {
  const explicaciones = [];
  // Dos intentos disjuntos cubren ocho dígitos; los otros dos completan el secreto.
  // La suma B + R cuenta presencias distintas únicamente si no hay solapamiento.
  for (let j = 1; j < intentos.length && (sinExplicar.size || porConfirmar.size); j++) {
    const segundo = intentos[j], b = segundo.buenos + segundo.regulares;
    for (let i = 0; i < j && (sinExplicar.size || porConfirmar.size); i++) {
      const primero = intentos[i], a = primero.buenos + primero.regulares;
      const total = a + b;
      if ((total !== 2 && total !== 4) || [...primero.numero].some(d => segundo.numero.includes(d))) continue;
      const grupo = primero.numero + segundo.numero;
      const fuera = [...'0123456789'].filter(d => !grupo.includes(d));
      if (total === 4 && fuera.some(d => sinExplicar.has(d))) {
        const pendientes = fuera.filter(d => sinExplicar.has(d));
        explicaciones.push(`En el intento ${i+1} (${primero.numero}) acertaste ${a} de los cuatro dígitos y en el intento ${j+1} (${segundo.numero}) acertaste ${b}. Como no comparten ningún dígito, son cuatro aciertos distintos (${a} + ${b} = 4). El número secreto ya tiene sus cuatro dígitos entre esos ocho, aunque todavía no sepas cuáles. Por eso ${fuera.join(' y ')} quedan descartados.`);
        pendientes.forEach(d => sinExplicar.delete(d));
      }
      if (total === 2 && fuera.some(d => porConfirmar.has(d))) {
        explicaciones.push(`En el intento ${i+1} (${primero.numero}) acertaste ${a} y en el intento ${j+1} (${segundo.numero}) acertaste ${b}. Como no comparten ningún dígito, encontraste exactamente dos de los cuatro dígitos del secreto (${a} + ${b} = 2). Te faltan otros dos, y los únicos dígitos que no probaste en esos intentos son ${fuera.join(' y ')}. Por eso ambos tienen que estar en el número secreto, aunque todavía no sepas sus posiciones.`);
        fuera.forEach(d => porConfirmar.delete(d));
      }
    }
  }
  return explicaciones;
}
// Reducción al absurdo con reglas humanas: propagar presencias a partir
// de B+R, y comprobar si los dígitos obligatorios caben en sus posiciones.
function probarContradiccionEntrenador(intentos, presentes, ausentes, posiciones, digito, supuestoPresente) {
  const ds=[...'0123456789'], hechos=new Map(), prueba=[];
  const supuesto={texto:`Supongamos que el ${digito} ${supuestoPresente?'está presente':'no está presente'}.`,deps:[]};
  const recordar=(d,valor,razon=null)=>{hechos.set(d,{valor,razon});};
  presentes.forEach(d=>recordar(d,true));
  ausentes.forEach(d=>recordar(d,false));
  if(hechos.has(digito))return null;
  recordar(digito,supuestoPresente,supuesto);
  const grupos=intentos.map((t,i)=>({nombre:`El intento ${i+1} (${t.numero})`,total:t.buenos+t.regulares,ds:[...t.numero]}));
  grupos.push({nombre:'El número secreto',total:4,ds});
  const enumerar=lista=>lista.length?lista.join(', '):'ninguno';
  const concluir=(texto,deps)=>{
    const vistos=new Set();
    const visitar=n=>{
      if(!n||vistos.has(n))return;
      vistos.add(n);
      n.deps.forEach(visitar);
      if(n!==supuesto&&!prueba.includes(n.texto))prueba.push(n.texto);
    };
    deps.forEach(visitar);
    if(!vistos.has(supuesto))return null;
    const pasos=[...prueba,texto];
    if(pasos.length>6||pasos.join(' ').length>850)return null;
    return `Por contradicción: ${supuesto.texto} ${pasos.join(' ')} Por lo tanto, el ${digito} ${supuestoPresente?'queda descartado':'tiene que estar presente'}.`;
  };
  let cambio=true;
  while(cambio){
    cambio=false;
    for(const g of grupos){
      const si=g.ds.filter(d=>hechos.get(d)?.valor===true);
      const no=g.ds.filter(d=>hechos.get(d)?.valor===false);
      const duda=g.ds.filter(d=>!hechos.has(d));
      if(si.length>g.total)return concluir(`${g.nombre} exige ${g.total} aciertos, pero estarían presentes ${si.length} (${enumerar(si)}). Es imposible.`,si.map(d=>hechos.get(d).razon));
      if(si.length+duda.length<g.total)return concluir(`${g.nombre} exige ${g.total} aciertos, pero solo quedarían ${si.length+duda.length} posibles. Es imposible.`,no.map(d=>hechos.get(d).razon));
      if(!duda.length)continue;
      const confirmar=si.length+duda.length===g.total;
      if(!confirmar&&si.length!==g.total)continue;
      const fijos=confirmar?no:si;
      const razon={
        texto:`${g.nombre} tiene ${g.total} aciertos (B + R); ${confirmar?'descartados '+enumerar(no)+', '+(duda.length===1?'tiene que estar presente el ':'tienen que estar presentes ')+enumerar(duda):'ya están presentes '+enumerar(si)+', así que quedan fuera '+enumerar(duda)}.`,
        deps:fijos.map(d=>hechos.get(d).razon).filter(Boolean)
      };
      duda.forEach(d=>recordar(d,confirmar,razon));
      cambio=true;
    }
  }
  // Las posiciones solo se restringen por pruebas 0 B, 0 R o posiciones
  // previamente demostradas. No hace falta suponer ningún número completo.
  const confirmados=ds.filter(d=>hechos.get(d)?.valor===true);
  const dominios=new Map();
  const bloqueos=new Map();
  for(const d of confirmados){
    const motivos=[null,null,null,null];
    const bloquear=(k,motivo)=>{if(!motivos[k])motivos[k]=motivo;};
    const fija=posiciones.find(p=>p.digito===d);
    if(fija)for(let k=0;k<4;k++)if(k!==fija.posicion-1)bloquear(k,{texto:`el ${d} está confirmado en la ${fija.posicion}ª`,deps:[]});
    intentos.forEach((t,i)=>{
      const k=t.numero.indexOf(d);
      if(k===-1)return;
      if(t.buenos===0)bloquear(k,{texto:`el intento ${i+1} dio 0 B`,deps:[]});
      if(t.regulares===0)for(let h=0;h<4;h++)if(h!==k)bloquear(h,{texto:`el intento ${i+1} dio 0 R, así que el ${d} solo puede ocupar la ${k+1}ª`,deps:[hechos.get(d).razon]});
    });
    dominios.set(d,[0,1,2,3].filter(k=>!motivos[k]));
    bloqueos.set(d,motivos);
  }
  // Si un dígito obligatorio solo cabe en una posición, se la reserva.
  // Una casilla compartida por dos obligatorios, o un dominio vacío, contradice la hipótesis.
  cambio=true;
  const depsDominio=d=>[hechos.get(d).razon,...bloqueos.get(d).filter(Boolean).flatMap(m=>m.deps)];
  const detalleDominio=d=>bloqueos.get(d).map((m,k)=>m?`${k+1}ª: ${m.texto}`:null).filter(Boolean).join('; ');
  const explicarFija=(d,k)=>{
    if(posiciones.some(p=>p.digito===d&&p.posicion===k+1))return 'posición confirmada';
    const i=intentos.findIndex(t=>t.regulares===0&&t.numero[k]===d);
    if(i!==-1)return `0 R en el intento ${i+1}`;
    return `solo cabe allí: ${detalleDominio(d)}`;
  };
  while(cambio){
    cambio=false;
    for(const d of confirmados){
      const dom=dominios.get(d);
      if(!dom.length)return concluir(`El ${d} tendría que estar presente, pero no dispone de posición (${detalleDominio(d)}). Es imposible.`,depsDominio(d));
      if(dom.length!==1)continue;
      const k=dom[0];
      for(const otro of confirmados){
        if(otro===d||!dominios.get(otro).includes(k))continue;
        if(dominios.get(otro).length===1)return concluir(`El ${d} y el ${otro} tendrían que ocupar la misma ${k+1}ª posición. El ${d}: ${explicarFija(d,k)}. El ${otro}: ${explicarFija(otro,k)}. Es imposible.`,[...depsDominio(d),...depsDominio(otro)]);
        dominios.set(otro,dominios.get(otro).filter(h=>h!==k));
        bloqueos.get(otro)[k]={texto:`la ocupa el ${d} (${explicarFija(d,k)})`,deps:depsDominio(d)};
        cambio=true;
      }
    }
  }
  return null;
}
function explicarDeduccionesEntrenamiento(intentos, descartados, presentes, posiciones, anterior = null) {
  const explicaciones = [];
  const sinExplicar = new Set(descartados), porConfirmar = new Set(presentes);
  const posicionesPendientes = [...posiciones];
  const ausentesConocidos = new Set(anterior?.descartados || []);
  const presentesConocidos = new Set(anterior?.presentes || []);
  for (const [i, intento] of intentos.entries()) {
    const aciertos = intento.buenos + intento.regulares;
    const digitos = [...new Set(intento.numero)];
    if (aciertos === 0) {
      digitos.forEach(d => ausentesConocidos.add(d));
      const nuevos = digitos.filter(d => sinExplicar.has(d));
      if (nuevos.length) {
        explicaciones.push(`En el intento ${i+1} (${intento.numero}) no hubo buenos ni regulares. Por eso ${nuevos.join(', ')} no pueden estar en el número.`);
        nuevos.forEach(d => sinExplicar.delete(d));
      }
    }
    if (aciertos === 4) {
      digitos.forEach(d => presentesConocidos.add(d));
      [...'0123456789'].filter(d => !digitos.includes(d)).forEach(d => ausentesConocidos.add(d));
      const nuevos = digitos.filter(d => porConfirmar.has(d));
      if (nuevos.length) {
        explicaciones.push(`En el intento ${i+1} (${intento.numero}) acertaste los cuatro dígitos, aunque no necesariamente sus posiciones. Por eso están ${nuevos.join(', ')}.`);
        nuevos.forEach(d => porConfirmar.delete(d));
      }
      const otros = [...sinExplicar].filter(d => !digitos.includes(d));
      if (otros.length) {
        explicaciones.push(`Como esos cuatro dígitos llenan el número secreto, ${otros.join(', ')} quedan afuera.`);
        otros.forEach(d => sinExplicar.delete(d));
      }
    }
  }
  // Un único dígito sustituido: B+R mide presencia, independientemente del orden.
  for (let j=1; j<intentos.length; j++) for (let i=0; i<j; i++) {
    const a=intentos[i], b=intentos[j];
    const sale=[...a.numero].filter(d=>!b.numero.includes(d));
    const entra=[...b.numero].filter(d=>!a.numero.includes(d));
    const totalA=a.buenos+a.regulares, totalB=b.buenos+b.regulares;
    const delta=totalB-totalA;
    if(sale.length!==1||entra.length!==1||Math.abs(delta)!==1)continue;
    const presente=delta>0?entra[0]:sale[0], ausente=delta>0?sale[0]:entra[0];
    presentesConocidos.add(presente);
    ausentesConocidos.add(ausente);
    if(!porConfirmar.has(presente)&&!sinExplicar.has(ausente))continue;
    explicaciones.push(`Entre el intento ${i+1} (${a.numero}) y el intento ${j+1} (${b.numero}) reemplazaste el ${sale[0]} por el ${entra[0]}. Los otros tres dígitos son los mismos, aunque puedan cambiar de posición. Pasaste de ${totalA} a ${totalB} aciertos (B + R). Por eso el ${presente} está presente y el ${ausente} queda descartado.`);
    porConfirmar.delete(presente);
    sinExplicar.delete(ausente);
  }
  // Saturación con solapamiento: sumar 4 + |intersección| es alcanzar
  // el máximo posible. Todos los comunes están presentes y nada queda fuera.
  for(let j=1;j<intentos.length;j++)for(let i=0;i<j;i++){
    const a=intentos[i], b=intentos[j];
    const comunes=[...a.numero].filter(d=>b.numero.includes(d));
    const totalA=a.buenos+a.regulares,totalB=b.buenos+b.regulares;
    if(!comunes.length||totalA+totalB!==4+comunes.length)continue;
    const fuera=[...'0123456789'].filter(d=>!a.numero.includes(d)&&!b.numero.includes(d));
    const nuevosComunes=comunes.filter(d=>porConfirmar.has(d)), nuevosFuera=fuera.filter(d=>sinExplicar.has(d));
    comunes.forEach(d=>presentesConocidos.add(d));
    fuera.forEach(d=>ausentesConocidos.add(d));
    if(!nuevosComunes.length&&!nuevosFuera.length)continue;
    explicaciones.push(`En el intento ${i+1} (${a.numero}) y el intento ${j+1} (${b.numero}) sumaste ${totalA+totalB} aciertos (${totalA} + ${totalB}). El secreto tiene solo cuatro dígitos, y ${comunes.length===1?'el único dígito compartido es el '+comunes[0]:'los dígitos compartidos son '+comunes.join(', ')}. Para alcanzar esa suma, ${comunes.length===1?'ese dígito se contó dos veces y está confirmado':'todos los compartidos se contaron dos veces y están confirmados'}. Los cuatro dígitos están en la unión de los intentos.${nuevosFuera.length?' Por eso '+(nuevosFuera.length===1?'el ':'')+nuevosFuera.join(' y ')+(nuevosFuera.length===1?' queda descartado.':' quedan descartados.'):''}`);
    comunes.forEach(d=>porConfirmar.delete(d));
    fuera.forEach(d=>sinExplicar.delete(d));
  }
  // Si no hay regulares, cualquier dígito confirmado de ese intento está bien colocado.
  const posicionesConocidas=[...(anterior?.posiciones||[])];
  for(const [i,t] of intentos.entries()){
    if(t.regulares!==0)continue;
    for(const d of t.numero){
      if(!presentesConocidos.has(d))continue;
      const pos=t.numero.indexOf(d)+1;
      const k=posicionesPendientes.findIndex(p=>p.posicion===pos&&p.digito===d);
      if(k!==-1){
        explicaciones.push(`El intento ${i+1} (${t.numero}) dio 0 R. Como el ${d} está confirmado, tiene que ocupar la posición en la que lo probaste: ${pos}ª = ${d}.`);
        posicionesPendientes.splice(k,1);
      }
      if(!posicionesConocidas.some(p=>p.digito===d&&p.posicion===pos))posicionesConocidas.push({digito:d,posicion:pos});
    }
  }
  // Dos grupos disjuntos con tres aciertos: el cuarto está entre los dos exteriores.
  for(let j=1;j<intentos.length;j++)for(let i=0;i<j;i++){
    const a=intentos[i], b=intentos[j];
    if(a.buenos+a.regulares+b.buenos+b.regulares!==3||[...a.numero].some(d=>b.numero.includes(d)))continue;
    const fuera=[...'0123456789'].filter(d=>!a.numero.includes(d)&&!b.numero.includes(d));
    for(const [conocido,otro] of [fuera,[fuera[1],fuera[0]]]){
      const confirmar=ausentesConocidos.has(conocido)&&porConfirmar.has(otro);
      const descartar=presentesConocidos.has(conocido)&&sinExplicar.has(otro);
      if(!confirmar&&!descartar)continue;
      explicaciones.push(`En el intento ${i+1} (${a.numero}) y el intento ${j+1} (${b.numero}) encontraste tres dígitos distintos. El cuarto tiene que ser el ${fuera[0]} o el ${fuera[1]}. Como el ${conocido} ya está ${confirmar?'descartado':'confirmado'}, el ${otro} ${confirmar?'tiene que estar presente':'queda descartado'}.`);
      if(confirmar){porConfirmar.delete(otro);presentesConocidos.add(otro);}
      else{sinExplicar.delete(otro);ausentesConocidos.add(otro);}
    }
  }
  // Las posiciones iguales aportan los mismos buenos. Si la diferencia de B
  // alcanza el número de posiciones modificadas, todas ellas son buenas en
  // el intento con más B y ninguna en el otro.
  for(let j=1;j<intentos.length;j++)for(let i=0;i<j;i++){
    const a=intentos[i], b=intentos[j];
    const cambiadas=[0,1,2,3].filter(k=>a.numero[k]!==b.numero[k]);
    if(!cambiadas.length||Math.abs(a.buenos-b.buenos)!==cambiadas.length)continue;
    const mejor=a.buenos>b.buenos?a:b;
    const nuevas=cambiadas.filter(k=>posicionesPendientes.some(p=>p.posicion===k+1&&p.digito===mejor.numero[k])||porConfirmar.has(mejor.numero[k]));
    if(!nuevas.length)continue;
    const iguales=[0,1,2,3].filter(k=>a.numero[k]===b.numero[k]);
    const contexto=iguales.length?`Los dígitos ${iguales.map(k=>a.numero[k]).join(' y ')} mantuvieron sus posiciones y aportan los mismos buenos en ambos intentos. `:'';
    explicaciones.push(`Al comparar el intento ${i+1} (${a.numero}) con el intento ${j+1} (${b.numero}), pasaste de ${a.buenos} a ${b.buenos} buenos. ${contexto}La diferencia de buenos coincide con las ${cambiadas.length} posiciones que cambiaste. Por eso todas esas posiciones eran correctas en el intento con más buenos: ${cambiadas.map(k=>`${k+1}ª = ${mejor.numero[k]}`).join('; ')}.`);
    cambiadas.forEach(k=>{
      porConfirmar.delete(mejor.numero[k]);
      const p=posicionesPendientes.findIndex(p=>p.posicion===k+1&&p.digito===mejor.numero[k]);
      if(p!==-1)posicionesPendientes.splice(p,1);
    });
  }
  explicaciones.push(...explicarGruposDisjuntos(intentos, sinExplicar, porConfirmar));
  const vistos = new Set(), frecuencia = new Map();
  let total = 0, coberturaExplicada = false;
  for (const [i, intento] of intentos.entries()) {
    total += intento.buenos + intento.regulares;
    for (const d of new Set(intento.numero)) {
      vistos.add(d);
      frecuencia.set(d, (frecuencia.get(d) || 0)+1);
    }
    if (!coberturaExplicada && vistos.size === 10 && total === 4) {
      const repetidos = [...sinExplicar].filter(d => frecuencia.get(d)>1);
      if (repetidos.length) {
        explicaciones.push(`Hasta el intento ${i+1} probaste los diez dígitos y sumaste solo cuatro aciertos (buenos + regulares: ${intentos.slice(0,i+1).map(t=>t.buenos+t.regulares).join(' + ')} = 4). Repetiste ${repetidos.join(', ')}. Si alguno estuviera en el número, lo habrías contado más de una vez: habrías encontrado menos de cuatro dígitos distintos. Pero ya probaste todos. Por eso quedan descartados.`);
        repetidos.forEach(d => sinExplicar.delete(d));
      }
      coberturaExplicada = true;
    }
  }
  // Buscar primero pruebas humanas de las presencias/ausencias aún pendientes.
  // Solo se incorporan como premisas hechos explicados o conocidos antes del turno.
  for(const [pendientes,conocidos,supuesto] of [[sinExplicar,ausentesConocidos,true],[porConfirmar,presentesConocidos,false]]){
    for(const d of [...pendientes]){
      const prueba=probarContradiccionEntrenador(intentos,presentesConocidos,ausentesConocidos,posicionesConocidas,d,supuesto);
      if(!prueba)continue;
      explicaciones.push(prueba);
      pendientes.delete(d);
      conocidos.add(d);
    }
  }
  // Para deducciones sin una regla sencilla, mostrar el intento que eliminó
  // las últimas alternativas, sin revelar ninguna combinación candidata.
  const pendientes = [
    ...[...sinExplicar].map(d => ({texto:`Descartar el ${d}`, alternativa:n=>n.includes(d)})),
    ...[...porConfirmar].map(d => ({texto:`Confirmar el ${d}`, alternativa:n=>!n.includes(d)})),
    ...posicionesPendientes.map(p=>({texto:`Confirmar el ${p.digito} en la posición ${p.posicion}`, alternativa:n=>n[p.posicion-1]!==p.digito}))
  ];
  let anteriores = pendientes.length ? obtenerNumerosPosibles() : [];
  for (const [i,intento] of intentos.entries()) {
    if (!pendientes.length) break;
    const siguientes = anteriores.filter(n=>{
      const r=calcularBuenosRegulares(n,intento.numero);
      return r.buenos===intento.buenos && r.regulares===intento.regulares;
    });
    const resueltos = pendientes.filter(p=>!siguientes.some(p.alternativa));
    if (resueltos.length) {
      explicaciones.push(`Por eliminación: el intento ${i+1} (${intento.numero}) dio ${intento.buenos} B y ${intento.regulares} R. Al combinar esa pista con las anteriores, ya no queda ninguna opción que contradiga estas deducciones: ${resueltos.map(p=>p.texto).join('; ')}.`);
      for(const p of resueltos) pendientes.splice(pendientes.indexOf(p),1);
    }
    anteriores = siguientes;
  }
  return explicaciones;
}
function explicarRelacionesNuevas(intentos, antes, despues) {
  if (!intentos.length || !despues.length || antes.length === despues.length || despues.length === 1) return [];
  const ultimo = intentos[intentos.length-1], aciertos = t=>t.buenos+t.regulares;
  const grupo = ds=>ds.join(' o ');
  // Explicación humana: dos grupos disjuntos con un acierto cada uno,
  // partidos por un tercer intento que tiene exactamente un acierto.
  if(aciertos(ultimo)===1){
    for(let j=intentos.length-2;j>=1;j--){
      const b=intentos[j];
      if(aciertos(b)!==1)continue;
      for(let i=j-1;i>=0;i--){
        const a=intentos[i];
        if(aciertos(a)!==1 || [...a.numero].some(d=>b.numero.includes(d)))continue;
        if([...ultimo.numero].some(d=>!a.numero.includes(d)&&!b.numero.includes(d)))continue;
        const aDentro=[...a.numero].filter(d=>ultimo.numero.includes(d)), aFuera=[...a.numero].filter(d=>!ultimo.numero.includes(d));
        const bDentro=[...b.numero].filter(d=>ultimo.numero.includes(d)), bFuera=[...b.numero].filter(d=>!ultimo.numero.includes(d));
        if(!aDentro.length||!aFuera.length||!bDentro.length||!bFuera.length)continue;
        const tiene=(n,ds)=>ds.some(d=>n.includes(d));
        const casoA=n=>tiene(n,aFuera)&&tiene(n,bDentro);
        const casoB=n=>tiene(n,aDentro)&&tiene(n,bFuera);
        // No repetir una relación ya conocida; ambos escenarios siguen siendo viables.
        if(!antes.some(n=>!casoA(n)&&!casoB(n))||!despues.some(casoA)||!despues.some(casoB)||!despues.every(n=>casoA(n)||casoB(n)))continue;
        return [`En los intentos ${i+1} (${a.numero}) y ${j+1} (${b.numero}) hay un dígito correcto en cada grupo. El intento ${intentos.length} (${ultimo.numero}) contiene parte de ambos grupos, pero solo uno de sus dígitos está presente. Por eso quedan dos escenarios:\n• Si está ${grupo(aFuera)}, también está ${grupo(bDentro)}.\n• Si está ${grupo(aDentro)}, también está ${grupo(bFuera)}.\nEn cada escenario se elige exactamente un dígito de cada grupo indicado. Todavía no sabemos sus posiciones. Cada escenario puede tener restricciones adicionales.`];
      }
    }
  }
  // Otras relaciones: comparar estados de presencia de pares, no enumerar secretos.
  const inciertos=[...'0123456789'].filter(d=>despues.some(n=>n.includes(d))&&despues.some(n=>!n.includes(d)));
  const estados=(ns,a,b)=>ns.reduce((m,n)=>m|(1<<((n.includes(a)?2:0)+(n.includes(b)?1:0))),0);
  const relaciones=[];
  for(let i=0;i<inciertos.length;i++)for(let j=i+1;j<inciertos.length;j++){
    const a=inciertos[i],b=inciertos[j], previo=estados(antes,a,b), actual=estados(despues,a,b);
    if(previo===actual)continue;
    let texto='', prioridad=0;
    if(actual===6){texto=`Entre ${a} y ${b}, exactamente uno está presente.`;prioridad=0;}
    else if(actual===9){texto=`El ${a} y el ${b} aparecen juntos o ninguno aparece.`;prioridad=0;}
    else if((previo&8)&&!(actual&8)){texto=`El ${a} y el ${b} no pueden estar juntos en el secreto.`;prioridad=1;}
    else if((previo&1)&&!(actual&1)){texto=`Al menos uno entre ${a} y ${b} está presente.`;prioridad=1;}
    else if((previo&4)&&!(actual&4)){texto=`Si está el ${a}, también está el ${b}.`;prioridad=2;}
    else if((previo&2)&&!(actual&2)){texto=`Si está el ${b}, también está el ${a}.`;prioridad=2;}
    if(texto)relaciones.push({texto,prioridad});
  }
  relaciones.sort((a,b)=>a.prioridad-b.prioridad);
  return relaciones.length?[`Al comparar todas las opciones compatibles antes y después del último intento, aparecen nuevas relaciones entre dígitos:\n${relaciones.slice(0,3).map(r=>'• '+r.texto).join('\n')}${relaciones.length>3?'\nHay otras relaciones; estas son algunas de las nuevas.':''}`]:[];
}
function explicarAvanceEntrenamiento(intentos, anterior, actual) {
  const {candidatos:antes,presentes:prevPresentes,descartados:prevDescartados,posiciones:prevPosiciones}=anterior;
  const {candidatos:despues,presentes,descartados,posiciones}=actual;
  const cabecera=`Lo nuevo en el intento ${intentos.length} (${intentos[intentos.length-1].numero}):`;
  if(antes.length===despues.length)return [cabecera+' No eliminó ninguna posibilidad. Las deducciones anteriores siguen siendo válidas.'];
  const lineas=[`${cabecera} Pasaste de ${antes.length.toLocaleString('es-AR')} a ${despues.length.toLocaleString('es-AR')} ${despues.length===1?'posibilidad':'posibilidades'}.`];
  if(despues.length===1)return lineas;
  const nuevosPresentes=presentes.filter(d=>!prevPresentes.includes(d));
  const nuevosDescartados=descartados.filter(d=>!prevDescartados.includes(d));
  const nuevasPosiciones=posiciones.filter(p=>!prevPosiciones.some(q=>p.posicion===q.posicion&&p.digito===q.digito));
  if(nuevosPresentes.length)lineas.push('Nuevos confirmados: '+nuevosPresentes.join(', ')+'.');
  if(nuevosDescartados.length)lineas.push('Nuevos descartados: '+nuevosDescartados.join(', ')+'.');
  if(nuevasPosiciones.length)lineas.push('Nuevas posiciones confirmadas: '+nuevasPosiciones.map(p=>p.posicion+'ª = '+p.digito).join('; ')+'.');
  if(!nuevosPresentes.length&&!nuevosDescartados.length&&!nuevasPosiciones.length)lineas.push('Todavía no se confirma ni se descarta ningún dígito adicional, ni se fija una nueva posición.');
  const relaciones=explicarRelacionesNuevas(intentos,antes,despues);
  if(relaciones.length)return [lineas.join(' '),...relaciones];
  // Posiciones ahora imposibles para dígitos aún viables, sin mostrar la solución.
  const restricciones=[];
  for(const d of presentes.concat([...'0123456789'].filter(d=>!presentes.includes(d)&&!descartados.includes(d)))){
    if(posiciones.some(p=>p.digito===d))continue;
    const nuevas=[0,1,2,3].filter(i=>antes.some(n=>n[i]===d)&&!despues.some(n=>n[i]===d));
    if(nuevas.length)restricciones.push(`El ${d} no puede ocupar ${nuevas.length===1?'la posición':'las posiciones'} ${nuevas.map(i=>(i+1)+'ª').join(', ')}.`);
  }
  if(restricciones.length)return [lineas.join(' '),'Nuevas restricciones de posición (algunos ejemplos): '+restricciones.slice(0,3).join(' ')];
  return [lineas.join(' ')];
}
function muestraEquidistante(lista, max) {
  if (lista.length <= max) return lista;
  return Array.from({length:max}, (_,i) => lista[Math.floor(i * (lista.length-1)/(max-1))]);
}
// Solo hablar de promedio cuando el tamaño de los grupos depende de la respuesta.
function cantidadCombinaciones(n) {
  return n===1?'una única combinación':n.toLocaleString('es-AR',{maximumFractionDigits:2})+' combinaciones';
}
function describirResultadoIntento(esperado, peor, total, pasado=false) {
  if(total===1)return pasado?'Ya había una única combinación compatible.':'Ya hay una única combinación compatible.';
  if(esperado===peor){
    if(peor===total)return pasado?'Ninguna respuesta habría reducido las posibilidades.':'Ninguna respuesta reduciría las posibilidades.';
    return (pasado?'Cualquier respuesta habría dejado ':'Cualquier respuesta dejará ')+cantidadCombinaciones(peor)+' compatible'+(peor===1?'':'s')+'.';
  }
  const promedio=esperado.toLocaleString('es-AR',{maximumFractionDigits:2});
  return (pasado?'Antes de jugar, se esperaban ':'Quedarían ')+promedio+' combinaciones en promedio (como máximo '+peor.toLocaleString('es-AR')+').';
}
function describirSugerencia(mejor, total, minimax) {
  if(total===2&&mejor.compatible){
    return 'Probá '+mejor.numero+'. Quedan dos combinaciones posibles, igualmente compatibles con las pistas. Si no acertás, la otra será la solución.';
  }
  const estrategia=minimax?'Minimax: ':'Eficiencia promedio: ';
  return 'Probá '+mejor.numero+'. '+(mejor.esperado===mejor.peor?'':estrategia)+describirResultadoIntento(mejor.esperado,mejor.peor,total)+' '+(mejor.compatible?'También podría ser la solución.':'Es una jugada exploratoria: sirve para obtener información aunque no pueda ser la solución.');
}
function sugerirIntentoInformativo(intentos, candidatos) {
  if (!candidatos.length) return null;
  if (candidatos.length === 1) return {numero:candidatos[0], esperado:1, peor:1, compatible:true};
  const usados = new Set(intentos.map(i => i.numero));
  const conjunto = new Set(candidatos);
  const propuestas = [...new Set([
    ...muestraEquidistante(candidatos.filter(n => !usados.has(n)), 80),
    ...muestraEquidistante(obtenerNumerosPosibles().filter(n => !usados.has(n)), 40)
  ])];
  let mejor = null;
  for (const numero of propuestas) {
    const grupos = new Uint16Array(25);
    for (const candidato of candidatos) {
      const {buenos, regulares} = calcularBuenosRegulares(candidato, numero);
      grupos[buenos*5+regulares]++;
    }
    const suma = grupos.reduce((acc,n)=>acc+n*n,0);
    const peor = Math.max(...grupos);
    const compatible = conjunto.has(numero);
    if (!mejor || suma < mejor.suma || (suma === mejor.suma && (peor < mejor.peor || (peor === mejor.peor && compatible && !mejor.compatible)))) {
      mejor = {numero, suma, peor, esperado:suma/candidatos.length, compatible};
    }
  }
  return mejor;
}
function ocultarDeduccionesAcumuladas() {
  const panel=document.getElementById('deducciones-acumuladas');
  panel.open=false;
  panel.hidden=true;
  document.getElementById('texto-deducciones-acumuladas').textContent='';
}
function resumenDeduccionesAcumuladas(intentos, actual) {
  const {presentes,descartados,posiciones}=actual;
  const deducciones=[];
  if(descartados.length)deducciones.push('No aparecen: '+descartados.join(', ')+'.');
  if(presentes.length)deducciones.push('Están necesariamente: '+presentes.join(', ')+'.');
  if(posiciones.length)deducciones.push('Posiciones confirmadas: '+posiciones.map(p=>p.posicion+'ª = '+p.digito).join('; ')+'.');
  if(!deducciones.length)return 'Todavía no hay dígitos ni posiciones confirmados o descartados individualmente.';
  return [deducciones.join(' '),...explicarDeduccionesEntrenamiento(intentos,descartados,presentes,posiciones)].join('\n\n');
}
function actualizarEntrenador() {
  const panel = document.getElementById('entrenador-logico');
  const activo = esModoEntrenamiento() && !esDesafioSiete() && datosSala?.estado === 'jugando';
  panel.hidden = !activo;
  const firma = activo ? JSON.stringify(obtenerIntentos(datosSala, miRol)) : null;
  if (firma === firmaEntrenador && activo) return;
  firmaEntrenador = firma;
  ocultarDeduccionesAcumuladas();
  sugerenciaEntrenador = null;
  document.getElementById('btn-usar-sugerencia').hidden = true;
  document.getElementById('texto-pista-logica').textContent = 'Pedí una pista cuando la necesites. Las deducciones usan únicamente tus intentos.';
  if (!activo) panel.open = false;
}
function mostrarPistaEntrenamiento(tipo) {
  if (!esModoEntrenamiento() || esDesafioSiete() || datosSala?.estado !== 'jugando') return;
  const intentos = obtenerIntentos(datosSala, miRol).map(({numero,buenos,regulares})=>({numero,buenos,regulares}));
  ocultarDeduccionesAcumuladas();
  const actual = analizarPistasEntrenamiento(intentos);
  const {candidatos,presentes,descartados,posiciones} = actual;
  const salida = document.getElementById('texto-pista-logica');
  const usar = document.getElementById('btn-usar-sugerencia');
  usar.hidden = true;
  sugerenciaEntrenador = null;
  if (!candidatos.length) { salida.textContent = 'Las pistas no son compatibles entre sí. Revisá el historial.'; return; }
  if (tipo === 'analisis') {
    salida.textContent = candidatos.length === 1 ? 'Queda una única combinación compatible. ¡Ya podés deducir el número!' :
      'Quedan '+candidatos.length.toLocaleString('es-AR')+' combinaciones de las 5.040 iniciales. Eliminaste '+Math.round((1-candidatos.length/5040)*100)+' % de las posibilidades.';
    return;
  }
  if (tipo === 'sugerencia') {
    const minimax = document.getElementById('estrategia-entrenador').value === 'minimax';
    const mejor = minimax ? elegirMinimax(intentos,candidatos,obtenerNumerosPosibles()) : sugerirIntentoInformativo(intentos,candidatos);
    if (!mejor) return;
    sugerenciaEntrenador = mejor.numero;
    usar.hidden = false;
    if (candidatos.length === 1) {
      salida.textContent = 'Hay una única solución compatible. Si querés revelarla, presioná Usar sugerencia.';
    } else {
      salida.textContent = describirSugerencia(mejor,candidatos.length,minimax);
    }
    return;
  }
  if (!intentos.length) {
    salida.textContent = 'Empezá con cuatro dígitos distintos. Un buen intento inicial explora cuatro de los diez dígitos; después compará la suma de buenos y regulares.';
    return;
  }
  const anterior = analizarPistasEntrenamiento(intentos.slice(0,-1));
  const avance = explicarAvanceEntrenamiento(intentos, anterior, actual);
  if (candidatos.length === 1) {
    salida.textContent = [...avance, 'Las pistas ya determinan una única solución. Combiná los descartes y las posiciones antes de pedir la sugerencia final.'].join('\n\n');
    return;
  }
  // Explicar únicamente los hechos que se dedujeron con el último intento.
  const nuevosPresentes=presentes.filter(d=>!anterior.presentes.includes(d));
  const nuevosDescartados=descartados.filter(d=>!anterior.descartados.includes(d));
  const nuevasPosiciones=posiciones.filter(p=>!anterior.posiciones.some(q=>q.posicion===p.posicion&&q.digito===p.digito));
  const razones=explicarDeduccionesEntrenamiento(intentos,nuevosDescartados,nuevosPresentes,nuevasPosiciones,anterior);
  salida.textContent=[avance[0],...razones,...avance.slice(1)].join('\n\n');
  // El repaso acumulado queda plegado y se calcula solo al abrirlo.
  document.getElementById('deducciones-acumuladas').hidden=false;
}
document.getElementById('deducciones-acumuladas').addEventListener('toggle',()=>{
  const panel=document.getElementById('deducciones-acumuladas');
  if(!panel.open||panel.hidden||!esModoEntrenamiento()||esDesafioSiete()||datosSala?.estado!=='jugando')return;
  const intentos=obtenerIntentos(datosSala,miRol).map(({numero,buenos,regulares})=>({numero,buenos,regulares}));
  const actual=analizarPistasEntrenamiento(intentos);
  if(actual.candidatos.length<=1){ocultarDeduccionesAcumuladas();return;}
  document.getElementById('texto-deducciones-acumuladas').textContent=resumenDeduccionesAcumuladas(intentos,actual);
});
document.getElementById('btn-pista-logica').addEventListener('click',()=>mostrarPistaEntrenamiento('pista'));
document.getElementById('btn-analizar-candidatos').addEventListener('click',()=>mostrarPistaEntrenamiento('analisis'));
document.getElementById('btn-sugerir-intento').addEventListener('click',()=>mostrarPistaEntrenamiento('sugerencia'));
document.getElementById('estrategia-entrenador').addEventListener('change',()=>{
  ocultarDeduccionesAcumuladas();
  sugerenciaEntrenador=null;
  document.getElementById('btn-usar-sugerencia').hidden=true;
  document.getElementById('texto-pista-logica').textContent='Estrategia cambiada. Pedí una nueva sugerencia cuando quieras.';
});
document.getElementById('btn-usar-sugerencia').addEventListener('click',()=>{
  if (!esModoEntrenamiento() || esDesafioSiete() || datosSala?.estado !== 'jugando' || !sugerenciaEntrenador) return;
  document.querySelectorAll('#intento-inputs .digito-input').forEach((input,i)=>{input.value=sugerenciaEntrenador[i];});
  document.getElementById('texto-pista-logica').textContent = 'Sugerencia cargada. Revisala antes de enviarla.';
  document.getElementById('btn-usar-sugerencia').hidden = true;
  sugerenciaEntrenador = null;
});

// Análisis retrospectivo: solo historial propio, sin acceso al secreto ni al rival.
let firmaAnalisisFinal = null;
let revisionFinal = null;
function analizarPartidaTerminada(intentos) {
  let candidatos = obtenerNumerosPosibles();
  const filas = [];
  const usados = new Set();
  for (const intento of intentos) {
    const {numero,buenos,regulares} = intento;
    if (validarDigitosUnicos(numero) || !Number.isInteger(buenos) || !Number.isInteger(regulares) || buenos < 0 || regulares < 0 || buenos + regulares > 4) return null;
    const antes = candidatos;
    const compatible = antes.includes(numero);
    const repetido = usados.has(numero);
    candidatos = antes.filter(n => {
      const r = calcularBuenosRegulares(n,numero);
      return r.buenos === buenos && r.regulares === regulares;
    });
    if (!candidatos.length) return null;
    const bits = Math.log2(antes.length/candidatos.length);
    filas.push({numero,buenos,regulares,antes:antes.length,despues:candidatos.length,bits,compatible,repetido});
    usados.add(numero);
  }
  return {filas, restantes:candidatos.length};
}
function actualizarAnalisisFinal() {
  const panel = document.getElementById('analisis-final');
  const activo = datosSala?.estado === 'terminado';
  panel.hidden = !activo;
  if (!activo) {
    panel.open = false;
    firmaAnalisisFinal = null;
    revisionFinal = null;
    document.getElementById('resumen-analisis-final').textContent = '';
    document.getElementById('filas-analisis-final').replaceChildren();
    document.getElementById('detalle-analisis-final').textContent = '';
    return;
  }
  const intentos = obtenerIntentos(datosSala,miRol).map(({numero,buenos,regulares})=>({numero,buenos,regulares}));
  const firma = JSON.stringify([miSala,miRol,intentos]);
  if (firma === firmaAnalisisFinal) return;
  firmaAnalisisFinal = firma;
  revisionFinal = analizarPartidaTerminada(intentos);
  const resumen = document.getElementById('resumen-analisis-final');
  const lista = document.getElementById('filas-analisis-final');
  const detalle = document.getElementById('detalle-analisis-final');
  lista.replaceChildren();
  detalle.textContent = 'Seleccioná una jugada para comparar su valor informativo con una alternativa.';
  if (!revisionFinal) { resumen.textContent = 'El historial contiene pistas incompatibles; no se puede analizar de forma fiable.'; return; }
  const {filas,restantes} = revisionFinal;
  if (!filas.length) {resumen.textContent = 'No realizaste intentos en esta partida.';return;}
  const mejor = filas.reduce((a,b)=>b.bits>a.bits?b:a);
  const redundantes = filas.filter(f=>f.antes===f.despues && f.buenos!==4).length;
  resumen.textContent = 'De 5.040 combinaciones a '+restantes.toLocaleString('es-AR')+'. Eliminaste '+((1-restantes/5040)*100).toLocaleString('es-AR',{maximumFractionDigits:2})+' %. '+(mejor.bits>0?'Mayor reducción relativa: '+mejor.numero+' (eliminó '+((1-mejor.despues/mejor.antes)*100).toLocaleString('es-AR',{maximumFractionDigits:1})+' % de las opciones de ese momento). ':'')+'Jugadas sin nueva información: '+redundantes+'.';
  filas.forEach((fila,i)=>{
    const li = document.createElement('li');
    const boton = document.createElement('button');
    boton.type='button'; boton.className='revision-jugada';
    const etiqueta = fila.buenos===4?'Solución encontrada':fila.antes===fila.despues?'Sin información nueva':fila.compatible?'Candidato compatible':'Jugada exploratoria';
    const titulo=document.createElement('strong');titulo.textContent=(i+1)+'. '+fila.numero+' · '+fila.buenos+' B / '+fila.regulares+' R';
    const texto=document.createElement('span');texto.textContent=fila.antes.toLocaleString('es-AR')+' → '+fila.despues.toLocaleString('es-AR')+' · '+etiqueta;
    const barra=document.createElement('progress');barra.max=fila.antes;barra.value=fila.antes-fila.despues;barra.setAttribute('aria-label','Proporción eliminada');
    boton.append(titulo,texto,barra);
    boton.addEventListener('click',()=>explicarJugadaFinal(i,firma));
    li.append(boton);lista.append(li);
  });
}
function explicarJugadaFinal(i,firma) {
  if (datosSala?.estado!=='terminado' || firma!==firmaAnalisisFinal || !revisionFinal?.filas[i]) return;
  const fila=revisionFinal.filas[i];
  const previos=obtenerIntentos(datosSala,miRol).slice(0,i).map(({numero,buenos,regulares})=>({numero,buenos,regulares}));
  const candidatos=obtenerCandidatosPorPistas(previos);
  const grupos=new Uint16Array(25);
  for(const n of candidatos) {const r=calcularBuenosRegulares(n,fila.numero);grupos[r.buenos*5+r.regulares]++;}
  const esperado=grupos.reduce((a,n)=>a+n*n,0)/candidatos.length;
  const alternativa=sugerirIntentoInformativo(previos,candidatos);
  const fmt=n=>n.toLocaleString('es-AR',{maximumFractionDigits:2});
  const peor=Math.max(...grupos);
  let texto=(fila.antes===fila.despues?(fila.antes===1?'El intento mantuvo la única posibilidad. ':'El intento mantuvo las '+fmt(fila.antes)+' posibilidades. '):'Tu intento redujo las posibilidades de '+fmt(fila.antes)+' a '+fmt(fila.despues)+' ('+fmt(fila.bits)+' '+(fila.bits===1?'bit':'bits')+' de información). ')+describirResultadoIntento(esperado,peor,candidatos.length,true)+' ';
  if(esperado!==peor)texto+='El cálculo supone que todas las combinaciones eran igualmente probables. ';
  if(fila.repetido) texto+='Repetiste un intento: las mismas pistas no aportan información nueva. ';
  else if(!fila.compatible) texto+='No podía ser la solución, pero una jugada exploratoria puede ser útil. ';
  if(alternativa && alternativa.esperado+1e-9<esperado) texto+='Una alternativa evaluada era '+alternativa.numero+'. '+describirResultadoIntento(alternativa.esperado,alternativa.peor,candidatos.length,true)+' No garantiza acertar ni es necesariamente óptima.';
  else if(esperado>1) texto+='No se encontró una alternativa más informativa entre las evaluadas.';
  document.getElementById('detalle-analisis-final').textContent=texto;
}
document.getElementById('btn-analizar-partida').addEventListener('click',()=>{
  if(datosSala?.estado!=='terminado')return;
  revisandoPartidaTerminada=true;
  overlayResultado.classList.add('oculto');
  if(esModoLegendario()) {leyendaRevisionActivada=true;renderizarJuego();}
  actualizarAnalisisFinal();
  const panel=document.getElementById('analisis-final');
  panel.open=true;panel.querySelector('summary').focus();panel.scrollIntoView({block:'nearest'});
});
// Archivo personal: resultados locales, sin nombres de rivales ni secretos separados.
const HISTORIAL_PREFIJO = 'numeritos:historial:v1:';
// Favoritos separados del historial inmutable: marcar o quitar no altera estadísticas.
const FAVORITAS_PREFIJO='numeritos:favorita:v1:';
let idHistorialActual=null;
function leerFavorita(id){
  if(!id)return null;
  try{return JSON.parse(LS.getItem(FAVORITAS_PREFIJO+id)||'null');}catch{return null;}
}
function normalizarRecuerdo(r){
  if(!r || typeof r!=='object')return null;
  const numero=n=>typeof n==='string'&&!validarDigitosUnicos(n)?n:null;
  const nombre=n=>typeof n==='string'?n.slice(0,12):'';
  const intentos=Array.isArray(r.intentosOponente)?r.intentosOponente.map(i=>{
    if(!i||!numero(i.numero)||!Number.isInteger(i.buenos)||!Number.isInteger(i.regulares)||i.buenos<0||i.regulares<0||i.buenos+i.regulares>4)throw Error('Recuerdo inválido.');
    return {numero:i.numero,buenos:i.buenos,regulares:i.regulares};
  }):[];
  return {nombrePropio:nombre(r.nombrePropio),nombreOponente:nombre(r.nombreOponente),secretoPropio:numero(r.secretoPropio),secretoOponente:numero(r.secretoOponente),intentosOponente:intentos};
}
function recuerdoActual(){
  if(datosSala?.estado!=='terminado'||!miRol)return null;
  const op=obtenerRolOponente(miRol), propio=datosSala[miRol], rival=datosSala[op];
  return normalizarRecuerdo({
    nombrePropio:propio?.nombre,nombreOponente:rival?.nombre,
    secretoPropio:esModoLegendario()?datosSala.secretoComun:propio?.secreto,
    secretoOponente:esModoLegendario()?datosSala.secretoComun:rival?.secreto,
    intentosOponente:obtenerIntentos(datosSala,op)
  });
}
function cambiarFavorita(id,recuerdo=null){
  if(!id||!LS.getItem(HISTORIAL_PREFIJO+id))throw Error('No se encontró la partida en el historial.');
  const clave=FAVORITAS_PREFIJO+id;
  if(leerFavorita(id)){LS.removeItem(clave);return false;}
  LS.setItem(clave,JSON.stringify({recuerdo:normalizarRecuerdo(recuerdo)}));
  return true;
}
function actualizarBotonGuardar(){
  const btn=document.getElementById('btn-guardar-partida');
  const guardada=Boolean(leerFavorita(idHistorialActual));
  btn.disabled=!idHistorialActual||!LS.getItem(HISTORIAL_PREFIJO+idHistorialActual);
  btn.textContent=guardada?'★ Partida guardada · quitar marca':'☆ Guardar partida';
  btn.setAttribute('aria-pressed',String(guardada));
}
document.getElementById('btn-guardar-partida').addEventListener('click',()=>{
  const estado=document.getElementById('estado-guardar-partida');
  if(datosSala?.estado!=='terminado')return;
  try{
    const guardada=cambiarFavorita(idHistorialActual,recuerdoActual());
    estado.textContent=guardada?'Partida guardada en tus favoritas.':'Marca retirada. La partida sigue en el historial.';
    actualizarBotonGuardar();
  }catch(error){estado.textContent='No se pudo guardar: '+error.message;}
});

const SEGUIMIENTO_PREFIJO = 'numeritos:seguimiento:v1:';
const MODOS_HISTORIAL = {entrenamiento:'Entrenamiento',desafioSiete:'Desafío de siete',maquina:'Máquina',online:'Multijugador',legendarioLocal:'Legendario · Máquina',legendarioOnline:'Legendario · Online'};
let paginaHistorial=0;
const TAM_PAGINA_HISTORIAL=10;
function claveSeguimientoOnline() {
  return SEGUIMIENTO_PREFIJO+LS.getItem('onlineUid')+':'+miSala+':'+miRol;
}
function iniciarRegistroOnline() {
  try { LS.setItem(claveSeguimientoOnline(),JSON.stringify({id:generarId(),terminado:false})); } catch {}
}
function identificarRegistroOnline(terminado,firma) {
  const clave=claveSeguimientoOnline();
  let seguimiento;
  try {seguimiento=JSON.parse(LS.getItem(clave)||'null');} catch {}
  if(!seguimiento || (seguimiento.terminado && (!terminado || (firma && seguimiento.firma && firma!==seguimiento.firma)))) seguimiento={id:generarId(),terminado:false};
  if(terminado){seguimiento.terminado=true;seguimiento.firma=firma;}
  LS.setItem(clave,JSON.stringify(seguimiento));
  return seguimiento.id;
}
function registrarEvolucionHistorial() {
  idHistorialActual=null;
  if(!datosSala || !miRol)return;
  try {
    const terminado=datosSala.estado==='terminado';
    if(!terminado) {
      if(!esPartidaLocal() && onlineUid) identificarRegistroOnline(false,null);
      return;
    }
    const intentos=obtenerIntentos(datosSala,miRol).map(({numero,buenos,regulares})=>({numero,buenos,regulares}));
    const revision=analizarPartidaTerminada(intentos);
    if(!revision)return;
    const modo=esDesafioSiete()?'desafioSiete':esModoEntrenamiento()?'entrenamiento':esModoMaquina()?'maquina':esModoLegendario()?(esPartidaLocal()?'legendarioLocal':'legendarioOnline'):'online';
    const resultado=modo==='entrenamiento'?'completado':datosSala.ganador===miRol?'victoria':datosSala.ganador==='empate'?'empate':'derrota';
    const firma=JSON.stringify([resultado,intentos,datosSala.ronda]);
    const id=esPartidaLocal()?datosSala.idHistorial:identificarRegistroOnline(true,firma);
    if(!id)return;
    idHistorialActual=id;
    const clave=HISTORIAL_PREFIJO+id;
    if(LS.getItem(clave)!==null)return;
    LS.setItem(clave,JSON.stringify({id,fecha:new Date().toISOString(),modo,resultado,dificultad:esPartidaLocal()&&modo!=='entrenamiento'?datosSala.dificultadMaquina||null:null,intentos,restantes:revision.restantes,resuelto:intentos.some(i=>i.buenos===4)}));
    document.getElementById('estado-historial').textContent='';
    solicitarSyncHistorial();
  }catch{document.getElementById('estado-historial').textContent='No se pudo guardar el resultado en este dispositivo.';}
}
function leerHistorialPersonal() {
  const registros=[];
  for(let i=0;i<LS.length;i++){
    const clave=LS.key(i);
    if(!clave?.startsWith(HISTORIAL_PREFIJO))continue;
    try{
      const r=JSON.parse(LS.getItem(clave));
      if(r && Object.hasOwn(MODOS_HISTORIAL,r.modo) && ['completado','victoria','derrota','empate'].includes(r.resultado) && Array.isArray(r.intentos) && Number.isFinite(Date.parse(r.fecha)))registros.push(r);
    }catch{}
  }
  return registros.sort((a,b)=>b.fecha.localeCompare(a.fecha)||b.id.localeCompare(a.id));
}
const formatoHistorial=n=>n.toLocaleString('es-AR',{maximumFractionDigits:1});
const ETIQUETAS_RESULTADO={completado:'Completado',victoria:'Victoria',derrota:'Derrota',empate:'Empate'};
function mostrarHistorialPersonal(){
  const filtro=document.getElementById('filtro-historial').value;
  const todos=leerHistorialPersonal();
  const dificultad=document.getElementById('filtro-dificultad-historial');
  const permiteDificultad=['maquina','legendarioLocal'].includes(filtro);
  dificultad.disabled=!permiteDificultad;
  if(!permiteDificultad)dificultad.value='todas';
  const soloFavoritas=document.getElementById('filtro-favoritas').checked;
  const registros=todos.filter(r=>(filtro==='todos'||r.modo===filtro)&&(dificultad.value==='todas'||r.dificultad===dificultad.value)&&(!soloFavoritas||leerFavorita(r.id)));
  const stats=document.getElementById('estadisticas-historial');
  const lista=document.getElementById('lista-historial');
  const grafico=document.getElementById('grafico-historial');
  const detalle=document.getElementById('revision-historica');
  detalle.hidden=true;detalle.replaceChildren();
  stats.replaceChildren();lista.replaceChildren();grafico.replaceChildren();
  // Las estadísticas nunca promedian entrenamiento con competición.
  for(const grupo of [registros.filter(r=>r.modo==='entrenamiento'),registros.filter(r=>r.modo==='desafioSiete'),registros.filter(r=>!['entrenamiento','desafioSiete'].includes(r.modo))]){
    if(!grupo.length)continue;
    const entreno=grupo[0].modo==='entrenamiento';
    const resueltos=grupo.filter(r=>r.resuelto);
    const promedio=resueltos.length?resueltos.reduce((n,r)=>n+r.intentos.length,0)/resueltos.length:null;
    const mejor=resueltos.length?Math.min(...resueltos.map(r=>r.intentos.length)):null;
    const victorias=grupo.filter(r=>r.resultado==='victoria').length;
    const empates=grupo.filter(r=>r.resultado==='empate').length;
    const derrotas=grupo.filter(r=>r.resultado==='derrota').length;
    const section=document.createElement('section');section.className='stats-grupo';
    const titulo=document.createElement('h3');titulo.textContent=entreno?'Entrenamiento (ayudas opcionales)':grupo[0].modo==='desafioSiete'?'Desafío de siete (sin ayudas)':'Competición';
    const resumen=document.createElement('p');resumen.textContent=grupo.length+' partidas · '+(entreno?'Completadas: '+grupo.length:victorias+' victorias · '+empates+' empates · '+derrotas+' derrotas · '+formatoHistorial(victorias/grupo.length*100)+' % victorias');
    const rendimiento=document.createElement('p');rendimiento.textContent=promedio===null?'Aún no descubriste un número en este grupo.':'Promedio al resolver: '+formatoHistorial(promedio)+' intentos · Mejor marca: '+mejor;
    section.append(titulo,resumen,rendimiento);stats.append(section);
  }
  if(!registros.length)stats.textContent=soloFavoritas?'Todavía no hay partidas guardadas en esta selección.':'Todavía no hay partidas terminadas en esta selección.';
  const comparables=filtro!=='todos'?registros.filter(r=>r.resuelto).slice(0,10).reverse():[];
  if(comparables.length){
    const max=Math.max(...comparables.map(r=>r.intentos.length),1);
    const titulo=document.createElement('h3');titulo.textContent='Últimas '+comparables.length+' partidas resueltas · intentos (menos es mejor)';grafico.append(titulo);
    comparables.forEach((r,i)=>{
      const fila=document.createElement('div');fila.className='historial-barra';
      const etiqueta=document.createElement('span');etiqueta.textContent=(i+1)+'. '+r.intentos.length;
      const barra=document.createElement('progress');barra.max=max;barra.value=r.intentos.length;barra.setAttribute('aria-label',r.intentos.length+' intentos');fila.append(etiqueta,barra);grafico.append(fila);
    });
  }else grafico.textContent=filtro==='todos'?'Elegí un modo para ver su evolución de intentos.':'Todavía no hay partidas resueltas para graficar.';
  const paginas=Math.max(1,Math.ceil(registros.length/TAM_PAGINA_HISTORIAL));
  paginaHistorial=Math.min(paginaHistorial,paginas-1);
  registros.slice(paginaHistorial*TAM_PAGINA_HISTORIAL,(paginaHistorial+1)*TAM_PAGINA_HISTORIAL).forEach(r=>{
    const boton=document.createElement('button');boton.type='button';boton.className='revision-jugada';
    const favorita=leerFavorita(r.id);
    const titulo=document.createElement('strong');titulo.textContent=(favorita?'★ ':'')+MODOS_HISTORIAL[r.modo]+' · '+ETIQUETAS_RESULTADO[r.resultado]+(favorita?.recuerdo?.nombreOponente&&!['entrenamiento','desafioSiete'].includes(r.modo)?' · '+favorita.recuerdo.nombreOponente:'');
    const texto=document.createElement('span');texto.textContent=new Date(r.fecha).toLocaleString('es-AR')+' · '+r.intentos.length+' intentos'+(r.dificultad?' · '+r.dificultad:'');
    boton.append(titulo,texto);boton.addEventListener('click',()=>revisarHistorialPersonal(r));lista.append(boton);
  });
  document.getElementById('pagina-historial').textContent=(paginaHistorial+1)+' / '+paginas;
  document.getElementById('historial-anterior').disabled=paginaHistorial===0;
  document.getElementById('historial-siguiente').disabled=paginaHistorial+1>=paginas;
}
function revisarHistorialPersonal(r) {
  const panel=document.getElementById('revision-historica');panel.replaceChildren();panel.hidden=false;
  const titulo=document.createElement('h3');titulo.textContent=MODOS_HISTORIAL[r.modo]+' · '+ETIQUETAS_RESULTADO[r.resultado];panel.append(titulo);
  const fecha=document.createElement('p');fecha.textContent=new Date(r.fecha).toLocaleString('es-AR')+' · '+r.intentos.length+' intentos';panel.append(fecha);
  const favorita=leerFavorita(r.id);
  const guardar=document.createElement('button');guardar.type='button';guardar.className='btn-mini';guardar.id='btn-favorita-historial';guardar.textContent=favorita?'★ Quitar marca de guardada':'☆ Guardar partida';guardar.setAttribute('aria-pressed',String(Boolean(favorita)));
  const estado=document.createElement('p');estado.setAttribute('role','status');
  guardar.addEventListener('click',()=>{
    try{cambiarFavorita(r.id);mostrarHistorialPersonal();revisarHistorialPersonal(r);document.getElementById('btn-favorita-historial')?.focus();}
    catch(error){estado.textContent='No se pudo guardar: '+error.message;}
  });
  panel.append(guardar,estado);
  const recuerdo=favorita?.recuerdo;
  if(recuerdo){
    const info=document.createElement('p');
    info.textContent=[recuerdo.nombrePropio,recuerdo.nombreOponente].filter(Boolean).join(' · ')+
      (recuerdo.secretoPropio?' | Tu número: '+recuerdo.secretoPropio:'')+
      (recuerdo.secretoOponente?' | Número objetivo: '+recuerdo.secretoOponente:'');
    panel.append(info);
    if(recuerdo.intentosOponente.length){
      const h=document.createElement('h3');h.textContent='Intentos de '+(recuerdo.nombreOponente||'tu oponente');panel.append(h);
      const lista=document.createElement('ol');
      for(const i of recuerdo.intentosOponente){const li=document.createElement('li');li.textContent=i.numero+' · '+i.buenos+' B / '+i.regulares+' R';lista.append(li);}
      panel.append(lista);
    }
  }else if(favorita){
    const aviso=document.createElement('p');aviso.textContent='Registro anterior: se conservan tus intentos. No hay una copia completa del duelo.';panel.append(aviso);
  }
  const hPropio=document.createElement('h3');hPropio.textContent='Tus intentos';panel.append(hPropio);
  const revision=analizarPartidaTerminada(r.intentos);
  if(!revision){panel.append('Historial incompatible.');return;}
  const resumen=document.createElement('p');resumen.textContent='5.040 → '+revision.restantes.toLocaleString('es-AR')+' '+(revision.restantes===1?'posibilidad':'posibilidades')+' · '+formatoHistorial(Math.log2(5040/revision.restantes))+' bits de información.';panel.append(resumen);
  const detalle=document.createElement('p');detalle.setAttribute('role','status');detalle.textContent='Seleccioná un intento para revisar su estrategia.';
  revision.filas.forEach((f,i)=>{
    const boton=document.createElement('button');boton.type='button';boton.className='revision-jugada';boton.textContent=(i+1)+'. '+f.numero+' · '+f.buenos+' B / '+f.regulares+' R · '+f.antes.toLocaleString('es-AR')+' → '+f.despues.toLocaleString('es-AR')+(f.antes===f.despues?' · Sin información nueva':'');
    boton.addEventListener('click',()=>{
      const previos=r.intentos.slice(0,i);
      const candidatos=obtenerCandidatosPorPistas(previos);
      const alternativa=sugerirIntentoInformativo(previos,candidatos);
      const grupos=new Uint16Array(25);
      for(const n of candidatos){const v=calcularBuenosRegulares(n,f.numero);grupos[v.buenos*5+v.regulares]++;}
      const esperado=grupos.reduce((a,n)=>a+n*n,0)/candidatos.length;
      detalle.textContent='Información obtenida: '+formatoHistorial(f.bits)+' '+(f.bits===1?'bit':'bits')+'. '+describirResultadoIntento(esperado,Math.max(...grupos),candidatos.length,true)+(alternativa&&alternativa.esperado+1e-9<esperado?' Alternativa evaluada: '+alternativa.numero+'. '+describirResultadoIntento(alternativa.esperado,alternativa.peor,candidatos.length,true):esperado>1?' No se encontró una alternativa más informativa entre las evaluadas.':'');
    });
    panel.append(boton);
  });
  panel.append(detalle);panel.scrollIntoView({block:'nearest'});
}
document.getElementById('btn-historial-personal').addEventListener('click',()=>{
  if(!pantallas.lobby.classList.contains('activa'))return;
  document.getElementById('filtro-favoritas').checked=false;
  paginaHistorial=0;mostrarHistorialPersonal();document.getElementById('dialogo-historial').showModal();
});
document.getElementById('btn-partidas-guardadas').addEventListener('click',()=>{
  if(!pantallas.lobby.classList.contains('activa'))return;
  document.getElementById('btn-historial-personal').click();
  document.getElementById('filtro-historial').value='todos';
  document.getElementById('filtro-favoritas').checked=true;paginaHistorial=0;mostrarHistorialPersonal();
});
document.getElementById('filtro-favoritas').addEventListener('change',()=>{paginaHistorial=0;mostrarHistorialPersonal();});
document.getElementById('cerrar-historial').addEventListener('click',()=>document.getElementById('dialogo-historial').close());
document.getElementById('filtro-historial').addEventListener('change',()=>{paginaHistorial=0;document.getElementById('filtro-dificultad-historial').value='todas';mostrarHistorialPersonal();});
document.getElementById('filtro-dificultad-historial').addEventListener('change',()=>{paginaHistorial=0;mostrarHistorialPersonal();});
document.getElementById('historial-anterior').addEventListener('click',()=>{paginaHistorial=Math.max(0,paginaHistorial-1);mostrarHistorialPersonal();});
document.getElementById('historial-siguiente').addEventListener('click',()=>{paginaHistorial++;mostrarHistorialPersonal();});
document.getElementById('btn-exportar-historial').addEventListener('click',()=>{
  const partidas=leerHistorialPersonal();
  const favoritas=partidas.filter(r=>leerFavorita(r.id)).map(r=>({id:r.id,...leerFavorita(r.id)}));
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,partidas,favoritas},null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='numeritos-historial.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
// Importación de respaldos: se valida todo antes de escribir, y nunca se reemplazan datos.
let importacionPendiente=null;
let favoritasImportacionPendiente=[];
let generacionImportacion=0;
const MAX_RESPALDO_BYTES=5*1024*1024;
function normalizarRegistroHistorial(r) {
  if(!r || typeof r!=='object' || typeof r.id!=='string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(r.id) ||
    !Object.hasOwn(MODOS_HISTORIAL,r.modo) || !Object.hasOwn(ETIQUETAS_RESULTADO,r.resultado) ||
    typeof r.fecha!=='string' || !Number.isFinite(Date.parse(r.fecha)) || !Array.isArray(r.intentos) ||
    (r.dificultad!=null && !['facil','media','dificil'].includes(r.dificultad)))throw Error('Registro de partida inválido.');
  const intentos=r.intentos.map((i,index)=>{
    if(!i || typeof i.numero!=='string' || validarDigitosUnicos(i.numero) ||
      !Number.isInteger(i.buenos) || !Number.isInteger(i.regulares) || i.buenos<0 || i.regulares<0 ||
      i.buenos+i.regulares>4 || (i.buenos===4 && index!==r.intentos.length-1))throw Error('Intento inválido.');
    return {numero:i.numero,buenos:i.buenos,regulares:i.regulares};
  });
  const resuelto=intentos.some(i=>i.buenos===4);
  if((r.modo==='entrenamiento' && (r.resultado!=='completado'||!resuelto)) ||
    (r.modo!=='entrenamiento' && r.resultado==='completado') ||
    (r.modo==='desafioSiete' && (intentos.length>7 || (r.resultado==='victoria'?!resuelto:r.resultado!=='derrota'||resuelto||intentos.length!==7))))throw Error('Resultado incompatible con la modalidad.');
  // Recalcular la información en vez de confiar en los totales declarados en el archivo.
  const revision=analizarPartidaTerminada(intentos);
  if(!revision)throw Error('Las pistas de una partida son incompatibles.');
  return {id:r.id,fecha:new Date(r.fecha).toISOString(),modo:r.modo,resultado:r.resultado,dificultad:r.dificultad||null,intentos,restantes:revision.restantes,resuelto};
}
function firmaRegistroHistorial(r){
  return JSON.stringify([r.id,r.fecha,r.modo,r.resultado,r.dificultad||null,r.intentos.map(i=>[i.numero,i.buenos,i.regulares]),r.restantes,r.resuelto]);
}
function prepararFusionHistorial(registros) {
  let duplicados=0,conflictos=0;
  const nuevos=[];
  for(const r of registros){
    const existente=LS.getItem(HISTORIAL_PREFIJO+r.id);
    if(existente===null){nuevos.push(r);continue;}
    try{
      if(firmaRegistroHistorial(normalizarRegistroHistorial(JSON.parse(existente)))===firmaRegistroHistorial(r))duplicados++;
      else conflictos++;
    }catch{conflictos++;}
  }
  return {nuevos,duplicados,conflictos};
}
function informarImportacion(texto){document.getElementById('estado-importacion-historial').textContent=texto;}
function limpiarImportacion(){
  generacionImportacion++;
  importacionPendiente=null;
  favoritasImportacionPendiente=[];
  document.getElementById('archivo-historial').value='';
  document.getElementById('confirmar-importacion-historial').hidden=true;
  document.getElementById('cancelar-importacion-historial').hidden=true;
}
document.getElementById('btn-importar-historial').addEventListener('click',()=>document.getElementById('archivo-historial').click());
document.getElementById('archivo-historial').addEventListener('change',async e=>{
  const archivo=e.target.files?.[0];
  limpiarImportacion();
  const generacion=generacionImportacion;
  if(!archivo)return;
  informarImportacion('Validando respaldo…');
  document.getElementById('cancelar-importacion-historial').hidden=false;
  try{
    if(archivo.size>MAX_RESPALDO_BYTES)throw Error('El archivo supera los 5 MB.');
    const datos=JSON.parse(await archivo.text());
    if(!datos || datos.version!==1 || !Array.isArray(datos.partidas))throw Error('Formato de respaldo no reconocido (se requiere versión 1).');
    const unicos=new Map();
    for(let i=0;i<datos.partidas.length;i++){
      if(generacion!==generacionImportacion)return;
      let r;
      try{r=normalizarRegistroHistorial(datos.partidas[i]);}catch(error){throw Error('Partida '+(i+1)+': '+error.message);}
      if(unicos.has(r.id) && firmaRegistroHistorial(unicos.get(r.id))!==firmaRegistroHistorial(r))throw Error('El respaldo contiene registros diferentes con el mismo identificador.');
      unicos.set(r.id,r);
      if(i%20===19)await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(generacion!==generacionImportacion)return;
    const registros=[...unicos.values()];
    const {nuevos,duplicados,conflictos}=prepararFusionHistorial(registros);
    importacionPendiente=registros;
    if(datos.favoritas!==undefined&&!Array.isArray(datos.favoritas))throw Error('Formato de favoritas inválido.');
    const marcas=new Map();
    for(const marca of datos.favoritas||[]){
      if(!marca||!unicos.has(marca.id))throw Error('Favorita sin partida correspondiente.');
      marcas.set(marca.id,{id:marca.id,recuerdo:normalizarRecuerdo(marca.recuerdo)});
    }
    favoritasImportacionPendiente=[...marcas.values()].filter(m=>!leerFavorita(m.id));
    const pendientes=nuevos.length||favoritasImportacionPendiente.length;
    informarImportacion(nuevos.length+' nuevas · '+duplicados+' ya guardadas · '+conflictos+' en conflicto. '+(favoritasImportacionPendiente.length?favoritasImportacionPendiente.length+' favoritas por recuperar. ':'')+(conflictos?'Los registros existentes se conservarán. ':'')+(pendientes?'Confirmá para importar.':'No hay registros nuevos.'));
    document.getElementById('confirmar-importacion-historial').hidden=!pendientes;
  }catch(error){
    if(generacion!==generacionImportacion)return;
    limpiarImportacion();
    informarImportacion('No se importó nada. '+(error instanceof SyntaxError?'El archivo no contiene JSON válido.':error.message));
  }
});
document.getElementById('cancelar-importacion-historial').addEventListener('click',()=>{limpiarImportacion();informarImportacion('Importación cancelada.');});
document.getElementById('dialogo-historial').addEventListener('close',()=>{limpiarImportacion();informarImportacion('');});
document.getElementById('confirmar-importacion-historial').addEventListener('click',()=>{
  if(!importacionPendiente)return;
  const registros=importacionPendiente;
  const marcas=favoritasImportacionPendiente;
  limpiarImportacion();
  let importadas=0,omitidas=0;
  try{
    // Revisar nuevamente los identificadores por si cambió el historial entre la vista previa y la confirmación.
    for(const r of registros){
      const clave=HISTORIAL_PREFIJO+r.id;
      if(LS.getItem(clave)!==null){omitidas++;continue;}
      LS.setItem(clave,JSON.stringify(r));importadas++;
    }
    let recuperadas=0;
    const porId=new Map(registros.map(r=>[r.id,r]));
    for(const marca of marcas){
      const local=LS.getItem(HISTORIAL_PREFIJO+marca.id);
      if(!local||leerFavorita(marca.id))continue;
      if(firmaRegistroHistorial(normalizarRegistroHistorial(JSON.parse(local)))!==firmaRegistroHistorial(porId.get(marca.id)))continue;
      LS.setItem(FAVORITAS_PREFIJO+marca.id,JSON.stringify({recuerdo:marca.recuerdo}));recuperadas++;
    }
    informarImportacion('Importación completada: '+importadas+' nuevas, '+omitidas+' omitidas.'+(recuperadas?' '+recuperadas+' favoritas recuperadas.':''));
  }catch{informarImportacion('No se pudo completar la importación (almacenamiento no disponible o lleno). Se agregaron '+importadas+' partidas; podés reintentar el mismo archivo sin duplicarlas.');}
  paginaHistorial=0;mostrarHistorialPersonal();
  if(importadas)solicitarSyncHistorial();
});

// Identidad separada de la sesión anónima de juego. Sin inicializar Firebase offline.
const SYNC_UID_KEY='numeritos:sync:uid:v1';
const SYNC_PAUSA_KEY='numeritos:sync:pausa:v1';
const SYNC_ULTIMA_KEY='numeritos:sync:ultima:v1';
let syncApi=null,syncInicializando=null,syncOcupado=false,syncTimer=null;
let restauracionGoogle=null, persistenciaGoogleLimitada=false;
let inicioLocalCompleto=false;
function conLimiteAuth(promesa,ms=12000){let timer;return Promise.race([promesa,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('La recuperación de Google tardó demasiado.')),ms);})]).finally(()=>clearTimeout(timer));}
let syncFirmaConfirmada=null,syncNecesitaComprobar=true,syncHuboError=false,syncRepetir=false;
const SYNC_INTERVALO=60000;
// Las partidas son append-only: la firma de IDs detecta nuevas partidas incluso entre pestañas.
function firmaHistorialLocal(registros=leerHistorialPersonal()){
  return JSON.stringify(registros.map(r=>r.id).sort());
}
function syncPendiente(){
  return syncNecesitaComprobar||syncHuboError||syncFirmaConfirmada!==firmaHistorialLocal();
}
function solicitarSyncHistorial(){
  syncNecesitaComprobar=true;
  mostrarCuentaSync();
  programarSyncHistorial();
}
function estadoSync(texto){document.getElementById('estado-sync-historial').textContent=texto;}
function mostrarCuentaSync(){
  const user=syncApi?.auth.currentUser;
  const uid=LS.getItem(SYNC_UID_KEY);
  const vinculada=Boolean(uid);
  document.getElementById('cuenta-sync-historial').textContent=user?(user.email||'Cuenta Google conectada')+(persistenciaGoogleLimitada?' · El navegador limita la persistencia de sesión.':''):restauracionGoogle?'Recuperando sesión de Google…':vinculada?'Historial vinculado a una cuenta Google.':'Sin cuenta vinculada.';
  document.getElementById('btn-google-historial').hidden=Boolean(user);
  document.getElementById('btn-sync-historial').hidden=!user;
  document.getElementById('btn-pausar-sync').hidden=!user;
  const boton=document.getElementById('btn-sync-historial');
  const pendiente=syncPendiente();
  const pausada=LS.getItem(SYNC_PAUSA_KEY)==='1';
  boton.disabled=!user||syncOcupado||!navigator.onLine||(!pendiente&&!pausada&&vinculada);
  boton.textContent=syncOcupado?'Sincronizando…':!navigator.onLine?'Sin conexión':pausada?'Reanudar sincronización':!vinculada?'Sincronizar':!pendiente?'Sin cambios':'Sincronizar';
  for(const id of ['btn-google-historial','btn-pausar-sync'])document.getElementById(id).disabled=syncOcupado||!navigator.onLine;
  const resumen=document.getElementById('sync-resumen-lobby');
  resumen.hidden=!vinculada&&!user;
  if(user&&!vinculada){resumen.textContent='☁ Google conectado · Vinculá tu historial una sola vez';return;}
  resumen.textContent=pausada?'☁ Sincronización pausada':!navigator.onLine?'☁ Offline · historial local disponible':syncOcupado?'☁ Sincronizando historial…':!user?'☁ Recuperando sesión de Google…':syncHuboError?'☁ Sincronización pendiente · revisar historial':pendiente?'☁ Historial pendiente de sincronizar':'☁ Historial sincronizado';
  if(vinculada&&!user&&!syncOcupado&&navigator.onLine&&!pausada&&syncHuboError)resumen.textContent='☁ Revisá la sesión de Google en tu historial';
}
async function cargarSyncHistorial(){
  if(!navigator.onLine)throw Error('Sin conexión. Tu historial sigue disponible en este dispositivo.');
  if(syncApi)return syncApi;
  if(syncInicializando)return syncInicializando;
  syncInicializando=(async()=>{
    const [app,auth]=await conLimiteAuth(Promise.all([
      import('https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js')
    ]));
    const nombre='numeritos-historial';
    const instancia=app.getApps().find(a=>a.name===nombre)||app.initializeApp(firebaseConfig,nombre);
    const sesion=auth.getAuth(instancia);
    sesion.useDeviceLanguage?.();
    // Como Lumina, pedir persistencia local sin perder una sesión recuperada si el navegador la limita.
    try{await conLimiteAuth(auth.setPersistence(sesion,auth.browserLocalPersistence));}
    catch{
      persistenciaGoogleLimitada=true;
      if(auth.browserSessionPersistence)try{await conLimiteAuth(auth.setPersistence(sesion,auth.browserSessionPersistence));}catch{}
    }
    await conLimiteAuth(sesion.authStateReady());
    syncApi={auth:sesion,login:auth.signInWithPopup,logout:auth.signOut,provider:auth.GoogleAuthProvider};
    auth.onAuthStateChanged(sesion,()=>{mostrarCuentaSync();if(!syncOcupado&&!restauracionGoogle&&sesion.currentUser?.uid===LS.getItem(SYNC_UID_KEY)&&LS.getItem(SYNC_PAUSA_KEY)!=='1')solicitarSyncHistorial();});
    mostrarCuentaSync();
    return syncApi;
  })().finally(()=>{syncInicializando=null;});
  return syncInicializando;
}
// Restaurar la identidad de Google es independiente de haber vinculado datos.
function restaurarSesionGoogle(){
  if(!inicioLocalCompleto||!navigator.onLine||LS.getItem(SYNC_PAUSA_KEY)==='1')return Promise.resolve(null);
  if(restauracionGoogle)return restauracionGoogle;
  restauracionGoogle=Promise.resolve().then(async()=>{
    const api=await cargarSyncHistorial();
    const user=api.auth.currentUser;
    const uid=LS.getItem(SYNC_UID_KEY);
    if(!user&&uid){syncHuboError=true;estadoSync('Tu sesión de Google ya no está disponible. Conectá la misma cuenta para recuperar la sincronización.');}
    else if(user&&uid&&user.uid!==uid){syncHuboError=true;estadoSync('La cuenta de Google no coincide con el historial vinculado. No se transfirieron datos.');}
    else if(user&&uid&&!syncOcupado)solicitarSyncHistorial();
    else if(user&&!uid)estadoSync('Sesión de Google recuperada. Confirmá una sola vez la vinculación del historial.');
    return user;
  }).catch(()=>{
    syncHuboError=true;estadoSync('No se pudo recuperar la sesión de Google. Tu historial local se conserva. Podés reintentar cuando haya conexión.');
    return null;
  }).finally(()=>{restauracionGoogle=null;mostrarCuentaSync();});
  mostrarCuentaSync();
  return restauracionGoogle;
}
async function peticionHistorial(user,path='',metodo='GET',valor){
  const token=await user.getIdToken();
  if(syncApi?.auth.currentUser?.uid!==user.uid||LS.getItem(SYNC_UID_KEY)!==user.uid)throw Error('La cuenta cambió.');
  const url=new URL(firebaseConfig.databaseURL+'/historial_v1/'+encodeURIComponent(user.uid)+(path?'/'+encodeURIComponent(path):'')+'.json');
  url.searchParams.set('auth',token);
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
    const res=await fetch(url,{method:metodo,cache:'no-store',signal:controller.signal,...(valor===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(valor)})});
    if(!res.ok)throw Error(res.status===401||res.status===403?'Firebase rechazó el acceso. Comprobá las reglas de sincronización.':'No se pudo acceder al respaldo online.');
    return await res.json();
  }finally{clearTimeout(timer);}
}
async function sincronizarHistorial(manual=false){
  if(syncOcupado||!navigator.onLine)return;
  if(!manual&&(!LS.getItem(SYNC_UID_KEY)||LS.getItem(SYNC_PAUSA_KEY)==='1'))return;
  clearTimeout(syncTimer);syncTimer=null;
  syncOcupado=true;syncRepetir=false;syncHuboError=false;mostrarCuentaSync();
  estadoSync('Sincronizando…');
  try{
    const api=await cargarSyncHistorial();
    const user=api.auth.currentUser;
    if(!user){syncHuboError=true;estadoSync('Iniciá sesión con Google para sincronizar.');return;}
    const uid=LS.getItem(SYNC_UID_KEY);
    if(uid&&uid!==user.uid)throw Error('Este historial pertenece a otra cuenta. Usá esa cuenta o un perfil de navegador separado.');
    if(!uid){
      if(!manual||!await window.PWADialogs.confirm('¿Vincular el historial local a esta cuenta Google y combinarlo con sus partidas guardadas en la nube?')){estadoSync('No se vinculó el historial.');return;}
      LS.setItem(SYNC_UID_KEY,user.uid);
    }
    if(manual)LS.removeItem(SYNC_PAUSA_KEY);
    const nube=await peticionHistorial(user)||{};
    if(typeof nube!=='object'||Array.isArray(nube))throw Error('El respaldo remoto tiene un formato inesperado.');
    let descargadas=0,subidas=0,conflictos=0,invalidas=0;
    for(const [id,raw] of Object.entries(nube)){
      if(api.auth.currentUser?.uid!==user.uid)throw Error('La cuenta cambió.');
      try{
        if(typeof raw!=='string')throw Error();
        const r=normalizarRegistroHistorial(JSON.parse(raw));
        if(r.id!==id)throw Error();
        const clave=HISTORIAL_PREFIJO+id,local=LS.getItem(clave);
        if(local===null){LS.setItem(clave,JSON.stringify(r));descargadas++;}
        else if(firmaRegistroHistorial(normalizarRegistroHistorial(JSON.parse(local)))!==firmaRegistroHistorial(r))conflictos++;
      }catch{invalidas++;}
    }
    const registros=leerHistorialPersonal();
    const firmaProcesada=firmaHistorialLocal(registros);
    for(const registro of registros){
      if(api.auth.currentUser?.uid!==user.uid)throw Error('La cuenta cambió.');
      if(Object.hasOwn(nube,registro.id))continue;
      let raw;
      try{raw=JSON.stringify(normalizarRegistroHistorial(registro));if(raw.length>262144)throw Error();}catch{invalidas++;continue;}
      // Las reglas del servidor impiden reemplazar un registro creado por otro dispositivo.
      await peticionHistorial(user,registro.id,'PUT',raw);subidas++;
    }
    LS.setItem(SYNC_ULTIMA_KEY,new Date().toISOString());
    syncFirmaConfirmada=firmaProcesada;
    syncNecesitaComprobar=false;
    syncHuboError=Boolean(conflictos||invalidas);
    estadoSync('Sincronizado: '+subidas+' subidas · '+descargadas+' recuperadas'+(conflictos?' · '+conflictos+' conflictos conservados':'')+(invalidas?' · '+invalidas+' registros no válidos omitidos':'')+'.');
    if(document.getElementById('dialogo-historial').open)mostrarHistorialPersonal();
  }catch(error){syncHuboError=true;estadoSync((error.name==='AbortError'?'La conexión tardó demasiado.':error.message||'No se pudo sincronizar.')+' Tu historial local se conserva.');}
  finally{syncOcupado=false;mostrarCuentaSync();if(syncRepetir){syncRepetir=false;programarSyncHistorial();}}
}
function programarSyncHistorial(){
  if(!navigator.onLine||!LS.getItem(SYNC_UID_KEY)||LS.getItem(SYNC_PAUSA_KEY)==='1')return;
  if(syncOcupado){syncRepetir=true;return;}
  clearTimeout(syncTimer);
  syncTimer=setTimeout(()=>{syncTimer=null;if(syncOcupado){syncRepetir=true;return;}void sincronizarHistorial();},1500);
}
document.getElementById('btn-google-historial').addEventListener('click',async()=>{
  if(syncOcupado||!navigator.onLine)return;
  syncOcupado=true;mostrarCuentaSync();
  try{
    const api=await cargarSyncHistorial();
    if(!api.auth.currentUser){const provider=new api.provider();provider.setCustomParameters?.({prompt:'select_account'});await api.login(api.auth,provider);}
    syncNecesitaComprobar=true;
    const uid=LS.getItem(SYNC_UID_KEY);
    if(uid&&api.auth.currentUser?.uid===uid){LS.removeItem(SYNC_PAUSA_KEY);syncRepetir=true;estadoSync('Cuenta recuperada. Reanudando sincronización…');}
    else estadoSync(uid?'Conectá la cuenta vinculada a este historial.':'Cuenta conectada. Elegí Sincronizar para combinar tus registros.');
  }catch(error){estadoSync('No se pudo iniciar sesión con Google: '+(error.code||error.message));}
  finally{syncOcupado=false;mostrarCuentaSync();if(syncRepetir){syncRepetir=false;programarSyncHistorial();}}
});
document.getElementById('btn-sync-historial').addEventListener('click',()=>void sincronizarHistorial(true));
document.getElementById('btn-pausar-sync').addEventListener('click',async()=>{
  if(syncOcupado)return;
  LS.setItem(SYNC_PAUSA_KEY,'1');clearTimeout(syncTimer);
  try{if(syncApi)await syncApi.logout(syncApi.auth);}catch{}
  estadoSync('Sincronización pausada. Los registros locales y remotos se conservan.');mostrarCuentaSync();
});
window.addEventListener('online',()=>{mostrarCuentaSync();void restaurarSesionGoogle();});
window.addEventListener('offline',()=>{syncNecesitaComprobar=true;mostrarCuentaSync();estadoSync('Sin conexión. Tu historial sigue disponible.');});
function revisarSyncAlVolver(){
  mostrarCuentaSync();
  if(document.visibilityState!=='visible'||syncOcupado||restauracionGoogle||LS.getItem(SYNC_PAUSA_KEY)==='1'||!navigator.onLine)return;
  if(!syncApi){void restaurarSesionGoogle();return;}
  if(syncApi.auth.currentUser&&LS.getItem(SYNC_UID_KEY)&&Date.now()-Date.parse(LS.getItem(SYNC_ULTIMA_KEY)||'1970-01-01')>=SYNC_INTERVALO)solicitarSyncHistorial();
}
window.addEventListener('focus',revisarSyncAlVolver);
window.addEventListener('pageshow',e=>{if(e.persisted)void restaurarSesionGoogle();});
document.addEventListener('visibilitychange',revisarSyncAlVolver);
window.addEventListener('storage',e=>{if(e.key?.startsWith(HISTORIAL_PREFIJO))solicitarSyncHistorial();});
setInterval(revisarSyncAlVolver,SYNC_INTERVALO);
document.getElementById('btn-historial-personal').addEventListener('click',()=>{
  mostrarCuentaSync();
  if(!syncApi)void restaurarSesionGoogle();
  else if(navigator.onLine&&!syncOcupado&&LS.getItem(SYNC_UID_KEY)&&LS.getItem(SYNC_PAUSA_KEY)!=='1'&&syncPendiente())programarSyncHistorial();
});
// F5, reapertura normal o PWA instalada: recuperar la sesión persistente y consultar la nube.
// No se espera a Firebase para mostrar el juego ni para recuperar partidas offline.
mostrarCuentaSync();
// Incluso si todavía no se vinculó el historial, Firebase puede recuperar la cuenta.
function elegirCandidatoMasPrometedor(candidatos) {
  const posicion = Array.from({ length: 4 }, () => ({}));
  const presencia = {};

  candidatos.forEach(numero => {
    [...numero].forEach((digito, idx) => {
      posicion[idx][digito] = (posicion[idx][digito] || 0) + 1;
      presencia[digito] = (presencia[digito] || 0) + 1;
    });
  });

  return candidatos.reduce((mejor, numero) => {
    const puntaje = [...numero].reduce((total, digito, idx) => {
      return total + (posicion[idx][digito] || 0) * 2 + (presencia[digito] || 0);
    }, 0);
    if (!mejor || puntaje > mejor.puntaje) return { numero, puntaje };
    return mejor;
  }, null)?.numero || elegirAleatorio(candidatos);
}

function elegirIntentoMaquina(sala) {
  const dificultad = sala.dificultadMaquina || 'media';
  const rolBot = esModoLegendario(sala) ? 'jugador_2' : 'jugador_2';
  const intentos = obtenerIntentos(sala, rolBot);
  const usados = new Set(intentos.map(intento => intento.numero));

  if (dificultad === 'facil') {
    return obtenerNumeroAleatorioNoUsado(usados);
  }

  if (!intentos.length) {
    return obtenerNumeroAleatorioNoUsado(usados);
  }

  let candidatos = obtenerCandidatosPorPistas(intentos).filter(numero => !usados.has(numero));
  if (!candidatos.length) candidatos = obtenerNumerosPosibles().filter(numero => !usados.has(numero));
  if (!candidatos.length) candidatos = obtenerNumerosPosibles();

  if (dificultad === 'media') {
    const seEquivoca = intentos.length < 2 || Math.random() < 0.3;
    return seEquivoca ? obtenerNumeroAleatorioNoUsado(usados) : elegirAleatorio(candidatos);
  }

  return elegirCandidatoMasPrometedor(candidatos);
}

// ===== Lobby: Crear / Unirse / Máquina / Entrenar / Legendario =====
function activarTabLobby(tabActiva) {
  ['crear', 'unirse', 'maquina', 'entrenar', 'legendario'].forEach(tab => {
    document.getElementById(`tab-${tab}`).classList.toggle('active', tab === tabActiva);
    document.getElementById(`form-${tab}`).classList.toggle('oculto', tab !== tabActiva);
  });
}

document.getElementById('tab-crear').addEventListener('click', () => activarTabLobby('crear'));
document.getElementById('tab-unirse').addEventListener('click', () => activarTabLobby('unirse'));
document.getElementById('tab-maquina').addEventListener('click', () => activarTabLobby('maquina'));
document.getElementById('tab-entrenar').addEventListener('click', () => activarTabLobby('entrenar'));
document.getElementById('tab-legendario').addEventListener('click', () => activarTabLobby('legendario'));

document.getElementById('btn-crear').addEventListener('click', async () => {
  const nombre = document.getElementById('nombre-crear').value.trim();
  if (!nombre) return mostrarError('error-lobby', 'Poné tu nombre.');
  await operarLobby(() => crearSalaOnline(nombre));
});

document.getElementById('btn-unirse').addEventListener('click', async () => {
  const nombre = document.getElementById('nombre-unirse').value.trim();
  const codigo = document.getElementById('codigo-sala').value.trim().toUpperCase();
  if (!nombre) return mostrarError('error-lobby', 'Poné tu nombre.');
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(codigo)) return mostrarError('error-lobby', 'Ingresá un código de sala de 6 caracteres.');
  await operarLobby(async () => {
    const { ref, set } = await cargarFirebase();
    await set(ref(db, rutaSala(codigo) + '/jugador_2'), { id: onlineUid, nombre, conectado: true, listo: false });
    recordarSalaOnline(codigo, 'jugador_2', nombre);
    await iniciarEscuchaSala(codigo);
  });
});

document.getElementById('btn-jugar-maquina').addEventListener('click', async () => {
  const nombre = document.getElementById('nombre-maquina').value.trim();
  const dificultad = document.getElementById('dificultad-maquina').value;
  if (!nombre) return mostrarError('error-lobby', 'Poné tu nombre.');

  const salaId = LOCAL_SALA_ID;
  miNombre = nombre;
  miRol = 'jugador_1';
  miSala = salaId;
  LS.setItem('nombre', nombre);
  LS.setItem('rol', miRol);
  LS.setItem('salaId', salaId);
  limpiarDescartesActuales();

  datosSala = {
    estado: 'configurando',
    modo: 'maquina',
    local: true,
    salaId,
    dificultadMaquina: dificultad,
    creadorId: jugadorId,
    turno: 'jugador_1',
    ronda: 1,
    ganador: null,
    jugador_1: { id: jugadorId, nombre, secreto: null, intentos: [], conectado: true, listo: false },
    jugador_2: {
      id: BOT_ID,
      nombre: NOMBRES_DIFICULTAD[dificultad] || NOMBRES_DIFICULTAD.media,
      secreto: generarNumeroSecreto(),
      intentos: [],
      conectado: true,
      listo: true
    }
  };
  await guardarPartidaLocal();

  mostrarPantalla('config');
  document.getElementById('sala-id-config').textContent = salaId;
  document.getElementById('estado-sala-config').textContent = 'La máquina ya eligió su número.';
  manejarCambioEstado();
});

document.getElementById('btn-entrenar').addEventListener('click', () => iniciarEntrenamiento(false));
document.getElementById('btn-desafio-siete').addEventListener('click', () => iniciarEntrenamiento(true));
async function iniciarEntrenamiento(desafioSiete) {
  const nombre = document.getElementById('nombre-entrenar').value.trim();
  if (!nombre) return mostrarError('error-lobby', 'Poné tu nombre.');

  miNombre = nombre;
  miRol = 'jugador_1';
  miSala = ENTRENAMIENTO_SALA_ID;
  LS.setItem('nombre', nombre);
  LS.setItem('rol', miRol);
  LS.setItem('salaId', miSala);
  limpiarDescartesActuales();

  datosSala = {
    estado: 'jugando',
    modo: 'entrenamiento',
    desafioSiete,
    local: true,
    salaId: miSala,
    turno: 'jugador_1',
    ronda: 1,
    ganador: null,
    jugador_1: { id: jugadorId, nombre, secreto: null, intentos: [] },
    jugador_2: { id: 'sistema', nombre: 'Sistema', secreto: generarNumeroSecreto(), intentos: [], listo: true }
  };
  await guardarPartidaLocal();
  mostrarPantalla('juego');
  manejarCambioEstado();
}

// Modo Legendario (local contra máquina)
document.getElementById('btn-legendario-maquina').addEventListener('click', async () => {
  const nombre = document.getElementById('nombre-legendario').value.trim();
  const dificultad = document.getElementById('dificultad-legendario').value;
  if (!nombre) return mostrarError('error-lobby', 'Poné tu nombre.');

  leyendaRevisionActivada = false;
  miNombre = nombre;
  miRol = 'jugador_1';
  miSala = LEGENDARIO_SALA_ID;
  LS.setItem('nombre', nombre);
  LS.setItem('rol', miRol);
  LS.setItem('salaId', miSala);
  limpiarDescartesActuales();

  const secretoComun = generarNumeroSecreto();
  datosSala = {
    estado: 'jugando',
    modo: 'legendario',
    local: true,
    salaId: miSala,
    turno: 'jugador_1',
    ronda: 1,
    ganador: null,
    dificultadMaquina: dificultad,
    secretoComun,
    jugador_1: { id: jugadorId, nombre, intentos: [] },
    jugador_2: {
      id: BOT_ID,
      nombre: `Máquina Legendaria (${NOMBRES_DIFICULTAD[dificultad]})`,
      intentos: [],
      conectado: true,
      listo: true
    }
  };
  await guardarPartidaLocal();
  mostrarPantalla('juego');
  manejarCambioEstado();
});

// Modo Legendario online (crear sala para amigo)
document.getElementById('btn-legendario-amigo').addEventListener('click', async () => {
  const nombre = document.getElementById('nombre-legendario').value.trim();
  if (!nombre) return mostrarError('error-lobby', 'Poné tu nombre.');
  leyendaRevisionActivada = false;
  await operarLobby(() => crearSalaOnline(nombre, true));
});

// ===== Ayuda =====
btnAyuda.addEventListener('click', () => overlayAyuda.classList.remove('oculto'));
btnCerrarAyuda.addEventListener('click', () => overlayAyuda.classList.add('oculto'));

// ===== Configuración del número secreto (con auto‑listo para máquina) =====
document.getElementById('btn-confirmar-secreto').addEventListener('click', async () => {
  if (!datosSala) return mostrarError('error-secreto', 'Esperá a que se conecte la sala.');
  if (!esPartidaLocal() && (datosSala.modo === 'legendario' || datosSala.estado !== 'configurando' && datosSala.estado !== 'esperando')) return;
  const digitos = obtenerDigitosDeInputs('secreto-inputs');
  const error = validarDigitosUnicos(digitos);
  if (error) return mostrarError('error-secreto', error);

  if (esPartidaLocal()) {
    if (esModoMaquina()) {
      datosSala[miRol].secreto = digitos;
      datosSala[miRol].listo = true;
      datosSala.estado = 'jugando';
      datosSala.turno = 'jugador_1';
      await guardarPartidaLocal();
      manejarCambioEstado();
      return;
    }
    await aplicarCambiosLocales({
      [`${miRol}/secreto`]: digitos,
      [`${miRol}/listo`]: false
    });
    return;
  }

  const firebase = await cargarFirebase().catch(() => null);
  if (!firebase) return mostrarError('error-secreto', 'Necesitás conexión para jugar online.');
  const { ref, update } = firebase;
  await update(ref(db, rutaSala() + '/' + miRol), { secreto: digitos, listo: false });
});

// ===== Botón "Listo" (solo para partidas humanas) =====
document.getElementById('btn-listo').addEventListener('click', async () => {
  if (!datosSala || !['esperando', 'configurando'].includes(datosSala.estado)) return;
  if (esPartidaLocal()) {
    datosSala[miRol].listo = true;
    if (datosSala.jugador_1.listo && datosSala.jugador_2.listo) {
      datosSala.estado = 'jugando';
      datosSala.turno = 'jugador_1';
    }
    await guardarPartidaLocal();
    manejarCambioEstado();
    return;
  }

  const firebase = await cargarFirebase().catch(() => null);
  if (!firebase) return mostrarError('error-secreto', 'Necesitás conexión para jugar online.');
  const { ref, update, get } = firebase;
  await update(ref(db, rutaSala() + '/' + miRol), { listo: true });

  const snap1 = await get(ref(db, rutaSala() + '/jugador_1/listo'));
  const snap2 = await get(ref(db, rutaSala() + '/jugador_2/listo'));
  if (snap1.val() && snap2.val()) {
    await update(ref(db, rutaSala()), { estado: 'jugando', turno: 'jugador_1' });
  }
});

// ===== Abandonar =====
async function abandonarPartidaActual() {
  if (reconectando) {
    if (await window.PWADialogs.confirm('¿Abandonar la sesión en este dispositivo? La sala remota no se borrará mientras no haya conexión.')) resetearApp();
    return;
  }
  if (!datosSala) { resetearApp(); return; }
  if (esPartidaLocal()) {
    LS.removeItem(LOCAL_MACHINE_KEY);
    LS.removeItem(ENTRENAMIENTO_KEY);
    LS.removeItem(LEGENDARIO_KEY);
    resetearApp();
    return;
  }

  const firebase = await cargarFirebase().catch(() => null);
  if (!firebase) {
    resetearApp();
    return;
  }
  const { ref, set, update } = firebase;
  if (miRol === 'jugador_1') {
    await set(ref(db, rutaSala()), null);
  } else {
    await update(ref(db, rutaSala()), {
      estado: 'esperando',
      'jugador_2': { id: null, nombre: '', secreto: null, intentos: [], conectado: false, listo: false }
    });
  }
  resetearApp();
}

document.getElementById('btn-abandonar-config').addEventListener('click', abandonarPartidaActual);
btnAbandonarJuego.addEventListener('click', abandonarPartidaActual);

// ===== Juego: Enviar intento (soporta legendario) =====
async function registrarIntento(rol, digitos) {
  if (!miSala || (!esPartidaLocal() && reconectando)) return false;

  let salaRef = null;
  let sala = datosSala;
  let firebase = null;

  if (!esPartidaLocal()) {
    firebase = await cargarFirebase().catch(() => null);
    if (!firebase) {
      mostrarError('error-intento', 'Necesitás conexión para jugar online.');
      return false;
    }
    const { ref, get } = firebase;
    salaRef = ref(db, rutaSala());
    const snap = await get(salaRef);
    if (!snap.exists()) return false;
    sala = snap.val();
  }

  const estado = sala.estado;
  const esEntrenamiento = esModoEntrenamiento(sala);
  const esLegendario = esModoLegendario(sala);

  // Validación de estado y turno (excepto en Entrenamiento)
  if (esEntrenamiento && (estado !== 'jugando' || (esDesafioSiete(sala) && obtenerIntentos(sala,rol).length >= 7))) return false;
  if (!esEntrenamiento) {
    if (estado !== 'jugando' && estado !== 'ultima_chance') return false;
    if (sala.turno !== rol) return false;
  }

  let secretoObjetivo = null;
  if (esLegendario) {
    secretoObjetivo = sala.secretoComun;
  } else if (esEntrenamiento) {
    secretoObjetivo = sala.jugador_2.secreto;
  } else {
    const oponenteRol = obtenerRolOponente(rol);
    secretoObjetivo = sala[oponenteRol]?.secreto;
  }

  if (!secretoObjetivo) return false;

  const { buenos, regulares } = calcularBuenosRegulares(secretoObjetivo, digitos);
  const intentos = obtenerIntentos(sala, rol);
  intentos.push({ numero: digitos, buenos, regulares });

  const cambios = {
    [`${rol}/intentos`]: intentos
  };

  if (buenos === 4) {
    if (esEntrenamiento) {
      cambios.estado = 'terminado';
      cambios.ganador = 'jugador_1';
    } else if (esLegendario) {
      if (rol === 'jugador_1') {
        const rondaActual = sala.ronda || 1;
        const intentosOp = obtenerIntentos(sala, 'jugador_2').length;
        if (intentosOp < rondaActual) {
          cambios.estado = 'ultima_chance';
          cambios.turno = 'jugador_2';
        } else {
          cambios.estado = 'terminado';
          cambios.ganador = 'jugador_1';
        }
      } else if (estado === 'ultima_chance') {
        cambios.estado = 'terminado';
        cambios.ganador = 'empate';
      } else {
        cambios.estado = 'terminado';
        cambios.ganador = 'jugador_2';
      }
    } else if (rol === 'jugador_1') {
      const rondaActual = sala.ronda || 1;
      const intentosJ2 = obtenerIntentos(sala, 'jugador_2').length;
      if (intentosJ2 < rondaActual) {
        cambios.estado = 'ultima_chance';
        cambios.turno = 'jugador_2';
      } else {
        cambios.estado = 'terminado';
        cambios.ganador = 'jugador_1';
      }
    } else if (estado === 'ultima_chance') {
      cambios.estado = 'terminado';
      cambios.ganador = 'empate';
    } else {
      cambios.estado = 'terminado';
      cambios.ganador = 'jugador_2';
    }
  } else if (esEntrenamiento) {
    cambios.turno = 'jugador_1';
    if (esDesafioSiete(sala) && intentos.length >= 7) {
      cambios.estado = 'terminado';
      cambios.ganador = 'jugador_2';
    } else cambios.estado = 'jugando';
  } else if (esLegendario) {
    cambios.turno = obtenerRolOponente(rol);
    cambios.ronda = rol === 'jugador_2' ? (sala.ronda || 1) + 1 : (sala.ronda || 1);
    cambios.estado = 'jugando';
  } else if (estado === 'ultima_chance') {
    cambios.estado = 'terminado';
    cambios.ganador = obtenerRolOponente(rol);
  } else {
    cambios.turno = obtenerRolOponente(rol);
    cambios.ronda = rol === 'jugador_2' ? (sala.ronda || 1) + 1 : (sala.ronda || 1);
    cambios.estado = 'jugando';
  }

  if (esPartidaLocal()) {
    await aplicarCambiosLocales(cambios);
  } else {
    const { update } = firebase;
    await update(salaRef, cambios);
  }
  return true;
}

let enviandoIntento = false;
document.getElementById('btn-enviar-intento').addEventListener('click', async () => {
  if (enviandoIntento) return;
  const entrenamiento = esModoEntrenamiento();
  if (!entrenamiento && (!datosSala || (datosSala.estado !== 'jugando' && datosSala.estado !== 'ultima_chance') || datosSala.turno !== miRol)) {
    return mostrarError('error-intento', 'No es tu turno.');
  }
  if (entrenamiento && (!datosSala || (datosSala.estado !== 'jugando' && datosSala.estado !== 'ultima_chance'))) {
    return mostrarError('error-intento', 'El entrenamiento ya terminó.');
  }

  const digitos = obtenerDigitosDeInputs('intento-inputs');
  const error = validarDigitosUnicos(digitos);
  if (error) return mostrarError('error-intento', error);

  // El teclado y el botón comparten el envío; evitar duplicados mientras se registra.
  enviandoIntento = true;
  try {
    const enviado = await registrarIntento(miRol, digitos);
    if (enviado) limpiarInputs('intento-inputs');
  } catch (error) {
    mostrarError('error-intento', errorOnline(error, 'No se pudo enviar el intento. Intentá nuevamente.'));
  } finally {
    enviandoIntento = false;
  }
});

function programarJugadaMaquina() {
  if ((!esModoMaquina() && !esModoLegendario()) || miRol !== 'jugador_1') return;
  if (!datosSala || (datosSala.estado !== 'jugando' && datosSala.estado !== 'ultima_chance')) return;
  if (datosSala.turno !== 'jugador_2') return;

  const claveTurno = [
    miSala,
    datosSala.estado,
    datosSala.ronda || 1,
    obtenerIntentos(datosSala, 'jugador_1').length,
    obtenerIntentos(datosSala, 'jugador_2').length
  ].join(':');

  if (botTurnoEnProceso || ultimoTurnoBot === claveTurno) return;

  ultimoTurnoBot = claveTurno;
  botTurnoEnProceso = true;
  if (botTimer) clearTimeout(botTimer);

  const demora = datosSala.estado === 'ultima_chance' ? 1200 : 800 + Math.floor(Math.random() * 900);
  botTimer = setTimeout(async () => {
    try {
      if (!miSala) return;

      let salaActual = datosSala;
      if (!esPartidaLocal()) {
        const firebase = await cargarFirebase().catch(() => null);
        if (!firebase) return;
        const { ref, get } = firebase;
        const snap = await get(ref(db, rutaSala()));
        if (!snap.exists()) return;
        salaActual = snap.val();
      }

      if ((!esModoMaquina(salaActual) && !esModoLegendario(salaActual)) || salaActual.turno !== 'jugador_2') return;
      if (salaActual.estado !== 'jugando' && salaActual.estado !== 'ultima_chance') return;

      const intento = elegirIntentoMaquina(salaActual);
      await registrarIntento('jugador_2', intento);
    } catch (error) {
      console.error('No se pudo completar la jugada de la máquina:', error);
      ultimoTurnoBot = null;
    } finally {
      botTurnoEnProceso = false;
      botTimer = null;
    }
  }, demora);
}

// ===== Escucha de cambios en la sala =====
async function iniciarEscuchaSala(salaId) {
  if (listenerSala) { listenerSala(); listenerSala = null; }
  if (esPartidaLocal()) return;
  const intento = ++generacionEscucha;
  mostrarReconectando(navigator.onLine ? 'Reconectando con la sala…' : 'Sin conexión. La partida se recuperará automáticamente.');
  const vigente = () => intento === generacionEscucha && miSala === salaId;
  let firebase;
  try { firebase = await cargarFirebase({ recuperar: true }); }
  catch (error) {
    if (vigente()) mostrarReconectando(navigator.onLine ? 'No se pudo recuperar la sesión. Reintentando…' : 'Sin conexión. La partida se recuperará automáticamente.');
    return;
  }
  if (!vigente()) return;
  if (LS.getItem('onlineUid') !== onlineUid) {
    mostrarReconectando('La identidad no coincide con esta sala. La sesión sigue guardada.', false);
    return;
  }
  guardarSesionOnline();
  const { ref, onValue } = firebase;
  const salaRef = ref(db, rutaSala(salaId));
  listenerSala = onValue(salaRef, (snap) => {
    if (!vigente()) return;
    if (!snap.exists()) {
      mostrarReconectando('La sala todavía no está disponible. Reintentando…');
      return;
    }
    const sala = snap.val();
    if (sala[miRol]?.id !== onlineUid) {
      mostrarReconectando('Ya no figurás como participante de esta sala.', false);
      return;
    }
    datosSala = sala;
    if (!navigator.onLine) return;
    ocultarReconectando();
    if (sala.estado === 'esperando' && sala.jugador_2?.id) {
      void firebase.runTransaction(ref(db, rutaSala(salaId) + '/estado'), actual => actual === 'esperando' ? (sala.modo === 'legendario' ? 'jugando' : 'configurando') : undefined).catch(() => mostrarError('error-secreto', 'No se pudo iniciar la sala. Recargá la página para reintentar.'));
    }
    manejarCambioEstado();
  }, error => {
    if (!vigente()) return;
    mostrarReconectando(errorOnline(error, 'No se pudo recuperar la sala. Reintentá cuando vuelva la conexión.'));
  });
}
document.getElementById('btn-salir-reconexion').addEventListener('click', async () => {
  if (await window.PWADialogs.confirm('¿Volver al inicio y olvidar esta sesión en el dispositivo? La sala remota no se borrará.')) resetearApp();
});
window.addEventListener('online', () => {
  if (miSala && LS.getItem('onlineProtocol') === '2' && reconectando) void iniciarEscuchaSala(miSala);
});
window.addEventListener('offline', () => {
  if (miSala && LS.getItem('onlineProtocol') === '2' && !esPartidaLocal()) {
    mostrarReconectando('Sin conexión. La partida se recuperará automáticamente.');
  }
});

function manejarCambioEstado() {
  const estado = datosSala.estado;
  registrarEvolucionHistorial();
  document.getElementById('sala-id-config').textContent = miSala;
  document.getElementById('sala-id-juego').textContent = miSala;

  if (estado !== 'terminado') {
    document.getElementById('resultado-secretos').textContent = '';
    revisandoPartidaTerminada = false;
    overlayResultado.classList.add('oculto');
  }

  if (estado === 'esperando' || estado === 'configurando') {
    mostrarPantalla('config');
    const espera = document.getElementById('estado-sala-config');
    if (estado === 'esperando') espera.textContent = 'Esperando oponente...';
    else if (esModoMaquina()) espera.textContent = 'La máquina ya eligió su número. Configurá el tuyo.';
    else if (esModoLegendario()) espera.textContent = 'Sala legendaria. ¡Ambos comparten el mismo número!';
    else espera.textContent = '¡Oponente conectado! Configurá tu número.';

    const miData = datosSala[miRol];
    if (esModoLegendario()) {
      document.getElementById('btn-confirmar-secreto').disabled = true;
      document.getElementById('btn-confirmar-secreto').textContent = 'Esperando oponente…';
      document.getElementById('seccion-listo').classList.add('oculto');
    } else if (miData && miData.secreto) {
      document.getElementById('btn-confirmar-secreto').disabled = true;
      document.getElementById('btn-confirmar-secreto').textContent = '✅ Número guardado';
      if (!esModoMaquina() && !esModoLegendario()) {
        document.getElementById('seccion-listo').classList.remove('oculto');
        if (miData.listo) {
          document.getElementById('btn-listo').disabled = true;
          document.getElementById('btn-listo').textContent = '✅ Listo ✓';
        } else {
          document.getElementById('btn-listo').disabled = false;
          document.getElementById('btn-listo').textContent = '✅ ¡Listo!';
        }
      } else {
        document.getElementById('seccion-listo').classList.add('oculto');
      }
    } else {
      document.getElementById('btn-confirmar-secreto').disabled = false;
      document.getElementById('btn-confirmar-secreto').textContent = 'Confirmar número';
      document.getElementById('seccion-listo').classList.add('oculto');
    }
  }

  if (estado === 'jugando' || estado === 'ultima_chance') {
    mostrarPantalla('juego');
    renderizarJuego();
    programarJugadaMaquina();
  }

  if (estado === 'terminado') {
    mostrarPantalla('juego');
    renderizarJuego();
    mostrarResultadoFinal();
  }
}

// ===== NUEVA: Función para formatear número con candidatos =====
function formatearNumeroConCandidatos(numeroStr) {
  const descartes = cargarDescartes();
  let resultado = '';
  for (const digito of numeroStr) {
    const estado = descartes[digito] || 0;
    let clase = '';
    if (estado === 1) clase = 'digito-marcado';
    else if (estado === 2) clase = 'digito-tachado';
    resultado += `<span class="${clase}">${digito}</span>`;
  }
  return resultado;
}

function renderizarJuego() {
  const oponenteRol = obtenerRolOponente(miRol);
  const oponenteData = datosSala[oponenteRol];
  const estado = datosSala.estado;
  const turno = datosSala.turno;
  const ronda = datosSala.ronda || 1;
  const contraMaquina = esModoMaquina();
  const entrenamiento = esModoEntrenamiento();
  const legendario = esModoLegendario();
  actualizarEntrenador();
  actualizarAnalisisFinal();

  const desafio = esDesafioSiete();
  const usadosDesafio = desafio ? obtenerIntentos(datosSala,miRol).length : 0;
  document.getElementById('ronda-badge').textContent = desafio ? `${usadosDesafio}/7 intentos` : entrenamiento ? 'Entrenando' : `Ronda ${ronda}`;
  btnVerResultado.classList.toggle('oculto', estado !== 'terminado');
  renderizarDescartes();

  const ocultarPanelLegendario = legendario && !(estado === 'terminado' && leyendaRevisionActivada);
  juegoLayoutContainer.classList.toggle('entrenamiento', entrenamiento);
  juegoLayoutContainer.classList.toggle('legendario', ocultarPanelLegendario);

  const turnoInd = document.getElementById('indicador-turno');
  const turnoTexto = document.getElementById('turno-texto');
  const turnoIcono = document.getElementById('turno-icono');
  turnoInd.classList.remove('mi-turno', 'su-turno', 'ultima');

  if (entrenamiento) {
    turnoInd.classList.add('mi-turno');
    turnoTexto.textContent = desafio ? (estado==='terminado'?'Desafío terminado':`🎯 Desafío de siete · quedan ${7-usadosDesafio}`) : '🎯 Adiviná el número secreto';
    turnoIcono.textContent = '🧠';
  } else if (legendario) {
    turnoInd.classList.add(turno === miRol ? 'mi-turno' : 'su-turno');
    turnoTexto.textContent = turno === miRol ? '⚔️ ¡Tu turno! Adiviná el número común' : '⏳ Tu oponente está pensando...';
    turnoIcono.textContent = turno === miRol ? '🔮' : '⏰';
  } else if (estado === 'ultima_chance') {
    turnoInd.classList.add('ultima');
    turnoTexto.textContent = (turno === miRol) ? '⚠️ ¡ÚLTIMA CHANCE! ¡Adiviná YA!' : (contraMaquina ? '⏳ La máquina tiene la última chance...' : '⏳ Tu oponente tiene la última chance...');
    turnoIcono.textContent = (turno === miRol) ? '🔥' : '😰';
  } else if (turno === miRol) {
    turnoInd.classList.add('mi-turno');
    turnoTexto.textContent = '✅ Es tu turno';
    turnoIcono.textContent = '🎯';
  } else {
    turnoInd.classList.add('su-turno');
    turnoTexto.textContent = contraMaquina ? '⏳ Turno de la máquina' : '⏳ Turno del oponente';
    turnoIcono.textContent = contraMaquina ? '🤖' : '🤔';
  }

  if (!entrenamiento) {
    const iconoOponente = contraMaquina ? '🤖' : legendario ? '🛡️' : '🤔';
    document.getElementById('nombre-oponente').textContent = oponenteData?.nombre ? `${iconoOponente} ${oponenteData.nombre}` : `${iconoOponente} Oponente`;
  } else {
    document.getElementById('nombre-oponente').textContent = '';
  }

  const listaPropia = document.getElementById('lista-propia');
  listaPropia.innerHTML = '';
  obtenerIntentos(datosSala, miRol).forEach((int, idx) => {
    const fila = document.createElement('div');
    fila.className = 'historial-fila';
    fila.innerHTML = `<span>${idx + 1}</span><span>${formatearNumeroConCandidatos(int.numero)}</span><span class="b">${int.buenos}</span><span class="r">${int.regulares}</span>`;
    listaPropia.appendChild(fila);
  });

  const listaOponente = document.getElementById('lista-oponente');
  listaOponente.innerHTML = '';
  if (!entrenamiento && !(legendario && !(estado === 'terminado' && leyendaRevisionActivada))) {
    obtenerIntentos(datosSala, oponenteRol).forEach((int, idx) => {
      const fila = document.createElement('div');
      fila.className = 'historial-fila';
      fila.innerHTML = `<span>${idx + 1}</span><span>${int.numero}</span><span class="b">${int.buenos}</span><span class="r">${int.regulares}</span>`;
      listaOponente.appendChild(fila);
    });
  }

  const inputContainer = document.getElementById('input-intento-container');
  const aviso = document.getElementById('aviso-turno-propio');
  if (entrenamiento) {
    if (estado === 'terminado') {
      inputContainer.classList.add('deshabilitado');
      aviso.textContent = desafio && datosSala.ganador!==miRol ? 'Se agotaron los siete intentos. Revisá el historial.' : '¡Felicitaciones! Revisá el historial.';
    } else {
      inputContainer.classList.remove('deshabilitado');
      aviso.textContent = 'Ingresá 4 dígitos sin repetir:';
      document.getElementById('btn-enviar-intento').textContent = 'Enviar intento';
    }
  } else {
    if (estado === 'terminado') {
      inputContainer.classList.add('deshabilitado');
      aviso.textContent = 'Juego terminado. Podés revisar el historial.';
    } else if (turno === miRol && (estado === 'jugando' || estado === 'ultima_chance')) {
      inputContainer.classList.remove('deshabilitado');
      aviso.textContent = estado === 'ultima_chance' ? '🔥 ¡Es ahora o nunca!' : 'Ingresá 4 dígitos sin repetir:';
      document.getElementById('btn-enviar-intento').textContent = estado === 'ultima_chance' ? '¡Disparo final!' : 'Enviar intento';
    } else {
      inputContainer.classList.add('deshabilitado');
      aviso.textContent = 'Esperando tu turno...';
    }
  }

  const pensando = document.getElementById('pensando-oponente');
  if (!entrenamiento && estado !== 'terminado' && turno === oponenteRol) {
    pensando.textContent = contraMaquina ? '💭 Calculando...' : legendario ? '💭 Tu oponente descifra el mismo número...' : '💭 Pensando...';
  } else {
    pensando.textContent = '';
  }

  if (!entrenamiento && estado === 'ultima_chance' && turno === miRol) {
    overlayUltimaChance.classList.remove('oculto');
    document.getElementById('ultima-chance-titulo').textContent = '⚠️ ¡Última Chance!';
    const nombreOponente = miRol === 'jugador_1' ? datosSala.jugador_2?.nombre : datosSala.jugador_1?.nombre;
    document.getElementById('ultima-chance-texto').textContent = `¡${nombreOponente || 'Tu oponente'} descifró tu número! Tenés este único intento para empatar.`;
  }
}

function mostrarResultadoFinal(forzar = false) {
  if (!datosSala || datosSala.estado !== 'terminado') return;
  if (revisandoPartidaTerminada && !forzar) return;

  actualizarBotonGuardar();
  document.getElementById('estado-guardar-partida').textContent='';
  const ganador = datosSala.ganador;
  const overlay = overlayResultado;
  overlay.classList.remove('oculto');
  const titulo = document.getElementById('resultado-titulo');
  const detalle = document.getElementById('resultado-detalle');
  const secretos = document.getElementById('resultado-secretos');
  const contraMaquina = esModoMaquina();
  const entrenamiento = esModoEntrenamiento();
  const legendario = esModoLegendario();

  const miSecreto = datosSala[miRol]?.secreto || '????';
  const opRol = obtenerRolOponente(miRol);
  const opSecreto = legendario ? datosSala.secretoComun : (datosSala[opRol]?.secreto || '????');

  if (entrenamiento) {
    const totalIntentos = obtenerIntentos(datosSala, miRol).length;
    const fracaso = esDesafioSiete() && ganador !== miRol;
    titulo.textContent = fracaso ? 'Desafío no superado' : esDesafioSiete() ? '🏆 ¡Desafío superado!' : '🎉 ¡Acertaste!';
    titulo.style.color = fracaso ? 'var(--error)' : 'var(--exito)';
    detalle.textContent = fracaso ? 'Agotaste los siete intentos sin descubrir el número.' : `Descubriste el número en ${totalIntentos} intento${totalIntentos !== 1 ? 's' : ''}.`;
    secretos.textContent = `El número era: ${opSecreto}`;
  } else if (legendario) {
    if (ganador === miRol) {
      titulo.textContent = '🎉 ¡Ganaste!';
      titulo.style.color = 'var(--exito)';
      detalle.textContent = 'Descifraste el número legendario antes que tu oponente.';
    } else if (ganador === 'empate') {
      titulo.textContent = '🤝 ¡Empate!';
      titulo.style.color = 'var(--bueno)';
      detalle.textContent = 'Ambos descifraron el número legendario en la misma ronda.';
    } else {
      titulo.textContent = '😞 Perdiste';
      titulo.style.color = 'var(--error)';
      detalle.textContent = 'Tu oponente descifró el número legendario primero.';
    }
    secretos.textContent = `El número legendario era: ${datosSala.secretoComun}`;
  } else if (ganador === miRol) {
    titulo.textContent = '🎉 ¡Ganaste!';
    titulo.style.color = 'var(--exito)';
    detalle.textContent = contraMaquina ? 'Descifraste el número de la máquina.' : 'Descifraste el número de tu oponente.';
  } else if (ganador === 'empate') {
    titulo.textContent = '🤝 ¡Empate!';
    titulo.style.color = 'var(--bueno)';
    detalle.textContent = 'Ambos descifraron el número en la misma ronda.';
  } else {
    titulo.textContent = '😞 Perdiste';
    titulo.style.color = 'var(--error)';
    detalle.textContent = contraMaquina ? 'La máquina descifró tu número primero.' : 'Tu oponente descifró tu número primero.';
  }

  if (!entrenamiento && !legendario) {
    secretos.textContent = `Tu número: ${miSecreto} | Su número: ${opSecreto}`;
  }

  document.getElementById('btn-ver-partida').onclick = () => {
    revisandoPartidaTerminada = true;
    overlay.classList.add('oculto');
    if (esModoLegendario()) {
      leyendaRevisionActivada = true;
      renderizarJuego();
    }
    btnVerResultado.focus();
  };

  document.getElementById('btn-revancha').classList.toggle('oculto', entrenamiento);
  document.getElementById('btn-revancha').onclick = async () => {
    revisandoPartidaTerminada = false;
    overlay.classList.add('oculto');
    secretos.textContent = '';

    if (entrenamiento) {
      const nuevoSecreto = generarNumeroSecreto();
      datosSala.idHistorial = generarId();
      datosSala.estado = 'jugando';
      datosSala.ronda = 1;
      datosSala.ganador = null;
      datosSala.jugador_1.intentos = [];
      datosSala.jugador_2.secreto = nuevoSecreto;
      await guardarPartidaLocal();
      limpiarInputs('intento-inputs');
      limpiarDescartesActuales();
      mostrarPantalla('juego');
      manejarCambioEstado();
      return;
    }

    if (legendario) {
      leyendaRevisionActivada = false;
      if (esPartidaLocal()) {
        const nuevoSecreto = generarNumeroSecreto();
        datosSala.idHistorial = generarId();
        datosSala.estado = 'jugando';
        datosSala.ronda = 1;
        datosSala.ganador = null;
        datosSala.secretoComun = nuevoSecreto;
        datosSala.jugador_1.intentos = [];
        datosSala.jugador_2.intentos = [];
        await guardarPartidaLocal();
        limpiarInputs('intento-inputs');
        limpiarDescartesActuales();
        mostrarPantalla('juego');
        manejarCambioEstado();
        return;
      } else {
        const firebase = await cargarFirebase().catch(() => null);
        if (!firebase) return mostrarError('error-intento', 'Necesitás conexión para pedir revancha online.');
        const { ref, update } = firebase;
        const nuevoSecreto = generarNumeroSecreto();
        await update(ref(db, rutaSala()), {
          estado: 'jugando',
          turno: 'jugador_1',
          ronda: 1,
          ganador: null,
          secretoComun: nuevoSecreto,
          'jugador_1/intentos': [],
          'jugador_2/intentos': []
        });
        mostrarPantalla('juego');
        limpiarInputs('intento-inputs');
        limpiarDescartesActuales();
        manejarCambioEstado();
        return;
      }
    }

    const cambios = {
      estado: 'configurando',
      turno: 'jugador_1',
      ronda: 1,
      ganador: null,
      'jugador_1/secreto': null,
      'jugador_1/intentos': [],
      'jugador_1/listo': false,
      'jugador_2/intentos': []
    };

    if (contraMaquina) {
      cambios['jugador_2/secreto'] = generarNumeroSecreto();
      cambios['jugador_2/listo'] = true;
    } else {
      cambios['jugador_2/secreto'] = null;
      cambios['jugador_2/listo'] = false;
    }

    ultimoTurnoBot = null;
    if (botTimer) clearTimeout(botTimer);
    botTimer = null;
    botTurnoEnProceso = false;

    if (esPartidaLocal()) {
      datosSala.idHistorial = generarId();
      await aplicarCambiosLocales(cambios);
    } else {
      const firebase = await cargarFirebase().catch(() => null);
      if (!firebase) return mostrarError('error-intento', 'Necesitás conexión para pedir revancha online.');
      const { ref, update } = firebase;
      await update(ref(db, rutaSala()), cambios);
    }
    document.getElementById('btn-confirmar-secreto').disabled = false;
    document.getElementById('btn-confirmar-secreto').textContent = 'Confirmar número';
    document.getElementById('seccion-listo').classList.add('oculto');
    limpiarInputs('secreto-inputs');
    limpiarInputs('intento-inputs');
    limpiarDescartesActuales();
    mostrarPantalla('config');
  };

  document.getElementById('btn-salir').onclick = () => {
    revisandoPartidaTerminada = false;
    resetearApp();
    overlay.classList.add('oculto');
  };
}

document.getElementById('btn-cerrar-overlay').addEventListener('click', () => {
  overlayUltimaChance.classList.add('oculto');
});

btnVerResultado.addEventListener('click', () => {
  if (!datosSala || datosSala.estado !== 'terminado') return;
  revisandoPartidaTerminada = false;
  mostrarResultadoFinal(true);
});

descartesDigitos.addEventListener('click', (e) => {
  const boton = e.target.closest('.descarte-btn');
  if (!boton || !descartesDigitos.contains(boton)) return;

  const digito = boton.dataset.digito;
  const descartes = cargarDescartes();
  const actual = descartes[digito] || 0;
  descartes[digito] = (actual + 1) % 3;
  guardarDescartes(descartes);
  if (datosSala) renderizarJuego();
});

// Navegación entre inputs de dígitos
document.addEventListener('input', (e) => {
  if (e.target.classList.contains('digito-input')) {
    const val = e.target.value;
    if (val.length > 1) e.target.value = val.slice(-1);
    if (e.target.value && e.target.nextElementSibling?.classList.contains('digito-input')) {
      e.target.nextElementSibling.focus();
    }
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('#intento-inputs .digito-input')) {
    if (e.isComposing) return;
    e.preventDefault();
    const boton = document.getElementById('btn-enviar-intento');
    if (!e.repeat && !boton.disabled && !document.getElementById('input-intento-container').classList.contains('deshabilitado')) boton.click();
    return;
  }
  if (e.target.classList.contains('digito-input') && e.key === 'Backspace' && !e.target.value) {
    if (e.target.previousElementSibling?.classList.contains('digito-input')) {
      e.target.previousElementSibling.focus();
    }
  }
});

// ===== Reset =====
function resetearApp() {
  generacionEscucha++;
  LS.removeItem(ONLINE_SESSION_KEY);
  ocultarReconectando();
  epocaGuardado++;
  document.getElementById('resultado-secretos').textContent = '';
  avisoGuardado('');
  if (listenerSala) { listenerSala(); listenerSala = null; }
  if (botTimer) clearTimeout(botTimer);
  botTimer = null;
  botTurnoEnProceso = false;
  ultimoTurnoBot = null;
  revisandoPartidaTerminada = false;
  leyendaRevisionActivada = false;
  limpiarDescartesActuales();
  datosSala = null;
  actualizarEntrenador();
  actualizarAnalisisFinal();
  miSala = null;
  miRol = null;
  LS.removeItem('salaId');
  LS.removeItem('rol');
  LS.removeItem('onlineProtocol');
  LS.removeItem('onlineUid');
  LS.removeItem(LOCAL_MACHINE_KEY);
  LS.removeItem(ENTRENAMIENTO_KEY);
  LS.removeItem(LEGENDARIO_KEY);
  mostrarPantalla('lobby');
  limpiarInputs('secreto-inputs');
  limpiarInputs('intento-inputs');
  document.getElementById('btn-confirmar-secreto').disabled = false;
  document.getElementById('btn-confirmar-secreto').textContent = 'Confirmar número';
  document.getElementById('seccion-listo').classList.add('oculto');
  document.getElementById('input-intento-container').classList.remove('deshabilitado');
  overlayUltimaChance.classList.add('oculto');
  overlayResultado.classList.add('oculto');
  btnVerResultado.classList.add('oculto');
  juegoLayoutContainer.classList.remove('entrenamiento');
}

// ===== Reconexión al cargar =====
prepararJuegoOffline();

pantallas.lobby.inert = true;
const partidaLocal = await cargarPartidaLocal();
pantallas.lobby.inert = false;
if (miSala === ENTRENAMIENTO_SALA_ID && miRol && miNombre && partidaLocal && partidaLocal.modo === 'entrenamiento') {
  document.getElementById('nombre-entrenar').value = miNombre;
  datosSala = partidaLocal;
  mostrarPantalla('juego');
  manejarCambioEstado();
} else if (miSala === LOCAL_SALA_ID && miRol && miNombre && partidaLocal?.modo === 'maquina') {
  document.getElementById('nombre-maquina').value = miNombre;
  datosSala = partidaLocal;
  mostrarPantalla(partidaLocal.estado === 'jugando' || partidaLocal.estado === 'ultima_chance' || partidaLocal.estado === 'terminado' ? 'juego' : 'config');
  manejarCambioEstado();
} else if (miSala === LEGENDARIO_SALA_ID && miRol && miNombre && partidaLocal && partidaLocal.modo === 'legendario') {
  document.getElementById('nombre-legendario').value = miNombre;
  datosSala = partidaLocal;
  mostrarPantalla('juego');
  manejarCambioEstado();
} else if ([LOCAL_SALA_ID, ENTRENAMIENTO_SALA_ID, LEGENDARIO_SALA_ID].includes(miSala)) {
  // Una partida local no recuperable jamás debe convertirse en una consulta a Firebase.
  mostrarPantalla('lobby');
} else if (miSala && miRol && miNombre && LS.getItem('onlineProtocol') !== '2') {
  LS.removeItem('salaId'); LS.removeItem('rol');
  miSala = null; miRol = null;
  mostrarPantalla('lobby');
  mostrarError('error-lobby', 'Esta versión usa salas nuevas de seis caracteres. Creá una nueva sala para jugar online.');
} else if (miSala && miRol && miNombre) {
  document.getElementById('nombre-crear').value = miNombre;
  document.getElementById('nombre-unirse').value = miNombre;
  document.getElementById('nombre-maquina').value = miNombre;
  document.getElementById('nombre-entrenar').value = miNombre;
  document.getElementById('nombre-legendario').value = miNombre;
  void iniciarEscuchaSala(miSala);
} else {
  mostrarPantalla('lobby');
}
// Primero concluir el arranque local y después recuperar Google sin bloquear la interfaz.
inicioLocalCompleto=true;
void restaurarSesionGoogle();

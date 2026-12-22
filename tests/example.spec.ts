import { test, expect } from '@playwright/test';

const url = 'http://127.0.0.1:4173/index.html';
const modos = [
  { tab: 'maquina', btn: 'jugar-maquina', key: 'partidaMaquinaLocal', screen: 'config' },
  { tab: 'entrenar', btn: 'entrenar', key: 'partidaEntrenamientoLocal', screen: 'juego' },
  { tab: 'legendario', btn: 'legendario-maquina', key: 'partidaLegendarioLocal', screen: 'juego' },
];
for (const modo of modos) {
  test(`Guarda y recupera ${modo.tab} sin secreto en texto plano`, async ({ page }) => {
    await page.goto(url);
    await page.locator('#tab-' + modo.tab).click();
    await page.locator('#nombre-' + modo.tab).fill('Prueba');
    await page.locator('#btn-' + modo.btn).click();
    await expect(page.locator('#pantalla-' + modo.screen)).toHaveClass(/activa/);
    await expect.poll(() => page.evaluate(key => {
      const raw = localStorage.getItem(key);
      if (!raw) return false;
      const data = JSON.parse(raw);
      return data.version === 1 && Array.isArray(data.cifrado) && data.iv.length === 12 && !('jugador_2' in data) && !('secretoComun' in data);
    }, modo.key)).toBe(true);
    await expect(page.locator('#resultado-secretos')).toHaveText('');
    await page.reload();
    await expect(page.locator('#pantalla-' + modo.screen)).toHaveClass(/activa/);
    await expect(page.locator('#resultado-secretos')).toHaveText('');
  });
}

test('Migra una partida anterior y revela su secreto solo al terminar', async ({ page }) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId', 'ENTRENAMIENTO');
    localStorage.setItem('rol', 'jugador_1');
    localStorage.setItem('nombre', 'Prueba');
    localStorage.setItem('partidaEntrenamientoLocal', JSON.stringify({
      estado:'jugando', modo:'entrenamiento', local:true, salaId:'ENTRENAMIENTO',
      turno:'jugador_1', ronda:1, ganador:null,
      jugador_1:{id:'test', nombre:'Prueba', intentos:[]},
      jugador_2:{id:'sistema', nombre:'Sistema', secreto:'0123', intentos:[], listo:true}
    }));
  });
  await page.reload();
  await expect(page.locator('#pantalla-juego')).toHaveClass(/activa/);
  await expect(page.locator('#resultado-secretos')).toHaveText('');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('partidaEntrenamientoLocal') || '{}').version)).toBe(1);
  for (const [i, d] of [...'0123'].entries()) await page.locator('#intento-inputs input').nth(i).fill(d);
  await page.locator('#btn-enviar-intento').click();
  await expect(page.locator('#resultado-secretos')).toHaveText('El número era: 0123');
  await page.locator('#btn-salir').click();
  await expect(page.locator('#resultado-secretos')).toHaveText('');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('partidaEntrenamientoLocal'))).toBeNull();
});

test('Enter envía el intento desde cualquier casilla y conserva las validaciones', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal',JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'8642',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await expect(page.locator('#pantalla-juego')).toHaveClass(/activa/);
  const inputs=page.locator('#intento-inputs input');
  const filas=page.locator('#lista-propia .historial-fila');
  await inputs.nth(0).press('Enter');
  await expect(page.locator('#error-intento')).toContainText('exactamente 4 dígitos');
  await expect(filas).toHaveCount(0);
  for(const [i,d] of [...'0012'].entries())await inputs.nth(i).fill(d);
  await inputs.nth(3).press('Enter');
  await expect(page.locator('#error-intento')).toContainText('no deben repetirse');
  await expect(filas).toHaveCount(0);
  for(const [i,d] of [...'0123'].entries())await inputs.nth(i).fill(d);
  await inputs.nth(3).dispatchEvent('keydown',{key:'Enter',repeat:true,bubbles:true});
  await expect(filas).toHaveCount(0);
  await inputs.nth(3).press('Enter');
  await expect(filas).toHaveCount(1);
  await expect(filas.first()).toContainText('0123');
  await expect(inputs.nth(0)).toHaveValue('');
  for(const [i,d] of [...'8642'].entries())await inputs.nth(i).fill(d);
  await inputs.nth(1).press('Enter');
  await expect(page.locator('#resultado-secretos')).toHaveText('El número era: 8642');
  await expect(filas).toHaveCount(2);
});

test('Entrenamiento nuevo y recuperación sin red', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Verificación explícita del service worker en Chromium');
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.locator('#tab-entrenar').click();
  await page.locator('#nombre-entrenar').fill('Sin red');
  await page.locator('#btn-entrenar').click();
  await expect(page.locator('#pantalla-juego')).toHaveClass(/activa/);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('partidaEntrenamientoLocal') || '{}').version)).toBe(1);
  await page.reload();
  await expect(page.locator('#pantalla-juego')).toHaveClass(/activa/);
  await expect(page.locator('#resultado-secretos')).toHaveText('');
});

test('Conserva la sesión online al recargar sin conexión', async ({page, context, browserName}) => {
  test.skip(browserName === 'webkit', 'WebKit de Playwright falla internamente al recargar sin red; cobertura offline en Chromium y Firefox.');
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ABC234');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('onlineProtocol','2');
    localStorage.setItem('onlineUid','uid-prueba');
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#estado-conexion-sala')).toBeVisible();
  await expect(page.locator('#sala-id-config')).toHaveText('ABC234');
  await expect(page.locator('#estado-conexion-sala')).toContainText('Sin conexión');
  await expect(page.locator('#config-secreto')).toBeHidden();
  await expect(page.getByRole('heading', {name:'Recuperar partida'})).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#sala-id-config')).toHaveText('ABC234');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('onlineUid'))).toBe('uid-prueba');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('salaId'))).toBe('ABC234');
});

test('Actualización disponible: aviso sin recarga y opción de posponer', async ({page}) => {
  // Simula el ciclo de vida del registro sin depender de un despliegue real.
  await page.addInitScript(() => {
    const worker = new EventTarget();
    const registration = Object.assign(new EventTarget(), {waiting:null, installing:null, update:async()=>{}});
    const sw = Object.assign(new EventTarget(), {controller:{}, register:async()=>registration, getRegistration:async()=>registration, ready:Promise.resolve(registration)});
    Object.defineProperty(navigator, 'serviceWorker', {value:sw, configurable:true});
    Object.assign(window, {simularActualizacion:()=>{
      Object.assign(registration, {waiting:worker});
      registration.dispatchEvent(new Event('updatefound'));
      window.dispatchEvent(new Event('focus'));
    }});
  });
  await page.goto(url);
  await expect(page.locator('#aviso-actualizacion')).toBeHidden();
  await page.locator('#tab-entrenar').click();
  await page.locator('#nombre-entrenar').fill('Prueba');
  await page.locator('#btn-entrenar').click();
  await expect(page.locator('#pantalla-juego')).toHaveClass(/activa/);
  await page.evaluate(() => (window as any).simularActualizacion());
  await expect(page.locator('#aviso-actualizacion')).toBeVisible();
  await expect(page.locator('#pantalla-juego')).toHaveClass(/activa/);
  await page.locator('#btn-posponer-actualizacion').click();
  await expect(page.locator('#aviso-actualizacion')).toBeHidden();
  await expect(page.locator('#btn-actualizacion-pendiente')).toBeVisible();
  await page.locator('#btn-actualizacion-pendiente').click();
  await expect(page.locator('#aviso-actualizacion')).toBeVisible();
  await expect(page.locator('#btn-actualizacion-pendiente')).toBeHidden();
  await page.locator('#btn-posponer-actualizacion').click();
  await expect(page.locator('#btn-actualizacion-pendiente')).toBeVisible();
  await expect(page.locator('#pantalla-juego')).toHaveClass(/activa/);
});

test('Entrenador: deducciones exactas y sugerencias opcionales sin enviar', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal', JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[{numero:'0135',buenos:0,regulares:0}]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'8642',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await expect(page.locator('#entrenador-logico')).toBeVisible();
  await page.locator('#entrenador-logico > summary').click();
  await page.locator('#btn-pista-logica').click();
  await expect(page.locator('#texto-pista-logica')).toContainText('Nuevos descartados: 0, 1, 3, 5.');
  await expect(page.locator('#texto-deducciones-acumuladas')).toBeHidden();
  await expect(page.locator('#texto-pista-logica')).toContainText('no hubo buenos ni regulares');
  await page.locator('#btn-analizar-candidatos').click();
  await expect(page.locator('#texto-pista-logica')).toContainText('360 combinaciones');
  await page.locator('#btn-sugerir-intento').click();
  await expect(page.locator('#texto-pista-logica')).toContainText('Probá ');
  await page.locator('#estrategia-entrenador').selectOption('minimax');
  await expect(page.locator('#btn-usar-sugerencia')).toBeHidden();
  await page.locator('#btn-sugerir-intento').click();
  await expect(page.locator('#texto-pista-logica')).toContainText('Minimax');
  await page.locator('#btn-usar-sugerencia').click();
  await expect(page.locator('#lista-propia .historial-fila')).toHaveCount(1);
  const numero = await page.locator('#intento-inputs input').evaluateAll(els=>els.map(el=>(el as HTMLInputElement).value).join(''));
  expect(numero).toMatch(/^\d{4}$/);
  expect(new Set(numero).size).toBe(4);
  await expect(page.locator('#resultado-secretos')).toHaveText('');
});

test('Sugerencia con dos candidatos no usa promedios ni máximos redundantes', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal',JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[
        {numero:'0123',buenos:2,regulares:1},
        {numero:'4567',buenos:0,regulares:0},
        {numero:'0182',buenos:0,regulares:2}
      ]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'9023',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await page.locator('#entrenador-logico > summary').click();
  const pista=page.locator('#texto-pista-logica');
  for(const estrategia of ['promedio','minimax']){
    await page.locator('#estrategia-entrenador').selectOption(estrategia);
    await page.locator('#btn-sugerir-intento').click();
    await expect(pista).toContainText('Probá 1923.');
    await expect(pista).toContainText('Quedan dos combinaciones posibles');
    await expect(pista).toContainText('Si no acertás, la otra será la solución.');
    await expect(pista).not.toContainText('promedio');
    await expect(pista).not.toContainText('como máximo');
    await expect(pista).not.toContainText('9023');
  }
  for(const [i,d] of [...'9023'].entries())await page.locator('#intento-inputs input').nth(i).fill(d);
  await page.locator('#btn-enviar-intento').click();
  await page.locator('#btn-analizar-partida').click();
  await page.locator('#filas-analisis-final li').nth(3).locator('button').click();
  const detalle=page.locator('#detalle-analisis-final');
  await expect(detalle).toContainText('Cualquier respuesta habría dejado una única combinación compatible.');
  await expect(detalle).not.toContainText('promedio');
  await expect(detalle).not.toContainText('como máximo');
});

test('Entrenador explica por qué los dígitos repetidos no pueden estar', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal', JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[
        {numero:'0123',buenos:0,regulares:1},
        {numero:'4567',buenos:1,regulares:1},
        {numero:'8917',buenos:1,regulares:0}
      ]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'8542',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await expect(page.locator('#entrenador-logico')).toBeVisible();
  await page.locator('#entrenador-logico > summary').click();
  await page.locator('#btn-pista-logica').click();
  const pista=page.locator('#texto-pista-logica');
  await expect(pista).toContainText('Nuevos descartados: 1, 7.');
  await expect(pista).toContainText('probaste los diez dígitos');
  await expect(pista).toContainText('1 + 2 + 1 = 4');
  await expect(pista).toContainText('menos de cuatro dígitos distintos');
  await expect(pista).not.toContainText('8542');
  await expect(page.locator('#resultado-secretos')).toHaveText('');
});

test('Entrenador prioriza cuatro aciertos distintos y descarta dígitos sin probar', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal', JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[
        {numero:'0123',buenos:0,regulares:2},
        {numero:'4567',buenos:0,regulares:2},
        {numero:'2345',buenos:1,regulares:0}
      ]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'1046',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await expect(page.locator('#entrenador-logico')).toBeVisible();
  await page.locator('#entrenador-logico > summary').click();
  await page.locator('#btn-pista-logica').click();
  const pista=page.locator('#texto-pista-logica');
  await expect(pista).not.toContainText('8 y 9 quedan descartados');
  await expect(page.locator('#texto-deducciones-acumuladas')).toBeHidden();
  await page.locator('#deducciones-acumuladas summary').click();
  const repaso=page.locator('#texto-deducciones-acumuladas');
  await expect(repaso).toBeVisible();
  await expect(repaso).toContainText('No aparecen: 8, 9.');
  await expect(repaso).toContainText('intento 1 (0123)');
  await expect(repaso).toContainText('intento 2 (4567)');
  await expect(repaso).toContainText('no comparten ningún dígito');
  await expect(repaso).toContainText('cuatro aciertos distintos (2 + 2 = 4)');
  await expect(repaso).toContainText('8 y 9 quedan descartados');
  await expect(repaso).not.toContainText('420 alternativas');
  await expect(page.locator('#resultado-secretos')).toHaveText('');
});

for (const caso of [
  {nombre:'un acierto en cada grupo',secreto:'0849',intentos:[{numero:'0123',buenos:1,regulares:0},{numero:'4567',buenos:0,regulares:1}],suma:'1 + 1 = 2',ultimo:'intento 2 (4567)'},
  {nombre:'cero y dos aciertos',secreto:'6849',intentos:[{numero:'0123',buenos:0,regulares:0},{numero:'4567',buenos:0,regulares:2}],suma:'0 + 2 = 2',ultimo:'intento 2 (4567)'},
  {nombre:'intentos no consecutivos',secreto:'0849',intentos:[{numero:'0123',buenos:1,regulares:0},{numero:'0128',buenos:2,regulares:0},{numero:'4567',buenos:0,regulares:1}],suma:'1 + 1 = 2',ultimo:'intento 3 (4567)'}
]) {
  test('Entrenador confirma dígitos sin probar: '+caso.nombre, async ({page}) => {
    await page.goto(url);
    await page.evaluate(({secreto,intentos}) => {
      localStorage.setItem('salaId','ENTRENAMIENTO');
      localStorage.setItem('rol','jugador_1');
      localStorage.setItem('nombre','Prueba');
      localStorage.setItem('partidaEntrenamientoLocal', JSON.stringify({
        estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
        jugador_1:{id:'test',nombre:'Prueba',intentos},
        jugador_2:{id:'sistema',nombre:'Sistema',secreto,intentos:[],listo:true}
      }));
    },caso);
    await page.reload();
    await expect(page.locator('#entrenador-logico')).toBeVisible();
    await page.locator('#entrenador-logico > summary').click();
    await page.locator('#btn-pista-logica').click();
    const pista=page.locator('#texto-pista-logica');
    await expect(pista).toContainText(caso.nombre==='intentos no consecutivos'?'Nuevos confirmados: 9.':'Nuevos confirmados: 8, 9.');
    await expect(pista).toContainText(caso.nombre==='intentos no consecutivos'?'intento 2 (0128)':'intento 1 (0123)');
    await expect(pista).toContainText(caso.ultimo);
    if(caso.nombre==='intentos no consecutivos'){
      await expect(pista).toContainText('el 3 ya está descartado, el 9 tiene que estar presente');
    }else{
      await expect(pista).toContainText(caso.suma);
      await expect(pista).toContainText('los únicos dígitos que no probaste en esos intentos son 8 y 9');
      await expect(pista).toContainText('ambos tienen que estar');
    }
    await expect(pista).not.toContainText('Confirmar el 8; Confirmar el 9');
    await expect(pista).not.toContainText(caso.secreto);
    await expect(page.locator('#resultado-secretos')).toHaveText('');
  });
}

test('Entrenador explica sustitución, dígito restante y posiciones en la partida 0123/4567/0182', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal',JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[
        {numero:'0123',buenos:2,regulares:1},
        {numero:'4567',buenos:0,regulares:0},
        {numero:'0182',buenos:0,regulares:2}
      ]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'9023',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await page.locator('#entrenador-logico > summary').click();
  await page.locator('#btn-pista-logica').click();
  const pista=page.locator('#texto-pista-logica');
  await expect(pista).toContainText('Pasaste de 24 a 2 posibilidades');
  await expect(pista).toContainText('reemplazaste el 3 por el 8');
  await expect(pista).toContainText('Pasaste de 3 a 2 aciertos');
  await expect(pista).toContainText('el 3 está presente y el 8 queda descartado');
  await expect(pista).toContainText('Como el 8 ya está descartado, el 9 tiene que estar presente');
  await expect(pista).toContainText('Los dígitos 0 y 1 mantuvieron sus posiciones');
  await expect(pista).toContainText('3ª = 2; 4ª = 3');
  await expect(pista).not.toContainText('Por eliminación:');
  await expect(pista).not.toContainText('9023');
  await expect(pista).not.toContainText('1923');
  await expect(page.locator('#texto-deducciones-acumuladas')).toBeHidden();
});

test('Entrenador explica saturación con solapamiento y reducción al absurdo', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal',JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[
        {numero:'0123',buenos:0,regulares:2},
        {numero:'4567',buenos:0,regulares:2},
        {numero:'4235',buenos:0,regulares:3},
        {numero:'1046',buenos:2,regulares:0}
      ]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'2346',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await page.locator('#entrenador-logico > summary').click();
  await page.locator('#btn-pista-logica').click();
  const pista=page.locator('#texto-pista-logica');
  await expect(pista).toContainText('Pasaste de 28 a 2 posibilidades');
  await expect(pista).toContainText('sumaste 5 aciertos (3 + 2)');
  await expect(pista).toContainText('el único dígito compartido es el 4');
  await expect(pista).toContainText('7 queda descartado');
  await expect(pista).toContainText('Como el 4 está confirmado');
  await expect(pista).toContainText('3ª = 4');
  await expect(pista).toContainText('Supongamos que el 1 está presente');
  await expect(pista).toContainText('el 1 queda descartado');
  await expect(pista).toContainText('Supongamos que el 2 no está presente');
  await expect(pista).toContainText('el 2 tiene que estar presente');
  await expect(pista).not.toContainText('Por eliminación:');
  await expect(pista).not.toContainText('2346');
  await expect(pista).not.toContainText('5042');
  await expect(page.locator('#texto-deducciones-acumuladas')).toBeHidden();
});

test('Entrenador diferencia relaciones nuevas de deducciones acumuladas', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal',JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[
        {numero:'0123',buenos:1,regulares:0},
        {numero:'4567',buenos:0,regulares:1}
      ]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'0489',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await page.locator('#entrenador-logico > summary').click();
  await page.locator('#btn-pista-logica').click();
  const pista=page.locator('#texto-pista-logica');
  await expect(pista).toContainText('Nuevos confirmados: 8, 9.');
  for(const [i,d] of [...'2345'].entries())await page.locator('#intento-inputs input').nth(i).fill(d);
  await page.locator('#btn-enviar-intento').click();
  await page.locator('#btn-pista-logica').click();
  await expect(pista).toContainText('Lo nuevo en el intento 3 (2345)');
  await expect(pista).toContainText('Pasaste de 72 a 32 posibilidades');
  await expect(pista).toContainText('Si está 0 o 1, también está 4 o 5.');
  await expect(pista).toContainText('Si está 2 o 3, también está 6 o 7.');
  await expect(pista).not.toContainText('Están necesariamente: 8, 9.');
  await expect(page.locator('#deducciones-acumuladas')).toBeVisible();
  await expect(page.locator('#texto-deducciones-acumuladas')).toBeHidden();
  await page.locator('#deducciones-acumuladas summary').click();
  await expect(page.locator('#texto-deducciones-acumuladas')).toBeVisible();
  await expect(page.locator('#texto-deducciones-acumuladas')).toContainText('Están necesariamente: 8, 9.');
  await expect(page.locator('#texto-deducciones-acumuladas')).not.toContainText('0489');
  await expect(pista).not.toContainText('0489');
  for(const [i,d] of [...'2345'].entries())await page.locator('#intento-inputs input').nth(i).fill(d);
  await page.locator('#btn-enviar-intento').click();
  await page.locator('#btn-pista-logica').click();
  await expect(pista).toContainText('No eliminó ninguna posibilidad');
  await expect(pista).not.toContainText('Si está 0 o 1');
  await expect(page.locator('#texto-deducciones-acumuladas')).toBeHidden();
  await page.locator('#btn-analizar-candidatos').click();
  await expect(page.locator('#deducciones-acumuladas')).toBeHidden();
});

test('Entrenador no disponible en modo máquina', async ({page}) => {
  await page.goto(url);
  await page.locator('#tab-maquina').click();
  await page.locator('#nombre-maquina').fill('Prueba');
  await page.locator('#btn-jugar-maquina').click();
  await expect(page.locator('#entrenador-logico')).toBeHidden();
});

test('Análisis solo después de terminar: reducción exacta y comparación de jugadas', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal', JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[{numero:'0135',buenos:0,regulares:0},{numero:'0135',buenos:0,regulares:0}]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'8642',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await expect(page.locator('#analisis-final')).toBeHidden();
  for (const [i,d] of [...'8642'].entries()) await page.locator('#intento-inputs input').nth(i).fill(d);
  await page.locator('#btn-enviar-intento').click();
  await page.locator('#btn-analizar-partida').click();
  await expect(page.locator('#analisis-final')).toBeVisible();
  await expect(page.locator('#entrenador-logico')).toBeHidden();
  await expect(page.locator('#resumen-analisis-final')).toContainText('Jugadas sin nueva información: 1');
  const filas=page.locator('#filas-analisis-final li');
  await expect(filas).toHaveCount(3);
  await expect(filas.nth(0)).toContainText('5.040 → 360');
  await expect(filas.nth(1)).toContainText('360 → 360');
  await expect(filas.nth(2)).toContainText('360 → 1');
  await filas.nth(1).locator('button').click();
  await expect(page.locator('#detalle-analisis-final')).toContainText('Repetiste un intento');
});

test('Historial: guarda una partida terminada una sola vez y permite revisarla', async ({page}) => {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.setItem('salaId','ENTRENAMIENTO');
    localStorage.setItem('rol','jugador_1');
    localStorage.setItem('nombre','Prueba');
    localStorage.setItem('partidaEntrenamientoLocal', JSON.stringify({
      estado:'jugando',modo:'entrenamiento',local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:[{numero:'0135',buenos:0,regulares:0}]},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'8642',intentos:[],listo:true}
    }));
  });
  await page.reload();
  await expect(page.locator('#pantalla-juego')).toHaveClass(/activa/);
  for (const [i,d] of [...'8642'].entries()) await page.locator('#intento-inputs input').nth(i).fill(d);
  await page.locator('#btn-enviar-intento').click();
  await expect(page.locator('#resultado-titulo')).toContainText('Acertaste');
  await page.locator('#btn-guardar-partida').click();
  await expect(page.locator('#btn-guardar-partida')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#estado-guardar-partida')).toContainText('Partida guardada');
  await expect.poll(()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('numeritos:historial:v1:')).length)).toBe(1);
  await page.reload();
  await expect(page.locator('#resultado-titulo')).toContainText('Acertaste');
  await expect(page.locator('#btn-guardar-partida')).toHaveAttribute('aria-pressed','true');
  await page.locator('#btn-salir').click();
  await page.locator('#btn-partidas-guardadas').click();
  await expect(page.locator('#filtro-favoritas')).toBeChecked();
  await expect(page.locator('#dialogo-historial')).toBeVisible();
  await expect(page.locator('#lista-historial button')).toHaveCount(1);
  await expect(page.locator('#estadisticas-historial')).toContainText('Promedio al resolver: 2 intentos');
  await page.locator('#filtro-historial').selectOption('entrenamiento');
  await expect(page.locator('#grafico-historial progress')).toHaveCount(1);
  await page.locator('#lista-historial button').click();
  await expect(page.locator('#revision-historica')).toContainText('5.040 → 1');
  await expect(page.locator('#revision-historica')).toContainText('Número objetivo: 8642');
  await page.locator('#btn-favorita-historial').click();
  await expect(page.locator('#lista-historial button')).toHaveCount(0);
  await page.locator('#filtro-favoritas').uncheck();
  await expect(page.locator('#lista-historial button')).toHaveCount(1);
  await page.locator('#filtro-historial').selectOption('maquina');
  await expect(page.locator('#lista-historial button')).toHaveCount(0);
  await page.locator('#cerrar-historial').click();
});

for (const acertar of [false,true]) {
  test('Desafío de siete: '+(acertar?'victoria en el séptimo':'derrota al agotar intentos'), async ({page}) => {
    await page.goto(url);
    await page.locator('#tab-entrenar').click();
    await page.locator('#nombre-entrenar').fill('Prueba');
    await page.locator('#btn-desafio-siete').click();
    await expect(page.locator('#ronda-badge')).toHaveText('0/7 intentos');
    await expect(page.locator('#entrenador-logico')).toBeHidden();
    // Simular una partida guardada con seis intentos válidos y un secreto conocido.
    await page.evaluate(() => localStorage.setItem('partidaEntrenamientoLocal',JSON.stringify({
      estado:'jugando',modo:'entrenamiento',desafioSiete:true,local:true,salaId:'ENTRENAMIENTO',turno:'jugador_1',ronda:1,
      jugador_1:{id:'test',nombre:'Prueba',intentos:Array.from({length:6},()=>({numero:'4567',buenos:0,regulares:0}))},
      jugador_2:{id:'sistema',nombre:'Sistema',secreto:'0123',intentos:[],listo:true}
    })));
    await page.reload();
    await expect(page.locator('#ronda-badge')).toHaveText('6/7 intentos');
    await expect(page.locator('#entrenador-logico')).toBeHidden();
    for(const [i,d] of [...(acertar?'0123':'4567')].entries())await page.locator('#intento-inputs input').nth(i).fill(d);
    await page.locator('#btn-enviar-intento').click();
    await expect(page.locator('#ronda-badge')).toHaveText('7/7 intentos');
    await expect(page.locator('#resultado-secretos')).toHaveText('El número era: 0123');
    await expect(page.getByText(acertar?'🏆 ¡Desafío superado!':'Desafío no superado',{exact:true})).toBeVisible();
  });
}

test('Importar historial: validar, confirmar, deduplicar y filtrar por dificultad', async ({page}) => {
  await page.goto(url);
  await page.locator('#btn-historial-personal').click();
  const r={id:'respaldo-prueba',fecha:'2026-11-20T12:00:00.000Z',modo:'maquina',resultado:'victoria',dificultad:'dificil',intentos:[{numero:'0135',buenos:0,regulares:0},{numero:'8642',buenos:4,regulares:0}],restantes:999,resuelto:false};
  const cargar=async (partidas:any[])=>page.locator('#archivo-historial').setInputFiles({name:'respaldo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:1,partidas}))});
  await cargar([r]);
  await expect(page.locator('#estado-importacion-historial')).toContainText('1 nuevas');
  await expect(page.locator('#lista-historial button')).toHaveCount(0);
  await page.locator('#confirmar-importacion-historial').click();
  await expect(page.locator('#lista-historial button')).toHaveCount(1);
  await expect(page.locator('#estado-importacion-historial')).toContainText('1 nuevas');
  await cargar([r]);
  await expect(page.locator('#estado-importacion-historial')).toContainText('1 ya guardadas');
  await expect(page.locator('#confirmar-importacion-historial')).toBeHidden();
  await cargar([{...r,id:'otro',intentos:[{numero:'1111',buenos:4,regulares:0}]}]);
  await expect(page.locator('#estado-importacion-historial')).toContainText('No se importó nada');
  await expect(page.locator('#lista-historial button')).toHaveCount(1);
  await cargar([{...r,resultado:'empate'}]);
  await expect(page.locator('#estado-importacion-historial')).toContainText('1 en conflicto');
  await expect(page.locator('#confirmar-importacion-historial')).toBeHidden();
  await page.locator('#filtro-historial').selectOption('maquina');
  await page.locator('#filtro-dificultad-historial').selectOption('facil');
  await expect(page.locator('#lista-historial button')).toHaveCount(0);
  await page.locator('#filtro-dificultad-historial').selectOption('dificil');
  await expect(page.locator('#lista-historial button')).toHaveCount(1);
  await page.locator('#lista-historial button').click();
  await expect(page.locator('#revision-historica')).toContainText('5.040 → 1');
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('numeritos:historial:v1:respaldo-prueba')!).resuelto)).toBe(true);
});

test('Sincronización opcional: historial disponible sin iniciar Google',async({page})=>{
  await page.goto(url);
  await page.locator('#btn-historial-personal').click();
  await expect(page.locator('#btn-google-historial')).toBeVisible();
  await expect(page.locator('#btn-sync-historial')).toBeHidden();
  await expect(page.locator('#cuenta-sync-historial')).toContainText('Sin cuenta');
  expect(await page.evaluate(()=>localStorage.getItem('numeritos:sync:uid:v1'))).toBeNull();
});

test.describe('Sincronización con Firebase simulado',()=>{
  test.use({serviceWorkers:'block'});
test('Sincroniza al recargar, desactiva Sin cambios y recupera nuevos registros', async ({page,context})=>{
  const remoto:Record<string,string>={};
  const registro=(id:string)=>({id,fecha:'2026-11-20T12:00:00.000Z',modo:'entrenamiento',resultado:'completado',dificultad:null,intentos:[{numero:'8642',buenos:4,regulares:0}],restantes:1,resuelto:true});
  let consultas=0;
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, PUT, OPTIONS','access-control-allow-headers':'content-type'};
  await context.route('https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js',route=>route.fulfill({contentType:'application/javascript',headers,body:"export const getApps=()=>[]; export const initializeApp=(cfg,name)=>({name});"}));
  await context.route('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js',route=>route.fulfill({contentType:'application/javascript',headers,body:"const user={uid:'sync-test',email:'test@example.com',getIdToken:async()=> 'test-token'}; export const getAuth=()=>({currentUser:user,authStateReady:async()=>{}}); export const setPersistence=async()=>{}; export const browserLocalPersistence={}; export const onAuthStateChanged=(auth,cb)=>{queueMicrotask(cb);return()=>{};}; export const signInWithPopup=async()=>{}; export const signOut=async(auth)=>{auth.currentUser=null;}; export class GoogleAuthProvider {}"}));
  await context.route('https://elnumerito-default-rtdb.firebaseio.com/historial_v1/**',async route=>{
    const request=route.request();
    if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    if(request.method()==='PUT'){const id=new URL(request.url()).pathname.split('/').pop()!.replace('.json','');remoto[id]=request.postDataJSON();await route.fulfill({json:remoto[id],headers});return;}
    consultas++;await route.fulfill({json:remoto,headers});
  });
  await page.goto(url);
  await expect(page.locator('#sync-resumen-lobby')).toContainText('Google conectado');
  await page.evaluate(r=>{localStorage.setItem('numeritos:sync:uid:v1','sync-test');localStorage.setItem('numeritos:historial:v1:'+r.id,JSON.stringify(r));},registro('local-1'));
  await page.reload();
  await expect.poll(()=>Object.keys(remoto)).toContain('local-1');
  await expect(page.locator('#sync-resumen-lobby')).toContainText('Historial sincronizado');
  await page.locator('#btn-historial-personal').click();
  await expect(page.locator('#btn-sync-historial')).toHaveText('Sin cambios');
  await expect(page.locator('#btn-sync-historial')).toBeDisabled();
  await page.locator('#cerrar-historial').click();
  remoto['remoto-2']=JSON.stringify(registro('remoto-2'));
  const anteriores=consultas;
  await page.reload();
  await expect.poll(()=>consultas).toBeGreaterThan(anteriores);
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('numeritos:historial:v1:remoto-2'))).not.toBeNull();
  await page.locator('#btn-historial-personal').click();
  await expect(page.locator('#btn-sync-historial')).toBeDisabled();
  await expect(page.locator('#btn-sync-historial')).toHaveText('Sin cambios');
  await page.locator('#btn-pausar-sync').click();
  await page.locator('#cerrar-historial').click();
  const pausadas=consultas;
  await page.reload();
  await expect(page.locator('#sync-resumen-lobby')).toContainText('pausada');
  await page.waitForTimeout(1800);
  expect(consultas).toBe(pausadas);
});

test('Recupera cuenta Google persistida aunque el historial aún no esté vinculado',async({page,context})=>{
  const headers={'access-control-allow-origin':'*'};
  await context.route('https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js',route=>route.fulfill({contentType:'application/javascript',headers,body:"export const getApps=()=>[]; export const initializeApp=(cfg,name)=>({name});"}));
  await context.route('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js',route=>route.fulfill({contentType:'application/javascript',headers,body:"const user={uid:'sync-test',email:'test@example.com',getIdToken:async()=> 'test-token'}; export const getAuth=()=>({currentUser:localStorage.getItem('mock-google-session')?user:null,authStateReady:async()=>{}}); export const setPersistence=async()=>{}; export const browserLocalPersistence={}; export const onAuthStateChanged=(auth,cb)=>{queueMicrotask(cb);return()=>{};}; export const signInWithPopup=async(auth)=>{localStorage.setItem('mock-google-session','1');auth.currentUser=user;}; export const signOut=async(auth)=>{localStorage.removeItem('mock-google-session');auth.currentUser=null;}; export class GoogleAuthProvider {}"}));
  let consultas=0;
  await context.route('https://elnumerito-default-rtdb.firebaseio.com/historial_v1/**',route=>{consultas++;return route.fulfill({json:null,headers});});
  await page.goto(url);
  await page.locator('#btn-historial-personal').click();
  await page.locator('#btn-google-historial').click();
  await expect(page.locator('#cuenta-sync-historial')).toContainText('test@example.com');
  await page.reload();
  // No se abre el historial ni se pulsa el botón de Google para restaurar identidad.
  await expect(page.locator('#sync-resumen-lobby')).toContainText('Google conectado');
  await page.locator('#btn-historial-personal').click();
  await expect(page.locator('#cuenta-sync-historial')).toContainText('test@example.com');
  await expect(page.locator('#btn-google-historial')).toBeHidden();
  await expect(page.locator('#btn-sync-historial')).toBeEnabled();
  expect(await page.evaluate(()=>localStorage.getItem('numeritos:sync:uid:v1'))).toBeNull();
  expect(consultas).toBe(0);
  await page.locator('#btn-pausar-sync').click();
  await page.reload();
  await page.locator('#btn-historial-personal').click();
  await expect(page.locator('#btn-google-historial')).toBeVisible();
  expect(consultas).toBe(0);
});

});

test('Exporta y restaura historial y favoritas sin cuenta ni duplicados', async ({page,context})=>{
  await context.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:4173/')?route.continue():route.abort());
  await page.goto(url);
  await page.locator('#btn-historial-personal').click();
  const record={id:'copia-test',fecha:'2026-11-20T12:00:00.000Z',modo:'entrenamiento',resultado:'completado',dificultad:null,intentos:[{numero:'8642',buenos:4,regulares:0}],restantes:1,resuelto:true};
  const upload=async (payload:string)=>page.locator('#archivo-historial').setInputFiles({name:'respaldo.json',mimeType:'application/json',buffer:Buffer.from(payload)});
  await upload(JSON.stringify({version:1,partidas:[record],favoritas:[{id:record.id,recuerdo:{nombrePropio:'Prueba',nombreOponente:'Sistema',secretoOponente:'8642',intentosOponente:[]}}]}));
  await expect(page.locator('#estado-importacion-historial')).toContainText('1 nuevas');
  await page.locator('#cancelar-importacion-historial').click();
  await expect(page.locator('#lista-historial button')).toHaveCount(0);
  await upload(JSON.stringify({version:1,partidas:[record],favoritas:[{id:record.id,recuerdo:{nombrePropio:'Prueba',nombreOponente:'Sistema',secretoOponente:'8642',intentosOponente:[]}}]}));
  await page.locator('#confirmar-importacion-historial').click();
  await expect(page.locator('#estado-importacion-historial')).toContainText('1 favoritas recuperadas');
  const download=page.waitForEvent('download');
  await page.locator('#btn-exportar-historial').click();
  const file=await download;
  const stream=await file.createReadStream();
  const chunks:Buffer[]=[];for await(const chunk of stream!)chunks.push(Buffer.from(chunk));
  const raw=Buffer.concat(chunks).toString('utf8'),backup=JSON.parse(raw);
  expect(backup.partidas).toHaveLength(1);
  expect(backup.favoritas[0].recuerdo).toEqual({nombrePropio:'Prueba',nombreOponente:'Sistema',secretoPropio:null,secretoOponente:'8642',intentosOponente:[]});
  const fresh=await context.browser()!.newContext({serviceWorkers:'block'});
  try{
    await fresh.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:4173/')?route.continue():route.abort());
    const other=await fresh.newPage();await other.goto(url);await other.locator('#btn-historial-personal').click();
    await other.locator('#archivo-historial').setInputFiles({name:'respaldo.json',mimeType:'application/json',buffer:Buffer.from(raw)});
    await other.locator('#confirmar-importacion-historial').click();
    await expect(other.locator('#estado-importacion-historial')).toContainText('1 favoritas recuperadas');
    await other.reload();await other.locator('#btn-historial-personal').click();
    await expect(other.locator('#lista-historial button')).toHaveCount(1);
    expect(await other.evaluate(()=>JSON.parse(localStorage.getItem('numeritos:historial:v1:copia-test')!).resuelto)).toBe(true);
    const restored=other.waitForEvent('download');await other.locator('#btn-exportar-historial').click();const exported=await restored;const restoredStream=await exported.createReadStream();const restoredChunks:Buffer[]=[];for await(const chunk of restoredStream!)restoredChunks.push(Buffer.from(chunk));expect(JSON.parse(Buffer.concat(restoredChunks).toString('utf8')).favoritas).toEqual(backup.favoritas);
  }finally{await fresh.close();}
});

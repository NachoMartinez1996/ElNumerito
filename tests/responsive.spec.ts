import { test, expect, Page } from '@playwright/test';

const url = 'http://127.0.0.1:4173/index.html';
async function contained(page: Page, selectors: string) {
  const errors = await page.locator(selectors).evaluateAll(elements => elements.flatMap(e => {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) return [];
    return r.left < -1 || r.right > innerWidth + 1 || r.top + scrollY < -1
      ? [e.id || e.className || e.tagName] : [];
  }));
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth + 1));
}
const sizes = [[320,568], [360,740], [390,844], [844,390], [768,1024], [1280,800]];
for (const [width,height] of sizes) {
  test(`PWA responsive ${width}×${height}: temas, pestañas, pie y diálogos`, async ({page,context}) => {
    await context.route('**/*', r => r.request().url().startsWith('http://127.0.0.1:4173/') ? r.continue() : r.abort());
    await page.setViewportSize({width,height});
    await page.goto(url);
    for (const [theme,scheme] of [['light','light'],['dark','dark'],['system','light'],['system','dark']] as const) {
      await page.emulateMedia({colorScheme:scheme});
      await page.locator('#pwa-settings-open').click();
      await expect(page.locator('#pwa-settings-menu')).toBeVisible();
      await page.locator(`[data-pwa-appearance-choice="${theme}"]`).click();
      await expect(page.locator(`[data-pwa-appearance-choice="${theme}"]`)).toHaveAttribute('aria-pressed','true');
      await expect(page.locator('html')).toHaveAttribute('data-pwa-theme',scheme);
      await contained(page,'#pwa-settings-menu,.pwa-appearance button');
      await page.locator('#pwa-settings-close').click();
      await expect(page.locator('#pwa-settings-open')).toBeFocused();
      for (const tab of ['crear','unirse','maquina','entrenar','legendario']) {
        await page.locator('#tab-'+tab).click();
        await expect(page.locator('#form-'+tab)).toBeVisible();
        await contained(page,'.pantalla.activa,.logo-container,.card,.tabs,.tab,.form-panel:not(.oculto) input,.form-panel:not(.oculto) button,.pwa-footer,.pwa-footer button,#pwa-offline-readiness,.pwa-appearance button');
      }
      const rects = await page.locator('.tab').evaluateAll(es => es.map(e => {
        const r=e.getBoundingClientRect();
        return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,clip:e.scrollWidth>e.clientWidth+1};
      }));
      expect(rects.every(r=>!r.clip)).toBeTruthy();
      for (let i=0;i<rects.length;i++) for (let j=i+1;j<rects.length;j++) {
        const a=rects[i],b=rects[j];
        expect(a.right<=b.x || b.right<=a.x || a.bottom<=b.y || b.bottom<=a.y).toBeTruthy();
      }
      await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
      const positions=await page.evaluate(()=>{const dock=document.querySelector('#pwa-dock')!,r=dock.getBoundingClientRect();return [document.querySelector('.pantalla.activa')!.getBoundingClientRect().bottom,r.top,r.bottom,innerHeight,parseFloat(getComputedStyle(document.body).paddingBottom),r.height,getComputedStyle(dock).position]});
      expect(positions[1]).toBeGreaterThanOrEqual(positions[0]);
      expect(positions[2]).toBeCloseTo(positions[3] as number,0);
      expect(positions[4]).toBeGreaterThanOrEqual(positions[5] as number);
      expect(positions[6]).toBe('fixed');
      for (const id of ['#pwa-share-open','#pwa-manual-check','#pwa-settings-open']) await expect(page.locator('#pwa-dock '+id)).toBeVisible();
    await page.locator('#pwa-settings-open').click();
    await page.locator('#pwa-offline-readiness summary').click();
    await page.locator('#pwa-offline-readiness button').click();
    await contained(page,'#pwa-offline-readiness,#pwa-offline-readiness button');
    await page.locator('#pwa-offline-readiness summary').click();
    await page.locator('#pwa-settings-close').click();
    for(const [open,dialog,close] of [
      ['#pwa-share-open','#pwa-share-dialog','#pwa-share-close'],
      ['[data-pwa-contact-open]','#pwa-contact-dialog','#pwa-contact-close'],
      ['#btn-historial-personal','#dialogo-historial','#cerrar-historial'],
      ['#btn-partidas-guardadas','#dialogo-historial','#cerrar-historial'],
    ]){
      if(open==='[data-pwa-contact-open]') await page.locator('#pwa-settings-open').click();
      await page.locator(open).click();
      await expect(page.locator(dialog)).toBeVisible();
      await contained(page,dialog);
      await page.locator(close).click();
      await expect(page.locator(dialog)).toBeHidden();
      if(open==='[data-pwa-contact-open]') await page.locator('#pwa-settings-close').click();
    }
    }
    await page.locator('#tab-entrenar').click();
    await page.locator('#nombre-entrenar').fill('Prueba');
    await page.locator('#btn-entrenar').click();
    await expect(page.locator('#pantalla-juego')).toHaveClass(/activa/);
    await contained(page,'.pantalla.activa,.jugador-panel,.digitos-inputs,.digito-input,.pwa-footer');
  });
}

test('Preparación offline: detecta un recurso faltante de la versión activa', async ({page,context,browserName}) => {
  test.skip(browserName !== 'chromium', 'Protocolo real de service worker en Chromium');
  await context.route('**/*', r => r.request().url().startsWith('http://127.0.0.1:4173/') ? r.continue() : r.abort());
  await page.goto(url);
  await page.locator('#pwa-settings-open').click();
  const summary=page.locator('#pwa-offline-readiness summary');
  await expect(summary).toContainText('Recursos básicos listos', {timeout:15000});
  const css=await page.locator('link[rel=stylesheet]').getAttribute('href');
  const version=await page.locator('meta[name=pwa-version]').getAttribute('content');
  expect(await page.evaluate(async ({css,version}) => (await caches.open('numeritos-v'+version)).delete(new URL(css!,location.href)),{css,version})).toBeTruthy();
  await summary.click();
  await page.locator('#pwa-offline-readiness button').click();
  await expect(summary).toContainText('incompleto');
  await expect(page.locator('[data-offline-missing]')).toContainText(css!);
});

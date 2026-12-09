// Testes de interface em Chromium usando dados isolados. Não conecta ao Firebase real.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const server = http.createServer((req, res) => {
  const name = path.resolve(root, '.' + new URL(req.url, 'http://local').pathname);
  if (!name.startsWith(root + path.sep) || !fs.existsSync(name)) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' })[path.extname(name)] || 'text/plain');
  res.end(fs.readFileSync(name));
});
(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 850 } });
  await ctx.addInitScript(() => {
    window.spoken = [];
    window.cancelled = 0;
    window.blockSpeech = false;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => [{lang:'pt-BR'}],
      cancel: () => { window.cancelled++; },
      speak: (u) => {
        window.spoken.push(u.text);
        if (window.blockSpeech) queueMicrotask(() => u.onerror?.({error:'not-allowed'}));
        else queueMicrotask(() => { u.onstart?.(); u.onend?.(); });
      },
    } });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  });
  await ctx.route('**/assets/firebase.js*', (route) => route.fulfill({ contentType: 'application/javascript', body: `
    window.cloudRevision = () => 'test';
    window.cloudError = e => e.message;
    db = emptyDB();
    if (sessionStorage.getItem('test-user')) {
      authUid = 'test';
      db.usuarios = [{ id:'test', email:'teste@example.invalid', nome:'Doador de teste', papel:'doador', cidade:'São Paulo', avisos:true, sangue:'', suspenso:false }];
      if(sessionStorage.getItem('seen')) db.usuarios[0].notificacoes_vistas_em=sessionStorage.getItem('seen');
      for (let i=0; i<425; i++) db.notificacoes.push({id:'n'+i,usuario_id:'test',titulo:'Aviso '+i,mensagem:'Mensagem '+i,criado:new Date(Date.UTC(2025,0,1,0,i)).toISOString(),lida:i<5});
    }
    window.cloudAction = async (action, values) => {
      const result=applyAction(action,values);
      if(action==='read_notifications') sessionStorage.setItem('seen',me().notificacoes_vistas_em);
      return result;
    };
    window.hemoraRender();
  ` }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(base + '/login.html');
    await page.locator('.login-wrap').waitFor();
    const login = await page.evaluate(() => {
      const panel=document.querySelector('.auth-form').getBoundingClientRect();
      const btn=document.querySelector('form[data-action="login"] .btn').getBoundingClientRect();
      return {width:btn.width, panelWidth:panel.width, remaining:panel.bottom-btn.bottom};
    });
    assert(login.width > login.panelWidth * .75);
    assert(login.remaining < 100);
    if (process.env.SCREENSHOTS) await page.screenshot({path:process.env.SCREENSHOTS+'/login.png'});
    await page.goto(base+'/sobre.html');
    await page.locator('.about-hero').waitFor();
    assert.equal(await page.locator('.about-page img').count(), 2);
    assert.equal(await page.locator('.about-team').count(), 0);
    await page.locator('#privacidade').waitFor();
    assert(await page.locator('.about-page img').evaluateAll(imgs=>imgs.every(i=>i.complete && i.naturalWidth>0)));
    if (process.env.SCREENSHOTS) await page.screenshot({path:process.env.SCREENSHOTS+'/sobre.png', fullPage:true});
    for (const width of [320,390,768]) {
      await page.setViewportSize({width,height:800});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Sobre sem rolagem horizontal '+width);
    }
    await page.setViewportSize({width:1600,height:850});
    await page.evaluate(()=>sessionStorage.setItem('test-user','1'));
    await page.goto(base+'/notificacoes.html');
    await page.locator('.notification-row').first().waitFor();
    assert.equal(await page.locator('.notification-row').count(),425);
    assert.equal(await page.locator('.is-unread').count(),420);
    const before = await page.locator('.notification-row').first().boundingBox();
    await page.getByRole('button',{name:'Marcar todas como lidas'}).click();
    await page.getByRole('button',{name:'Marcar todas como lidas'}).isDisabled();
    await page.waitForFunction(()=>document.querySelectorAll('.is-read').length===425);
    const after=await page.locator('.notification-row').first().boundingBox();
    assert.equal(before.width,after.width);
    assert.equal(before.height,after.height);
    assert.equal(await page.locator('.notification-row').count(),425);
    await page.reload();
    await page.waitForFunction(()=>document.querySelectorAll('.is-read').length===425);
    await page.setViewportSize({width:390,height:800});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if (process.env.SCREENSHOTS) await page.screenshot({path:process.env.SCREENSHOTS+'/notificacoes.png'});
    await page.goto(base+'/config.html');
    await page.locator('[data-reading-toggle]').check();
    await page.waitForFunction(()=>spoken.some(x=>x.includes('Configurações')));
    assert(await page.locator('.reading-toolbar').isVisible());
    await page.goto(base+'/sobre.html');
    await page.waitForFunction(()=>spoken.some(x=>x.includes('Toda vida merece')));
    await page.waitForFunction(()=>spoken.some(x=>x.includes('Privacidade e segurança')));
    await page.locator('.about-goal h3').first().click();
    assert(await page.evaluate(()=>spoken.at(-1).includes('Incentivar a doação')));
    await page.locator('[data-reading-pause]').first().click();
    const len=await page.evaluate(()=>spoken.length);
    await page.locator('.about-goal h3').first().click();
    assert.equal(await page.evaluate(()=>spoken.length),len);
    await page.locator('[data-reading-pause]').first().click();
    assert(await page.evaluate(()=>spoken.length>len));
    await page.goto(base+'/login.html');
    await page.locator('input[name="senha"]').fill('segredo1234');
    await page.locator('input[name="senha"]').click();
    assert(!await page.evaluate(()=>spoken.some(x=>x.includes('segredo1234'))));
    await page.evaluate(()=>window.blockSpeech=true);
    await page.locator('[data-reading-page]').first().click();
    await page.waitForFunction(()=>document.querySelector('[data-reading-status]').textContent.includes('Toque em Retomar'));
    await page.evaluate(()=>window.blockSpeech=false);
    await page.locator('[data-reading-pause]').first().click();
    await page.waitForFunction(()=>document.querySelector('[data-reading-status]').textContent.includes('Modo de leitura ativo'));
    await page.locator('[data-reading-off]').click();
    await page.reload();
    await page.locator('.login-wrap').waitFor();
    assert(!await page.locator('.reading-toolbar').isVisible());
    assert.equal(errors.length,0,errors.join('\n'));
    console.log('PASS: login desktop, Sobre responsivo e imagens, 425 notificações (marcação e recarga), leitura entre páginas, clique, pausa, retomada, senha protegida e fallback de áudio.');
  } finally { await browser.close(); server.close(); }
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});

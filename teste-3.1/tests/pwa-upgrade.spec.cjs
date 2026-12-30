const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, expect } = require('playwright/test');

test.use({ channel: 'chrome' });

const folder = path.resolve('teste-3.1');
const previous = '56ab4fb8f3f0b112b269663c701c6b2aa88c5ffe';
const legacy = new Map(['index.html', 'sw.js'].map(file => [
  file, execFileSync('git', ['show', previous + ':teste-3.1/' + file]),
]));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp' };

async function serveBeta(assetOverride = () => undefined) {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/qa-status') {
      res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Beta update test</title>');
      return;
    }
    const file = pathname.slice('/teste-3.1/'.length) || 'index.html';
    const target = path.resolve(folder, file);
    if (!pathname.startsWith('/teste-3.1/') || !target.startsWith(folder + path.sep) ||
        !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store' });
    res.end(assetOverride(file) ?? fs.readFileSync(target));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, base: 'http://127.0.0.1:' + server.address().port + '/teste-3.1/' };
}

async function switchIdentity(page,uid){
 await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
 const before=await page.evaluate(()=>window.RedeProfDados?.current().uid??null);
 if(before!==uid){
  await page.evaluate(value=>window.dispatchEvent(new CustomEvent('qa-auth',{detail:value?{uid:value,displayName:value}:null})),uid).catch(e=>{if(!/context|navigation/i.test(e.message))throw e;});
  await page.waitForFunction(id=>window.RedeProfDados?.current().uid===id&&!document.documentElement.hasAttribute('data-rp-session-loading'),uid);
 }
}
test('Beta update preserves the archived legacy plan and replaces only its old cache', async ({ browser }) => {
  let updated = false;
  const { server, base } = await serveBeta(file => updated ? undefined : legacy.get(file));
  const context = await browser.newContext();
  try {
    const oldPage = await context.newPage();
    await oldPage.goto(base, { waitUntil: 'domcontentloaded' });
    await oldPage.waitForFunction(() => navigator.serviceWorker.controller);
    assert.match(await oldPage.locator('.version').textContent(), /BETA 3\.4\.1$/);
    const plan = {
      id: 'qa-upgrade', titulo: 'Plano fictício', atualizado: '2026-12-10T00:00:00Z',
      dados: { modo: 'plano', tema: 'Plano fictício' }, html: '<p>Plano fictício preservado</p>',
    };
    assert.equal(await oldPage.evaluate(item => persistirBiblioteca([item]), plan), true);
    await oldPage.evaluate(() => caches.open('qa-unrelated-cache'));
    updated = true;
    await oldPage.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await oldPage.waitForFunction(async () => (await navigator.serviceWorker.ready).waiting?.state === 'installed');
    await oldPage.close();

    const newPage = await context.newPage();
    await newPage.goto(new URL('/qa-status', base).href);
    await newPage.waitForFunction(async scope => {
      const registration = await navigator.serviceWorker.getRegistration(scope);
      if(registration?.active?.state!=='activated'||registration.waiting)return false;
      // The legacy version can report activated while the new registration is taking over.
      // Require an acknowledgement from the actual versioned worker, not merely a state flag.
      const reply=await new Promise(resolve=>{
        const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();resolve(null)},500);
        channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data)};
        try{registration.active.postMessage({type:'PA_PRUNE_LEGACY'},[channel.port2])}catch{clearTimeout(timer);channel.port1.close();resolve(null)}
      });
      return /^planejaaula-beta31-offline-build-/.test(reply?.cache||'')&&!(await caches.has('planejaaula-beta31-offline-v23'));
    }, base);
    await newPage.goto(base, { waitUntil: 'domcontentloaded' });
    await newPage.waitForFunction(() => navigator.serviceWorker.controller);
    const release = JSON.parse(fs.readFileSync(path.join(folder, 'release.json'), 'utf8'));
    assert.equal(await newPage.locator('.version').textContent(), 'BETA ' + release.version);
    assert.equal(await newPage.evaluate(()=>biblioteca.length),0);
    assert.deepEqual(await newPage.evaluate(()=>JSON.parse(localStorage.getItem('planejaaula-teste212-biblioteca-v1')).find(item=>item.id==='qa-upgrade')),plan);
    // The controller transition and legacy in-flight fetches are asynchronous.
    // The new shell/assets and the client cleanup message must remove stale caches.
    await expect.poll(()=>newPage.evaluate(()=>caches.has('planejaaula-beta31-offline-v23')),{timeout:12000}).toBe(false);
    const keys = await newPage.evaluate(() => caches.keys());
    assert(keys.includes('planejaaula-beta31-offline-build-' + release.version));
    assert(keys.includes('qa-unrelated-cache'));
    assert(!keys.includes('planejaaula-beta31-offline-v23'));
    // A legacy request finishing late can recreate the old cache. The bounded
    // transition cleanup removes it even before another shell navigation.
    await newPage.evaluate(async()=>{await caches.open('planejaaula-beta31-offline-build-qa-waiting');await caches.open('planejaaula-beta31-offline-v23');});
    await expect.poll(()=>newPage.evaluate(()=>caches.has('planejaaula-beta31-offline-v23')),{timeout:10000}).toBe(false);
    await newPage.reload({waitUntil:'domcontentloaded'});
    const afterLateCache=await newPage.evaluate(()=>caches.keys());
    assert(!afterLateCache.includes('planejaaula-beta31-offline-v23'));
    assert(afterLateCache.includes('planejaaula-beta31-offline-build-qa-waiting'));
    assert(afterLateCache.includes('qa-unrelated-cache'));
    await context.setOffline(true);
    await newPage.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await newPage.evaluate(()=>biblioteca.length),0);
    assert.deepEqual(await newPage.evaluate(()=>JSON.parse(localStorage.getItem('planejaaula-teste212-biblioteca-v1')).find(item=>item.id==='qa-upgrade')),plan);
    const marca=newPage.locator('body > header .brand img');
    await expect.poll(()=>marca.evaluate(img=>img.naturalWidth)).toBe(192);
    const pipa = newPage.locator('#dashboard .pa-assistant-entry img');
    await expect(pipa).toHaveAttribute('src','./pipa-assistente-v2.webp');
    await expect(pipa).toHaveJSProperty('naturalWidth', 1254);
    await newPage.locator('#dashboard .pa-assistant-entry').click();
    await expect(newPage.locator('#assistenteProfessor')).toBeVisible();
    for (const avatar of await newPage.locator('#assistenteProfessor img[src*="pipa-assistente"]').all()) {
      await expect(avatar).toHaveAttribute('src','./pipa-assistente-v2.webp');
      await expect(avatar).toHaveJSProperty('naturalWidth',1254);
    }
    const manifest=await newPage.evaluate(async()=>{
      const url=document.querySelector('link[rel=manifest]').href;
      return (await fetch(url)).json();
    });
    expect(manifest.id).toBe('./');
    expect(manifest.name).toBe('Rede Prof');
    expect(manifest.short_name).toBe('Rede Prof');
    expect(manifest.icons.map(icon=>icon.src)).toEqual(['redeprof-192.png?v=4.6.6','redeprof-512.png?v=4.6.6']);
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Question copies appear only in the selected local account', async ({ browser }) => {
  const auth = `
    export async function prepareAuth() {
      return {
        subscribe(listener) {
          listener(JSON.parse(sessionStorage.getItem('qa-auth-state')||'null'));
          window.addEventListener('qa-auth', event => {sessionStorage.setItem('qa-auth-state',JSON.stringify(event.detail));listener(event.detail);});
        },
        synchronizationEnabled() { return false; }
      };
    }
  `;
  const { server, base } = await serveBeta(file => file === 'firebase/auth.js' ? auth : undefined);
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    const question = { id: 'qa-question', disciplina: 'Educação Física', serie: '2º ano',
      conteudo: 'Atletismo', tipo: 'objetiva', origem: 'manual',
      alternativas: [{ id: 'qa-wrong', texto: 'Distrator fictício' }, { id: 'qa-correct', texto: 'Alternativa correta fictícia' }],
      respostaCorreta: 'qa-correct',
      enunciado: 'Questão fictícia de atletismo', atualizado: '2026-12-10T00:00:00Z' };
    await page.evaluate(async item => {
      const { abrirBanco, salvar } = await import('./modules/questoes-db.js');
      const db = await abrirBanco(document.documentElement.dataset.bqDb || undefined);
      try { await salvar(db, item); } finally { db.close(); }
    }, question);

    await page.getByRole('button', { name: 'Banco de questões', exact: true }).click();
    const save = page.getByRole('button', { name: 'Salvar nesta conta' });
    await save.click();
    await expect(page.locator('#bqStatus')).toContainText('Entre com Google');

    const switchAccount = uid => switchIdentity(page,uid);
    const homeAccount = page.locator('#paHomeAccount');
    await expect(homeAccount).toContainText('Entrar com Google');
    await switchAccount('qa-account-a');
    await expect(homeAccount).toContainText('qa-account-a');
    await expect(homeAccount).toContainText('Google conectado');
    await page.getByRole('button',{name:'Banco de questões',exact:true}).click();
    await expect(page.getByRole('heading',{name:question.enunciado})).toHaveCount(0);
    await page.evaluate(async item=>{const {abrirBanco,salvar}=await import('./modules/questoes-db.js');const db=await abrirBanco(document.documentElement.dataset.bqDb);try{await salvar(db,item);}finally{db.close();}},question);
    await page.getByRole('button',{name:'Visão geral',exact:true}).click();
    await page.getByRole('button',{name:'Banco de questões',exact:true}).click();
    page.once('dialog', dialog => dialog.dismiss());
    await save.click();
    await expect(page.locator('#bqStatus')).toContainText('Cópia cancelada.');
    page.once('dialog', dialog => dialog.accept());
    await save.click();
    await expect(page.locator('#bqStatus')).toContainText('Questão salva na biblioteca desta conta');
    page.once('dialog', dialog => dialog.accept());
    await save.click();
    await expect(page.locator('#bqStatus')).toContainText('Esta questão já está na biblioteca');

    await page.locator('#paGoogleSession').click();
    const accountDialog = page.getByRole('dialog', { name: 'Conta Google' });
    await expect(accountDialog.locator('[data-questions]')).toHaveCount(0);
    await expect(accountDialog.getByRole('button', { name: /backup/i })).toHaveCount(0);
    await accountDialog.getByRole('button',{name:'Fechar janela da conta'}).click();
    await page.locator('#paBackupAbrir').click();
    await page.locator('#paBackupConta').click();
    const backupDialog = page.getByRole('dialog', { name: 'Backup e sincronização' });
    await backupDialog.getByLabel('Seção', { exact: true }).selectOption('questions');
    const bank = backupDialog.locator('[data-questions]');
    const copied = bank.getByText(question.enunciado, { exact: false });
    await expect(copied).toHaveCount(1);
    await bank.getByLabel('Origem').selectOption('ia');
    await expect(copied).toHaveCount(0);
    await bank.getByLabel('Origem').selectOption('manual');
    await expect(copied).toHaveCount(1);
    const openCopies=async()=>{await page.locator('#paBackupAbrir').click();await page.locator('#paBackupConta').click();await backupDialog.getByLabel('Seção',{exact:true}).selectOption('questions');};
    await switchAccount('qa-account-b');await openCopies();
    await expect(copied).toHaveCount(0);
    await switchAccount('qa-account-a');await openCopies();
    await expect(copied).toHaveCount(1);
    await backupDialog.getByRole('button', { name: 'Fechar backup e sincronização' }).click();
    await page.getByRole('button',{name:'Banco de questões',exact:true}).click();
    await expect(page.getByRole('heading', { name: question.enunciado })).toBeVisible();

    await page.locator('#bqMontar').click();
    await page.locator('#bqProvaAcervo').getByRole('checkbox', { name: /Questão fictícia/ }).check();
    await page.locator('#bqMontador').getByLabel('Acervo', { exact: true }).selectOption('conta');
    await page.locator('#bqProvaAcervo').getByRole('checkbox', { name: /Questão fictícia/ }).check();
    await expect(page.locator('#bqProvaOrdem').getByRole('button', { name: 'Remover' })).toHaveCount(1);
    await page.getByLabel('Quantidade de cadernos').selectOption('2');
    await page.getByLabel(/Embaralhar alternativas/).check();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Preparar cadernos' }).click();
    await page.getByLabel('Caderno', { exact: true }).selectOption('1');
    await page.evaluate(() => {
      const open = window.open;
      window.open = (...args) => {
        const popup = open(...args);
        if (popup) popup.print = () => {};
        return popup;
      };
    });
    const studentPopup = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Imprimir prova do estudante' }).click();
    const student = await studentPopup;
    const studentAlternative = student.getByText(/^[A-E]\) Alternativa correta fictícia$/);
    await expect(studentAlternative).toBeVisible();
    const letter = (await studentAlternative.textContent())[0];
    await expect(student.getByText(/^Resposta:/)).toHaveCount(0);
    const originalPages = await student.locator('article').allTextContents();
    await student.close();

    const teacherPopup = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Imprimir gabarito' }).click();
    const teacher = await teacherPopup;
    await expect(teacher.getByText('Resposta: '+letter, { exact: true })).toBeVisible();
    await teacher.close();
    await page.getByRole('button', { name: 'Salvar prova montada', exact: true }).click();
    await expect(page.locator('#bqProvasStatus')).toContainText('Prova salva neste dispositivo');

    await switchAccount('qa-account-b');
    await page.getByRole('button',{name:'Banco de questões',exact:true}).click();await page.locator('#bqMontar').click();
    await expect(page.locator('#bqProvaOrdem').getByRole('button', { name: 'Remover' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Imprimir gabarito' })).toBeDisabled();
    await page.getByRole('button', { name: 'Provas salvas', exact: true }).click();
    const archive = page.getByRole('dialog', { name: 'Provas salvas neste dispositivo' });
    await expect(archive.getByRole('status')).toContainText('Nenhuma prova salva');
    await page.reload();
    await switchAccount('qa-account-a');
    await page.evaluate(async item => {
      const {createAccountStorage}=await import('./firebase/account-storage.js');
      const account=createAccountStorage({uid:'qa-account-a'});
      account.put('questions',{...item,enunciado:'Questão alterada depois de salvar'});
    },question);
    await page.getByRole('button', { name: 'Banco de questões', exact: true }).click();
    await page.locator('#bqMontar').click();
    await page.getByRole('button', { name: 'Provas salvas', exact: true }).click();
    await archive.getByLabel('Caderno salvo').selectOption('1');
    await page.evaluate(() => {
      const open=window.open;
      window.open=(...args)=>{
        const popup=open(...args);
        if(popup)popup.print=()=>{};
        return popup;
      };
    });
    const savedStudentPopup=page.waitForEvent('popup');
    await archive.getByRole('button',{name:'Imprimir prova salva',exact:true}).click();
    const savedStudent=await savedStudentPopup;
    await expect(savedStudent.getByRole('heading')).toContainText('Caderno B');
    assert.deepEqual(await savedStudent.locator('article').allTextContents(),originalPages);
    await savedStudent.close();
    const savedTeacherPopup=page.waitForEvent('popup');
    await archive.getByRole('button',{name:'Imprimir gabarito salvo',exact:true}).click();
    const savedTeacher=await savedTeacherPopup;
    await expect(savedTeacher.getByText('Resposta: '+letter,{exact:true})).toBeVisible();
    await savedTeacher.close();
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Mobile menu exposes sections and moves focus to the destination', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    const quick = page.getByRole('navigation', { name: 'Navegação rápida' });
    const menuButton = quick.getByRole('button', { name: 'Menu', exact: true });
    const menu = page.getByRole('dialog', { name: /^Menu · Gestão$/ });
    await expect(quick.getByRole('button', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
    await menuButton.click();
    await expect(menu).toBeVisible();
    await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(menuButton).toBeFocused();
    await menuButton.click();
    await menu.getByRole('button', { name: 'Banco de questões', exact: true }).click();
    await expect(menu).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Banco de questões', exact: true })).toBeFocused();
    await menuButton.click();
    await expect(menu.getByRole('button', { name: 'Banco de questões', exact: true })).toHaveAttribute('aria-current', 'page');
    await menu.getByRole('button', { name: 'Fechar', exact: true }).click();
    await quick.getByRole('button', { name: 'Agenda', exact: true }).click();
    await expect(quick.getByRole('button', { name: 'Agenda', exact: true })).toHaveAttribute('aria-current', 'page');

    await quick.getByRole('button', { name: 'Minhas turmas', exact: true }).click();
    await expect(page.locator('#turmas')).toBeVisible();
    await expect(quick.getByRole('button', { name: 'Minhas turmas', exact: true })).toHaveAttribute('aria-current','page');
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(quick).toBeHidden();
    const headerMenu = page.getByRole('button', { name: 'Alternar menu' });
    await headerMenu.click();
    await expect(headerMenu).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#paSidebar').getByRole('button', { name: 'Banco de questões' })).toBeVisible();
    const skip = page.getByRole('link', { name: 'Ir para o conteúdo' });
    await skip.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Returning from a material or question restores the working list', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    const stamp = '2026-12-10T00:00:00Z';
    await page.evaluate(async date => {
      const { abrirBanco, salvarLote } = await import('./modules/questoes-db.js');
      const title = i => 'Atletismo ' + String(i).padStart(2, '0');
      const dados = i => ({ conteudo: title(i), modo: 'plano', disciplina: 'Educação Física', serie: '2º ano' });
      const set = Array.from({ length: 24 }, (_, i) => i);
      persistirBiblioteca(set.map(i => ({
        id: 'plan-'+i, dados: dados(i), atualizado: date, html: '<p>Plano fictício</p>'
      })));
      const db = await abrirBanco(document.documentElement.dataset.bqDb || undefined);
      try {
        await salvarLote(db,set.map(i=>({
          ...dados(i), id: 'question-'+i, tipo: 'discursiva', dificuldade: 'media',
          enunciado: title(i), respostaEsperada: 'Resposta fictícia', atualizado: date
        })));
      } finally { db.close(); }
    }, stamp);
    await page.locator('#paSidebar').getByRole('button', { name: 'Planos de aula', exact: true }).click();
    await page.locator('#buscaPlanos').fill('Atletismo');

    const choose=async(id,nome)=>{
      await page.locator('#'+id+'Gatilho').click();
      await page.locator('#paSeletor').getByRole('button',{name:nome,exact:true}).click();
    };
    await page.locator('#rpBibliotecaFiltros summary').click();
    await choose('filtroDisciplina','Educação Física');
    await choose('ordemUX','Título A–Z');
    const open = page.locator('[data-material-biblioteca="plan-15"]').getByRole('button', { name: 'Abrir', exact: true });
    await open.scrollIntoViewIfNeeded();
    const libraryScroll = await page.evaluate(() => scrollY);
    expect(libraryScroll).toBeGreaterThan(0);
    await open.click();
    await expect(page.locator('#painelResultado')).toBeVisible();
    await page.locator('#painelResultado').getByRole('button', { name: /Biblioteca/ }).click();
    await expect(page.locator('#buscaPlanos')).toHaveValue('Atletismo');
    await expect(page.locator('#filtroDisciplina')).toHaveValue('Educação Física');
    await expect(page.locator('#ordemUX')).toHaveValue('titulo');
    await expect(open).toBeFocused();
    expect(Math.abs((await page.evaluate(() => scrollY))-libraryScroll)).toBeLessThan(8);

    await page.locator('#paSidebar').getByRole('button', { name: 'Banco de questões', exact: true }).click();
    await page.locator('#bqBusca').fill('Atletismo');
    await page.locator('#rpBqFiltros > summary').click();
    await page.locator('#bqFiltroTipo').selectOption('discursiva');
    await expect(page.locator('#rpBqFiltroResumo')).toHaveText('1 ativo');
    await page.locator('#bqMais').click();
    const edit = page.locator('[data-editar-questao="question-22"]');
    await edit.scrollIntoViewIfNeeded();
    const questionScroll = await page.evaluate(() => scrollY);
    await edit.click();
    await expect(page.locator('#bqForm')).toBeVisible();
    await page.locator('#bqCancelar').click();
    await expect(page.locator('#bqBusca')).toHaveValue('Atletismo');
    await expect(page.locator('#bqFiltroTipo')).toHaveValue('discursiva');
    await expect(edit).toBeFocused();
    expect(Math.abs((await page.evaluate(() => scrollY))-questionScroll)).toBeLessThan(8);
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Question editor actions stay within reach on a short mobile viewport', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    await page.evaluate(async () => {
      const { abrirBanco, salvar } = await import('./modules/questoes-db.js');
      const db = await abrirBanco(document.documentElement.dataset.bqDb || undefined);
      try {
        await salvar(db,{ id:'qa-editor', enunciado:'Questão para editar no celular',
          disciplina:'Educação Física', serie:'2º ano', conteudo:'Atletismo',
          dificuldade:'media', tipo:'discursiva', respostaEsperada:'Resposta fictícia',
          atualizado:'2026-12-10T00:00:00Z' });
      } finally { db.close(); }
    });
    await page.locator('[data-mobile-menu]').click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Banco de questões', exact: true }).click();
    const edit = page.locator('[data-editar-questao="qa-editor"]');
    await edit.click();
    await page.setViewportSize({ width: 390, height: 500 });
    const question = page.locator('#bq-enunciado');
    await question.fill('Questão editada no celular');
    const actions = page.locator('#bqEditorActions');
    const footer = page.locator('#paMobileNav');
    const rect = await actions.boundingBox();
    const nav = await footer.boundingBox();
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.y + rect.height).toBeLessThanOrEqual(nav.y);
    expect(await actions.evaluate(el => getComputedStyle(el).position)).toBe('sticky');
    const field = await question.boundingBox();
    expect(field.y + field.height).toBeLessThanOrEqual(rect.y);
    await actions.getByRole('button', { name: 'Salvar questão', exact: true }).click();
    await expect(page.locator('#bqForm')).toBeHidden();
    await expect(page.getByRole('heading',{ name:'Questão editada no celular' })).toBeVisible();
    await edit.click();
    await actions.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(page.locator('#bqForm')).toBeHidden();
    await expect(edit).toBeFocused();
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Mobile planner keeps step and generation actions above the bottom menu', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ viewport: { width: 390, height: 580 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    const quick = page.getByRole('navigation', { name: 'Navegação rápida' });
    await page.locator('#redeprofAmbientes').getByRole('button',{name:'IA e criação',exact:true}).click();
    const create = () => quick.getByRole('button', { name: 'Criar material', exact: true }).click();
    await create();
    await expect(page.locator('#rpCriacao')).toBeVisible();
    await expect(quick.getByRole('button',{name:'Criar material',exact:true})).toHaveAttribute('aria-current','page');
    await page.locator('#rpCriacao').getByRole('button', { name: /^Plano de aula/ }).click();
    const nav = page.locator('#uxWizardNav');
    const steps = page.locator('#passosUX');
    const next = nav.getByRole('button', { name: /Continuar/ });
    await expect(steps.getByRole('button', { name: /Dados/ })).toHaveAttribute('aria-current','step');
    await page.locator('#disciplina').selectOption('Educação Física');
    await page.locator('#serie').selectOption({ index: 1 });
    await page.locator('#conteudo').fill('Atletismo fictício');
    await next.click();
    await expect(steps.getByRole('button', { name: /Pedagogia/ })).toBeFocused();
    await page.locator('#observacoes').fill('Observação para o teste');
    const actions = await nav.boundingBox(), bottom = await quick.boundingBox();
    expect(actions.y).toBeGreaterThanOrEqual(0);
    expect(actions.y+actions.height).toBeLessThanOrEqual(bottom.y);
    await nav.getByRole('button', { name: 'Voltar' }).click();
    await expect(page.locator('#conteudo')).toHaveValue('Atletismo fictício');
    await next.click();
    await expect(page.locator('#observacoes')).toHaveValue('Observação para o teste');
    await next.click();
    await expect(steps.getByRole('button', { name: /Revisar/ })).toHaveAttribute('aria-current','step');
    await expect(nav.getByRole('button', { name: /Gerar plano com a Pipa/ })).toBeVisible();
    await nav.getByRole('button', { name: /Gerar plano demonstrativo/ }).click();
    await expect(page.locator('#painelResultado')).toBeVisible();
    await create();
    await page.locator('#rpCriacao').getByRole('button', { name: /^Provas e atividades/ }).click();
    await steps.getByRole('button', { name: /Revisar/ }).click();
    await expect(nav.getByRole('button', { name: /Gerar avaliação com a Pipa/ })).toBeVisible();
    await expect(nav.getByRole('button', { name: /Gerar plano demonstrativo/ })).toBeHidden();
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Local planner drafts resume their fields and step without storing input secrets', async ({ browser }) => {
  const auth = `export async function prepareAuth(){
    return {subscribe(listener){
      listener(JSON.parse(sessionStorage.getItem('qa-auth-state')||'null'));
      window.addEventListener('qa-auth',e=>{sessionStorage.setItem('qa-auth-state',JSON.stringify(e.detail));listener(e.detail);});
    },synchronizationEnabled(){return false}};
  }`;
  const { server, base } = await serveBeta(file => file === 'firebase/auth.js' ? auth : undefined);
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    const dashboard = page.locator('#dashboard');
    const steps = page.locator('#passosUX');
    const resume = dashboard.locator('#rascunhoResumo').getByRole('button', { name: 'Retomar', exact:true });
    const create = async tipo=>{
      await dashboard.locator('#redeprofAmbientes').getByRole('button',{name:'IA e criação',exact:true}).click();
      await dashboard.locator('#rpPipaInicio').getByRole('button',{name:'Criar manualmente',exact:true}).click();
      await page.getByRole('dialog',{name:'Criar material',exact:true}).getByRole('button',{name:tipo,exact:true}).click();
    };
    await expect(resume).toBeHidden();
    await create('Plano de aula');
    await page.locator('#disciplina').selectOption('Educação Física');
    await page.locator('#serie').selectOption({ index: 1 });
    await page.locator('#conteudo').fill('Atletismo em rascunho');
    await page.locator('#uxProximo').click();
    await page.locator('#observacoes').fill('Retomar a parte prática');
    await page.locator('#uxProximo').click();
    await expect(page.locator('#tokenIA,#bqIAToken')).toHaveCount(0);
    await page.evaluate(() => {
      document.getElementById('referencia').value='texto-de-pdf-nao-persistir';
    });
    const raw = await page.evaluate(() => localStorage.getItem('planejaaula-rascunho-v1:visitante'));
    expect(raw).not.toContain('senha-de-teste');
    expect(raw).not.toContain('texto-de-pdf');
    await page.reload();
    await expect(dashboard.locator('#rascunhoResumo')).toContainText('Atletismo em rascunho');
    await resume.click();
    await expect(steps.getByRole('button', { name:/Revisar/ })).toHaveAttribute('aria-current','step');
    await expect(page.locator('#tokenIA')).toHaveCount(0);
    await page.locator('#uxAnterior').click();
    await expect(page.locator('#observacoes')).toHaveValue('Retomar a parte prática');
    await page.locator('#uxAnterior').click();
    await expect(page.locator('#conteudo')).toHaveValue('Atletismo em rascunho');

    const goHome = () => page.locator('#paSidebar').getByRole('button', { name:'Visão geral', exact:true }).click();
    const switchAccount=uid=>switchIdentity(page,uid);
    await goHome();
    const stale=await resume.elementHandle();
    await switchAccount('qa-draft-a');
    await expect(resume).toBeHidden();
    await expect(stale.evaluate(button=>button.click())).rejects.toThrow();
    await expect(dashboard).toBeVisible();
    await create('Prova ou atividade');
    await expect(page.locator('#modo')).toHaveValue('avaliacao');
    await page.locator('#conteudo').fill('Avaliação da conta de teste');
    await goHome();
    await expect(dashboard.locator('#rascunhoResumo')).toContainText('Avaliação da conta de teste');
    await switchAccount(null);
    await expect(dashboard.locator('#rascunhoResumo')).toContainText('Atletismo em rascunho');
    await resume.click();
    await steps.getByRole('button', { name:/Revisar/ }).click();
    await page.getByRole('button',{name:/Gerar plano demonstrativo/}).click();
    await expect(page.locator('#painelResultado')).toBeVisible();
    await goHome();
    await expect(resume).toBeHidden();
    await switchAccount('qa-draft-a');
    await expect(dashboard.locator('#rascunhoResumo')).toContainText('Avaliação da conta de teste');
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Browser back and forward restore the previous workspace screen and list context', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    const nav=page.locator('#paSidebar');
    const open=name=>nav.getByRole('button',{name,exact:true}).click();
    await page.evaluate(async()=>{
      const {abrirBanco,salvarLote}=await import('./modules/questoes-db.js');
      const db=await abrirBanco(document.documentElement.dataset.bqDb||undefined);
      try{
        await salvarLote(db,Array.from({length:24},(_,i)=>({
          id:'history-'+i,enunciado:'Atletismo '+i,disciplina:'Educação Física',
          tipo:'discursiva',atualizado:'2026-12-10T00:00:00Z'
        })));
      }finally{db.close();}
      persistirBiblioteca([{id:'history-material',dados:{modo:'plano',conteudo:'Atletismo no ensino médio'},
        html:'<p>Plano fictício</p>',atualizado:'2026-12-10T00:00:00Z'}]);
    });
    await open('Banco de questões');
    await page.locator('#bqBusca').fill('Atletismo');
    await page.locator('#rpBqFiltros > summary').click();
    await page.locator('#bqFiltroTipo').selectOption('discursiva');
    await expect(page.locator('#rpBqFiltroResumo')).toHaveText('1 ativo');
    await page.locator('#bqMais').click();
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    await page.locator('[data-editar-questao="history-22"]').scrollIntoViewIfNeeded();
    const top=await page.evaluate(()=>scrollY);
    expect(top).toBeGreaterThan(0);
    await open('Calendário pedagógico');
    await expect(page.locator('#calendario')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#bancoQuestoes')).toBeVisible();
    await expect(page.locator('#bqBusca')).toHaveValue('Atletismo');
    await expect(page.locator('#bqFiltroTipo')).toHaveValue('discursiva');
    await expect(page.locator('[data-editar-questao="history-22"]')).toBeVisible();
    await expect.poll(async()=>Math.abs((await page.evaluate(()=>scrollY))-top)).toBeLessThan(8);
    await expect(nav.getByRole('button',{name:'Banco de questões'})).toHaveAttribute('aria-current','page');
    await page.goForward();
    await expect(page.locator('#calendario')).toBeVisible();
    await open('Planos de aula');
    await page.locator('#buscaPlanos').fill('Atletismo');
    await page.locator('#listaPlanos').getByRole('button',{name:'Abrir',exact:true}).click();
    await expect(page.locator('#painelResultado')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#biblioteca')).toBeVisible();
    await expect(page.locator('#buscaPlanos')).toHaveValue('Atletismo');
    await page.goForward();
    await expect(page.locator('#tituloMaterialUX')).toHaveText('Atletismo no ensino médio');
    await expect(page.locator('#painelResultado')).toBeVisible();
  }finally{
    await context.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('General search finds local items and opens results in the right workspace', async ({ browser }) => {
  const auth=`export async function prepareAuth(){
    return {subscribe(listener){listener(JSON.parse(sessionStorage.getItem('qa-auth-state')||'null'));window.addEventListener('qa-auth',e=>{sessionStorage.setItem('qa-auth-state',JSON.stringify(e.detail));listener(e.detail);});},
    synchronizationEnabled(){return false}};
  }`;
  const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  try{
    const page=await context.newPage();
    await page.goto(base);
    await page.evaluate(async()=>{
      const dados={disciplina:'Educação Física',serie:'2º ano',turmaIdentificacao:'2G'};
      const atualizado='2026-12-10T00:00:00Z';
      persistirBiblioteca([
       {id:'search-plan',dados:{...dados,modo:'plano',conteudo:'Plano de atletismo'},html:'<p>Conteúdo do plano</p>',atualizado},
       {id:'search-test',dados:{...dados,modo:'avaliacao',conteudo:'Prova de atletismo'},html:'<p>Conteúdo da prova</p>',atualizado}
      ]);
      const {abrirBanco,salvar}=await import('./modules/questoes-db.js');
      const db=await abrirBanco(document.documentElement.dataset.bqDb||undefined);
      try{await salvar(db,{id:'search-question',...dados,enunciado:'Questão sobre atletismo',tipo:'discursiva',
       respostaEsperada:'Resposta fictícia',atualizado});}finally{db.close();}
      const {createAccountStorage}=await import('./firebase/account-storage.js');
      createAccountStorage({uid:'qa-search-a'}).put('materials',{id:'search-private',
       dados:{...dados,modo:'plano',conteudo:'Atletismo da conta de teste'},html:'<p>Texto privado fictício</p>'});
    });
    const button=page.getByRole('button',{name:'Busca geral',exact:true});
    const dialog=page.getByRole('dialog',{name:'Busca geral'});
    const input=dialog.getByRole('searchbox');
    const results=dialog.locator('#paBuscaResultados');
    await button.click();
    await expect(input).toBeFocused();
    await input.fill('atletismo educacao');
    await expect(results.getByRole('button')).toHaveCount(3);
    await dialog.getByLabel('Tipo de resultado').selectOption('questao');
    await expect(results.getByRole('button')).toHaveCount(1);
    await results.getByRole('button',{name:/Questão sobre atletismo/}).click();
    await expect(page.locator('[data-questao-id="search-question"] details')).toHaveAttribute('open','');
    await button.click();
    await dialog.getByLabel('Tipo de resultado').selectOption('plano');
    await input.fill('atletismo 2g');
    await results.getByRole('button',{name:/Plano de atletismo/}).click();
    await expect(page.locator('#painelResultado')).toBeVisible();

    const switchAccount=uid=>switchIdentity(page,uid);
    await switchAccount('qa-search-a');
    await button.click();
    await input.fill('atletismo');
    await expect(results.getByRole('button',{name:/Atletismo da conta de teste/})).toBeVisible();
    await switchAccount(null);
    await expect(dialog).toBeHidden();
    await button.click();
    await input.fill('Atletismo da conta de teste');
    await expect(results.getByRole('button')).toHaveCount(0);
    await switchAccount('qa-search-a');
    await button.click();
    await input.fill('Atletismo da conta de teste');
    await results.getByRole('button',{name:/Atletismo da conta de teste/}).click();
    await expect(page.locator('#resultado')).toContainText('Texto privado fictício');
  }finally{
    await context.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('Backup restores all three drafts, materials, questions and saved exams without overwriting', async ({ browser }) => {
  const {server,base}=await serveBeta();
  const source=await browser.newContext({serviceWorkers:'block',acceptDownloads:true});
  const target=await browser.newContext({serviceWorkers:'block'});
  const date='2026-12-10T00:00:00Z',draftKey='planejaaula-rascunho-v1:visitante';
  const examKey='planejaaula-provas-montadas-v1:visitante:backup-prova';
  const openBackup=async page=>{
    await page.locator('#paBackupAbrir').click();
    return page.getByRole('dialog',{name:'Backup e restauração'});
  };
  try{
    const page=await source.newPage();
    await page.goto(base);
    await page.evaluate(async({date,draftKey,examKey})=>{
      const dados={modo:'plano',conteudo:'Material para o backup'};
      persistirBiblioteca([{id:'backup-plano',dados,html:'<p>Plano fictício</p>',atualizado:date}]);
      const {abrirBanco,salvar}=await import('./modules/questoes-db.js');
      const db=await abrirBanco(document.documentElement.dataset.bqDb||undefined);
      try{await salvar(db,{id:'backup-questao',enunciado:'Questão fictícia',tipo:'discursiva',
       respostaEsperada:'Resposta fictícia',atualizado:date});}finally{db.close();}
      localStorage.setItem(examKey,JSON.stringify({titulo:'Prova fictícia',salvaEm:date,
       cadernos:[[{enunciado:'Questão arquivada',tipo:'discursiva',alternativas:[],respostaEsperada:'Gabarito da prova'}]]}));
      localStorage.setItem(draftKey,JSON.stringify({dados:{...dados,tokenIA:'segredo de teste'},passo:1,atualizado:date}));
      localStorage.setItem(draftKey+':2',JSON.stringify({dados:{...dados,conteudo:'Segundo rascunho'},passo:0,atualizado:date}));
      localStorage.setItem(draftKey+':3',JSON.stringify({dados:{...dados,conteudo:'Terceiro rascunho'},passo:2,atualizado:date}));
    },{date,draftKey,examKey});
    const dialog=await openBackup(page);
    await dialog.getByRole('button',{name:/Criar backup/}).click();
    await page.locator('#rpPass').fill('teste-local-12345');await page.locator('#rpRepeat').fill('teste-local-12345');
    const downloading=page.waitForEvent('download');
    await dialog.getByRole('button',{name:'Baixar backup'}).click();
    const payload=fs.readFileSync(await (await downloading).path());
    expect(payload.toString()).not.toContain('segredo de teste');
    expect(payload.toString()).not.toContain('Material para o backup');
    const crypto=require('node:crypto'),header=payload.subarray(0,32);
    const decipher=crypto.createDecipheriv('aes-256-gcm',crypto.pbkdf2Sync('teste-local-12345',header.subarray(4,20),600000,32,'sha256'),header.subarray(20));
    decipher.setAAD(header);decipher.setAuthTag(payload.subarray(-16));
    const imported=JSON.parse(Buffer.concat([decipher.update(payload.subarray(32,-16)),decipher.final()]));
    assert.equal(imported.formato,'planejaaula-backup-v3');
    assert.deepEqual(imported.dados.turmas,[]);
    assert.deepEqual(imported.dados.agenda,[]);
    // Exercise compatibility and the older conflict-copy policy with a V2 fixture.
    imported.formato='planejaaula-backup-v2';delete imported.dados.turmas;delete imported.dados.agenda;
    assert.equal(imported.dados.rascunhos.length,3);
    imported.dados.materials[0].html+='<script>alert(1)</script>';

    const restored=await target.newPage();
    await restored.goto(base);
    await restored.evaluate(date=>persistirBiblioteca([{id:'backup-plano',dados:{modo:'plano',conteudo:'Original do destino'},
      html:'<p>Conteúdo preservado</p>',atualizado:date}]),date);
    restored.on('dialog',d=>d.accept());const restoreDialog=await openBackup(restored);
    await restoreDialog.locator('#paBackupImportar').click();
    const upload=()=>restoreDialog.locator('input[type=file]').setInputFiles({
      name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(imported))});
    await upload();
    await expect(restoreDialog.locator('#paBackupContagem')).toContainText('1 com conteúdo diferente');
    await expect(restoreDialog.locator('#paBackupContagem')).toContainText('3 para recuperar');
    await restoreDialog.getByLabel(/conteúdo diferente/).selectOption('copiar');
    await restoreDialog.getByRole('button',{name:'Restaurar backup',exact:true}).click();
    await expect(restoreDialog.locator('#paBackupStatus')).toContainText('1 material(is), 1 questão(ões), 1 prova(s) e 3 rascunho(s)');
    await upload();
    await restoreDialog.getByRole('button',{name:'Restaurar backup',exact:true}).click();
    await expect(restoreDialog.locator('#paBackupStatus')).toContainText('Nenhum registro novo foi recuperado');
    const existing=await restored.evaluate(({draftKey,examKey})=>({
      library:biblioteca, draft:JSON.parse(localStorage.getItem(draftKey)),
      draft2:JSON.parse(localStorage.getItem(draftKey+':2')),draft3:JSON.parse(localStorage.getItem(draftKey+':3')),
      exam:JSON.parse(localStorage.getItem(examKey))}),{draftKey,examKey});
    assert.equal(existing.library.length,2);
    assert.equal(existing.library.find(item=>item.id==='backup-plano').dados.conteudo,'Original do destino');
    assert.equal(existing.library.find(item=>item.id!=='backup-plano').html,'<p>Plano fictício</p>');
    assert.equal(existing.draft.passo,1);
    assert.equal(existing.draft2.dados.conteudo,'Segundo rascunho');
    assert.equal(existing.draft3.dados.conteudo,'Terceiro rascunho');
    // A v1 backup remains importable; full slots are never replaced.
    const legacy={...imported,formato:'planejaaula-backup-v1',dados:{...imported.dados,rascunho:{...imported.dados.rascunhos[0],dados:{modo:'plano',conteudo:'Rascunho antigo'}}}};
    delete legacy.dados.rascunhos;
    await restoreDialog.locator('input[type=file]').setInputFiles({name:'v1.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
    await expect(restoreDialog.locator('#paBackupContagem')).toContainText('1 sem espaço livre');
    await restoreDialog.getByRole('button',{name:'Restaurar backup',exact:true}).click();
    await expect(restoreDialog.locator('#paBackupStatus')).toContainText('1 rascunho(s) sem espaço livre');
    assert.equal(await restored.evaluate(k=>JSON.parse(localStorage.getItem(k)).dados.conteudo,draftKey),'Material para o backup');
    assert.equal(existing.exam.cadernos[0][0].respostaEsperada,'Gabarito da prova');
  }finally{
    await source.close();await target.close();
    await new Promise(resolve=>server.close(resolve));
  }
});


test('Encrypted Backup V3 preserves class and lesson links, rejects other accounts and resumes partial restore',async({browser})=>{
 const auth=`export async function prepareAuth(){return {
 subscribe(listener){listener(JSON.parse(sessionStorage.getItem('qa-auth-state')||'null'));window.addEventListener('qa-auth',e=>{sessionStorage.setItem('qa-auth-state',JSON.stringify(e.detail));listener(e.detail);});},
 synchronizationEnabled(){return false}}}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const source=await browser.newContext({serviceWorkers:'block',acceptDownloads:true}),target=await browser.newContext({serviceWorkers:'block'});
 const pwd='teste-v3-local-2026';
 const open=async page=>{
  await page.locator('#paBackupAbrir').click();
  return page.getByRole('dialog',{name:'Backup e restauração'});
 };
 const data='2026-12-21';
 try{
  const p=await source.newPage();await p.goto(base);await switchIdentity(p,'qa-v3-a');
  await p.evaluate(data=>{
   const classes=['t1','t2','t3'].map((id,i)=>({id,serie:'2º ano',letra:['A','B','C'][i],disciplina:'Educação Física',turno:'Manhã',qtd:'30',escola:'Fictícia'}));
   persistirTurmas(classes);
   persistirBiblioteca(classes.map((t,i)=>({id:'m'+(i+1),dados:{modo:'plano',conteudo:'Tema fictício '+t.id,turmaVinculo:t.id},html:'<p>Plano fictício '+t.id+'</p>'})));
   calPersistir(classes.map((t,i)=>({id:'a'+(i+1),data,hora:'08:00',assunto:'Aula '+t.id,turma:t.id,turmaNome:t.letra,material:'m'+(i+1),estado:'Planejada',notas:''})).concat([{id:'a4',data,assunto:'Aula independente',turma:'t3',material:'',estado:'Planejada'}]));
   const store=RedeProfLetivo.open(localStorage,RedeProfDados.current().scope);
   for(const [year,tid,label,content] of [[2027,'t1','2º A','Jogos cooperativos'],[2027,'t2','2º B','Dança'],[2027,'t3','2º C','Atletismo'],[2028,'t1','2º A','Futsal']]){
    const row=RedeProfLetivo.blank(year,tid,label);row.bimestres['1'].conteudos=content;store.save(store.read(),row);
   }
   const prefix='planejaaula-rascunho-v1:conta:qa-v3-a';
   localStorage.setItem(prefix,JSON.stringify({dados:{modo:'plano',turmaVinculo:'t1',conteudo:'Rascunho válido'},passo:1,atualizado:data}));
   localStorage.setItem(prefix+':2',JSON.stringify({dados:{modo:'plano',turmaVinculo:'t2',conteudo:'Rascunho bloqueado'},passo:1,atualizado:data}));
  },data);
  const d=await open(p);await d.locator('#paBackupCriar').click();await d.locator('#rpPass').fill(pwd);await d.locator('#rpRepeat').fill(pwd);
  const downloaded=p.waitForEvent('download');await d.getByRole('button',{name:'Baixar backup'}).click();
  const payload=fs.readFileSync(await(await downloaded).path());assert.equal(payload.subarray(0,4).toString(),'RPB1');
  assert(!payload.includes(Buffer.from('Tema fictício')));assert(!payload.includes(Buffer.from('Jogos cooperativos')));
  const r=await target.newPage();await r.goto(base);await switchIdentity(r,'qa-v3-b');
  let dialog=await open(r);
  const upload=async(password=pwd,buffer=payload)=>{
   if(await dialog.locator('#paBackupImportar').isVisible())await dialog.locator('#paBackupImportar').click();
   await dialog.locator('#paBackupArquivo').setInputFiles({name:'v3.rpb',mimeType:'application/octet-stream',buffer});
   await expect(dialog.locator('#paBackupNome')).toContainText('v3.rpb');
   await dialog.locator('#rpRestorePass').fill(password);await dialog.locator('#paBackupConferir').click();
   await expect(dialog.locator('#paBackupArquivo')).toBeEnabled();
  };
  await upload();await expect(dialog.locator('#paBackupStatus')).toContainText('conta que criou o backup');
  await expect(dialog.getByRole('button',{name:'Restaurar backup'})).toBeHidden();
  await switchIdentity(r,'qa-v3-a');
  await r.evaluate(()=>{
   persistirTurmas([{id:'t2',serie:'3º ano',letra:'X',disciplina:'Matemática',turno:'Tarde',qtd:'15',escola:'Original'}]);
   persistirBiblioteca([{id:'m3',dados:{modo:'plano',conteudo:'Material original'},html:'<p>Original</p>'}]);
   const store=RedeProfLetivo.open(localStorage,RedeProfDados.current().scope),row=RedeProfLetivo.blank(2028,'t1','2º A');row.bimestres['1'].conteudos='Conteúdo preservado';store.save(store.read(),row);
  });
  dialog=await open(r);
  await upload('senha-incorreta');await expect(dialog.locator('#paBackupStatus')).toContainText('Senha incorreta');
  await upload();await expect(dialog.locator('#paBackupContagem')).toContainText('2 para recuperar · 1 com conteúdo diferente');
  await expect(dialog.locator('#paBackupContagem')).toContainText('2 para recuperar');
  await expect(dialog.locator('#paBackupContagem li').filter({hasText:'Planejamentos letivos'})).toContainText('2 para recuperar');
  await expect(dialog.locator('#paBackupConflitos')).toBeDisabled();
  await expect(dialog.locator('#paBackupOpcoesConflitos')).toBeHidden();
  await r.evaluate(()=>{
   const original=Storage.prototype.setItem;
   Storage.prototype.setItem=function(key,value){
    if(key.endsWith(':agenda')){Storage.prototype.setItem=original;throw new DOMException('Falha de espaço simulada','QuotaExceededError');}
    return original.call(this,key,value);
   };
  });
  await dialog.getByRole('button',{name:'Restaurar backup'}).click();
  await expect(dialog.locator('#paBackupStatus')).toContainText('Restauração interrompida');
  await expect(dialog.locator('#paBackupStatus')).toContainText('2 turma(s) e 0 aula(s)');
  await upload();await expect(dialog.locator('#paBackupContagem')).toContainText('2 já existente(s)');
  await dialog.getByRole('button',{name:'Restaurar backup'}).click();
  await expect(dialog.locator('#paBackupStatus')).toContainText('0 turma(s) e 2 aula(s)');
  await expect(dialog.locator('#paBackupStatus')).toContainText('2 planejamento(s) letivo(s)');
  await expect(dialog.locator('#paBackupStatus')).toContainText('vínculo indisponível');
  await upload();await expect(dialog.locator('#paBackupStatus')).toContainText('Nenhum registro novo disponível');
  await dialog.getByRole('button',{name:'Restaurar backup'}).click();
  await expect(dialog.locator('#paBackupStatus')).toContainText('Nenhum registro novo foi recuperado');
  const result=await r.evaluate(()=>{
   const w=RedeProfDados.current(),draft='planejaaula-rascunho-v1:conta:qa-v3-a';
   return {turmas:w.list('planejaaula-teste212-turmas-v1'),materials:w.list('planejaaula-teste212-biblioteca-v1'),agenda:w.list('planejaaula-teste212-agenda-v1'),drafts:[draft,draft+':2',draft+':3'].map(k=>JSON.parse(localStorage.getItem(k)))};
  });
  assert.equal(result.turmas.length,3);assert.equal(result.turmas.find(t=>t.id==='t2').letra,'X');
  assert.deepEqual(result.materials.map(m=>m.id).sort(),['m1','m3']);assert.equal(result.materials.find(m=>m.id==='m3').dados.conteudo,'Material original');
  assert.equal(result.materials.find(m=>m.id==='m1').dados.turmaVinculo,'t1');
  assert.deepEqual(result.agenda.map(a=>a.id).sort(),['a1','a4']);assert.equal(result.agenda.find(a=>a.id==='a1').material,'m1');
  assert.deepEqual(result.drafts.filter(Boolean).map(d=>d.dados.conteudo),['Rascunho válido']);
  const plans=await r.evaluate(()=>RedeProfLetivo.open(localStorage,RedeProfDados.current().scope).read().rows.map(p=>[p.year,p.turma,p.bimestres['1'].conteudos]));
  assert.deepEqual(plans.sort(),[[2027,'t1','Jogos cooperativos'],[2027,'t3','Atletismo'],[2028,'t1','Conteúdo preservado']].sort());
  await switchIdentity(r,'qa-v3-b');
  assert.deepEqual(await r.evaluate(()=>RedeProfDados.current().list('planejaaula-teste212-agenda-v1')),[]);
  assert.deepEqual(await r.evaluate(()=>RedeProfLetivo.open(localStorage,RedeProfDados.current().scope).read().rows),[]);
 }finally{await source.close();await target.close();await new Promise(resolve=>server.close(resolve));}
});

test('An account backup restores only into the matching local account', async ({ browser }) => {
  const auth=`export async function prepareAuth(){
    return {subscribe(listener){listener(JSON.parse(sessionStorage.getItem('qa-auth-state')||'null'));window.addEventListener('qa-auth',e=>{sessionStorage.setItem('qa-auth-state',JSON.stringify(e.detail));listener(e.detail);});},
    synchronizationEnabled(){return false}};
  }`;
  const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
  const source=await browser.newContext({serviceWorkers:'block',acceptDownloads:true});
  const target=await browser.newContext({serviceWorkers:'block'});
  const login=(page,uid)=>switchIdentity(page,uid);
  const open=async page=>{
    await page.locator('#paBackupAbrir').click();
    const dialog=page.getByRole('dialog',{name:'Backup e restauração'});
    return dialog;
  };
  try{
    const page=await source.newPage();
    await page.goto(base);
    await login(page,'qa-backup-a');
    await page.evaluate(async()=>{
      const {createAccountStorage}=await import('./firebase/account-storage.js');
      const account=createAccountStorage({uid:'qa-backup-a'});
      account.put('materials',{id:'privado',dados:{modo:'plano',conteudo:'Plano individual'},html:'<p>Plano fictício</p>'});
      account.put('questions',{id:'questao',tipo:'discursiva',enunciado:'Questão individual'});
    });
    const origin=await open(page);
    await origin.locator('#paBackupCriar').click();await origin.getByLabel('Acervo',{exact:true}).selectOption('conta');
    await page.locator('#rpPass').fill('teste-local-12345');await page.locator('#rpRepeat').fill('teste-local-12345');
    const downloading=page.waitForEvent('download');
    await origin.getByRole('button',{name:'Baixar backup'}).click();
    const payload=fs.readFileSync(await (await downloading).path());
    const restorePage=await target.newPage();
    await restorePage.goto(base);
    await login(restorePage,'qa-backup-b');
    let dialog=await open(restorePage);
    const upload=async(password='teste-local-12345',buffer=payload)=>{
      if(await dialog.locator('#paBackupImportar').isVisible()){await dialog.locator('#paBackupImportar').click();await dialog.getByLabel('Acervo',{exact:true}).selectOption('conta');}
      await dialog.locator('input[type=file]').setInputFiles({name:'conta.rpb',mimeType:'application/octet-stream',buffer});
      await expect(dialog.locator('#paBackupNome')).toContainText('conta.rpb');
      await dialog.locator('#rpRestorePass').fill(password);await dialog.locator('#paBackupConferir').click();
    };
    await upload('senha-errada');
    await expect(dialog.locator('#paBackupStatus')).toContainText('Senha incorreta');
    const broken=Buffer.from(payload);broken[40]^=1;
    await upload(undefined,broken);
    await expect(dialog.locator('#paBackupArquivo')).toBeEnabled();
    await expect(dialog.locator('#paBackupStatus')).toContainText('arquivo danificado');
    await upload();
    await expect(dialog.locator('#paBackupStatus')).toContainText('conta que criou o backup');
    await expect(dialog.getByRole('button',{name:'Restaurar backup'})).toBeHidden();
    await login(restorePage,'qa-backup-a');dialog=await open(restorePage);
    await upload();
    await expect(dialog.locator('#paBackupContagem')).toContainText('1 para recuperar');
    await dialog.getByRole('button',{name:'Restaurar backup'}).click();
    await expect(dialog.locator('#paBackupStatus')).toContainText('1 material(is), 1 questão(ões)');
    assert.deepEqual(await restorePage.evaluate(async()=>{
      const {createAccountStorage}=await import('./firebase/account-storage.js');
      const a=createAccountStorage({uid:'qa-backup-a'}),b=createAccountStorage({uid:'qa-backup-b'});
      return [a.list('materials')[0].id,a.list('questions')[0].id,b.list('materials').length,biblioteca.length];
    }),['privado','questao',0,1]);
  }finally{
    await source.close();await target.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('The redesigned dashboard keeps its actions usable on desktop and narrow mobile', async ({ browser }) => {
  const {server,base}=await serveBeta();
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
  try{
    const page=await context.newPage();
    const startupErrors=[];page.on('pageerror',err=>startupErrors.push(err.message));
    await page.goto(base);
    const dashboard=page.locator('#dashboard');
    const hero=dashboard.locator('.premium-welcome');
    await expect(hero.locator('h2')).toHaveText('Minha rotina');
    const progress=dashboard.getByRole('region',{name:'Aulas neste mês'});
    await expect(hero.getByRole('button',{name:'Gerenciar turmas',exact:true})).toBeVisible();
    expect(startupErrors).not.toContain('renderPainelInteligenteRP is not defined');
    const left=await hero.boundingBox(),right=await progress.boundingBox();
    expect(right.y).toBeGreaterThanOrEqual(left.y+left.height);
    const label=page.locator('.version');
    await expect(label).toBeVisible();
    for(const width of [1024,800,390,360,320]){
      await page.setViewportSize({width,height:780});
      await expect(label).toBeInViewport();
      const b=await label.boundingBox();expect(b.x+b.width).toBeLessThanOrEqual(width);
    }
    await page.setViewportSize({width:360,height:780});
    const account = page.locator('header #paHomeAccount');
    const assistant = dashboard.getByRole('button', { name: 'Converse com a Pipa', exact: true });
    await expect(assistant).toBeInViewport();
    const owl = assistant.locator('img');
    await expect.poll(()=>owl.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
    expect((await hero.boundingBox()).y).toBeLessThan((await assistant.boundingBox()).y);
    await page.locator('#rpUserToggle').click();
    await expect(account).toBeInViewport();
    expect((await account.boundingBox()).y).toBeLessThan((await hero.boundingBox()).y);
    await page.locator('#rpUserToggle').click();
    const quick=dashboard.getByRole('region',{name:'Acesso rápido'});
    expect((await quick.boundingBox()).y).toBeLessThan((await progress.boundingBox()).y);
    const tiles=quick.locator('button.pa-quick-item:not([hidden])');
    await expect(tiles).toHaveCount(4);
    const [firstTile,secondTile]=await Promise.all([tiles.nth(0).boundingBox(),tiles.nth(1).boundingBox()]);
    expect(Math.abs(firstTile.y-secondTile.y)).toBeLessThan(5);
    expect(firstTile.height).toBeLessThan(120);
    expect((await hero.boundingBox()).height).toBeLessThan(240);
    await expect(quick.locator('small').first()).toBeHidden();
    await expect(tiles.nth(0).locator('.pa-quick-num')).toBeVisible();
    await expect(tiles.nth(1).locator('.pa-quick-num')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const theme=page.locator('#temaUX');
    await theme.click();
    await expect(page.locator('html')).toHaveAttribute('data-tema','escuro');
    await dashboard.locator('#redeprofAmbientes').getByRole('button',{name:'IA e criação',exact:true}).click();
    await expect(hero).toBeHidden();
    await expect(assistant).toBeHidden();
    await expect(quick).toBeHidden();
    const hub=dashboard.locator('#rpPipaInicio');
    await expect(hub).toBeVisible();
    await expect(hub.locator('#rpPipaInicioMensagem')).toBeVisible();
    await hub.getByRole('button',{name:'Criar manualmente',exact:true}).click();
    await expect(page.getByRole('dialog',{name:'Criar material'})).toBeVisible();
  }finally{
    await context.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('A saved plan and its derived activity can each seed a new material', async ({ browser }) => {
  const auth=`export async function prepareAuth(){return {
    async generationToken(){return 'ficticio-local'},subscribe(listener){listener(null);},synchronizationEnabled(){return false}
  }}`;
  const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
  const context=await browser.newContext({viewport:{width:390,height:760},serviceWorkers:'block'});
  try{
    const page=await context.newPage();
    const prompts=[];
    const textoAtividade=[
      '### Questões','1. Explique como organizar um circuito de corridas.',
      '### Gabarito e critérios','1. Descreve o percurso e as medidas de segurança.',
      '### Alinhamento curricular','Confira o alinhamento.',
      '### Orientações ao professor','Revise antes de aplicar.'
    ].join('\n');
    await page.route('https://planejaaula-api.helisondesouza13.workers.dev/generate',async route=>{
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,authorization'};
      if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
      prompts.push(route.request().postDataJSON().prompt);
      await route.fulfill({json:{text:prompts.length===1?textoAtividade:'### Objetivos\nOrganizar a prática a partir da atividade.\n### Metodologia\nCircuito de corridas.'},headers});
    });
    await page.goto(base);
    await page.evaluate(()=>{
     persistirBiblioteca([{id:'material-base',dados:{modo:'plano',conteudo:'Corridas no atletismo',
       disciplina:'Educação Física',serie:'2º ano - Ensino Médio',duracao:'50',bncc:'EM13LGG501',professor:'Docente Fictício',escola:'Instituição Fictícia'},
       html:'<h3>Objetivos</h3><p>Organizar um circuito de corridas de revezamento.</p>',
       criado:'2026-12-10T00:00:00Z',atualizado:'2026-12-10T00:00:00Z'}]);
     abrirMaterial('material-base');
    });
    await page.evaluate(()=>{const open=window.open;window.open=(...args)=>{const popup=open(...args);if(popup)popup.print=()=>{};return popup;};});
    const planPopup=page.waitForEvent('popup');
    await page.evaluate(()=>imprimirDocumento());
    const planDocument=await planPopup;
    await expect(planDocument.locator('header h1')).toHaveText('Corridas no atletismo');
    await expect(planDocument.locator('header')).toContainText('Docente Fictício');
    await expect(planDocument.locator('header')).toContainText('Instituição Fictícia');
    await expect(planDocument.locator('meta[name=viewport]')).toHaveAttribute('content','width=device-width, initial-scale=1');
    await planDocument.close();
    await page.getByRole('button',{name:'Criar atividade a partir do plano',exact:true}).click();
    await expect(page.locator('#planejamento')).toBeVisible();
    await expect(page.locator('#modo')).toHaveValue('avaliacao');
    await expect(page.locator('#formato')).toHaveValue('Atividade de revisão');
    await expect(page.locator('#disciplina')).toHaveValue('Educação Física');
    await expect(page.locator('#origemPedagogica')).toHaveValue(/revezamento/);
    await page.reload();
    await page.locator('#rascunhoResumo').getByRole('button',{name:'Retomar',exact:true}).click();
    await expect(page.locator('#origemPedagogica')).toHaveValue(/revezamento/);
    await page.locator('#objetivas').fill('0');
    await page.locator('#discursivas').fill('1');
    await page.locator('#passosUX').getByRole('button',{name:/Revisar/}).click();
    await expect(page.locator('#tokenIA,#bqIAToken')).toHaveCount(0);
    const temaOriginal=await page.locator('#conteudo').inputValue();
    await page.evaluate(()=>{document.getElementById('conteudo').value='Jogos cooperativos. Aluno: Nome Fictício. teste@example.invalid';});
    await page.locator('#gerarIA').click();
    const review=page.locator('#rpIAReview');
    await expect(review).toBeVisible();
    await expect(page.locator('#rpReviewTitle')).toBeFocused();
    await expect(page.locator('#rpReviewSummary')).toContainText('Avaliação');
    await expect(review.locator('textarea,input')).toHaveCount(0);
    await expect(review).not.toContainText('Você é um assistente pedagógico brasileiro');
    await expect(review.locator('[role=alert]')).toContainText('dados pessoais');
    await expect(page.locator('#rpReviewSend')).toBeDisabled();
    assert.equal(prompts.length,0);
    await page.locator('#rpReviewCancel').click();
    await expect(page.locator('#gerarIA')).toBeEnabled();
    await page.evaluate(v=>{document.getElementById('conteudo').value=v},temaOriginal);
    await page.locator('#gerarIA').click();
    await expect(review).toBeVisible();
    await expect(page.locator('#rpReviewTitle')).toBeFocused();
    await expect(review.locator('textarea,input')).toHaveCount(0);
    await expect(review).not.toContainText('Tarefa EXCLUSIVA');
    await expect(page.locator('#rpReviewSend')).toBeEnabled();
    assert.equal(prompts.length,0);
    await page.locator('#rpReviewSend').click();
    await expect(page.getByRole('button',{name:'Criar plano a partir da atividade',exact:true})).toBeVisible();
    const resultado=page.locator('#painelResultado');
    await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
    const [cabecalho,exportar]=await Promise.all([page.locator('body > header').boundingBox(),resultado.locator('#paExportarPrincipal').boundingBox()]);
    expect(exportar.y).toBeGreaterThanOrEqual(cabecalho.y+cabecalho.height);
    expect(prompts[0]).toContain('revezamento');
    expect(prompts[0]).not.toContain('Docente Fictício');
    expect(prompts[0]).not.toContain('Instituição Fictícia');
    expect(prompts[0]).toContain('Atividade de revisão');
    expect(prompts[0].length).toBeLessThanOrEqual(5000);

    await page.getByRole('button',{name:'Criar plano a partir da atividade',exact:true}).click();
    await expect(page.locator('#modo')).toHaveValue('plano');
    await expect(page.locator('#origemPedagogica')).toHaveValue(/Explique como organizar um circuito/);
    await page.locator('#passosUX').getByRole('button',{name:/Revisar/}).click();
    await expect(page.locator('#tokenIA,#bqIAToken')).toHaveCount(0);
    await page.locator('#gerarIA').click();await page.getByText('Revisei, gerar com a Pipa').click();
    await expect(page.getByRole('button',{name:'Criar atividade a partir do plano',exact:true})).toBeVisible();
    expect(prompts[1]).toContain('Explique como organizar um circuito');
    assert.deepEqual(await page.evaluate(()=>biblioteca.map(item=>item.dados.modo)),['plano','avaliacao','plano']);
    assert.equal(await page.evaluate(()=>biblioteca.find(item=>item.id==='material-base').html),
      '<h3>Objetivos</h3><p>Organizar um circuito de corridas de revezamento.</p>');
  }finally{
    await context.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('Studio shows clear library, editor and document controls on a narrow screen', async ({ browser }) => {
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();
  await page.goto(base);
  await page.evaluate(()=>{
   const data={disciplina:'Educação Física',serie:'2º ano',conteudo:'Atletismo'};
   const atualizado='2026-12-10T00:00:00Z';
   persistirBiblioteca([{id:'qa-studio',dados:{...data,modo:'plano'},html:'<h3>Objetivos</h3><p>Plano fictício</p>',atualizado},
     {id:'qa-studio-2',dados:{...data,modo:'avaliacao'},html:'<p>Avaliação fictícia</p>',atualizado}]);
   abrirBibliotecaTipo('');
  });
  const library=page.locator('#biblioteca');
  await expect(library.getByText('Plano de aula',{exact:true})).toBeVisible();
  await expect(library.getByText('Prova / atividade',{exact:true})).toBeVisible();
  const view = library.getByRole('group', { name: 'Modo de visualização' });
  const cards = library.locator('[data-material-biblioteca]');
  await view.getByRole('button', { name: 'Lista', exact: true }).click();
  expect((await cards.nth(0).boundingBox()).x).toBe((await cards.nth(1).boundingBox()).x);
  await view.getByRole('button', { name: 'Cartões', exact: true }).click();
  expect((await cards.nth(1).boundingBox()).x).toBeGreaterThan((await cards.nth(0).boundingBox()).x);
  expect((await cards.nth(1).boundingBox()).y).toBe((await cards.nth(0).boundingBox()).y);
  await expect(library.getByRole('button',{name:'Cartões',exact:true})).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await library.locator('[data-material-biblioteca="qa-studio"]').getByRole('button',{name:'Abrir',exact:true}).click();
  const result=page.locator('#painelResultado');
  await expect(result.getByRole('heading',{name:'Atletismo',exact:true})).toBeVisible();
  const [header,exportar]=await Promise.all([page.locator('body > header').boundingBox(),result.locator('#paExportarPrincipal').boundingBox()]);
  expect(exportar.y).toBeGreaterThanOrEqual(header.y+header.height);
  expect(exportar.y+exportar.height).toBeLessThan(780);
  await expect(page.locator('#menuUX')).toBeHidden();
  await expect(page.locator('#paMobileNav [data-mobile-menu]')).toBeVisible();
  await result.locator('#paExportarPrincipal').click();
  await expect(page.locator('#exportUX')).toBeVisible();
  await page.keyboard.press('Escape');
  await result.getByRole('button',{name:'Editar texto',exact:true}).click();
  await expect(result.locator('#resultado')).toHaveAttribute('contenteditable','true');
  await page.emulateMedia({media:'print'});
  await expect(result.locator('#paExportarPrincipal')).toBeHidden();
  await expect(result.locator('#resultado')).toBeVisible();
  await page.emulateMedia({media:'screen'});
  await page.evaluate(()=>novoPlano());
  const steps=page.locator('#passosUX');
  await expect(steps.getByRole('button',{name:'Dados',exact:true})).toHaveAttribute('aria-current','step');
  await expect(steps.locator('.pa-step-numero')).toHaveCount(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 }finally{
  await context.close();
  await new Promise(resolve=>server.close(resolve));
 }
});

test('Library selections open branded panels and keep the active filter visible', async ({ browser }) => {
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:390,height:760},serviceWorkers:'block'});
 try{
  const page=await context.newPage();
  await page.goto(base);
  await page.evaluate(()=>{
   const disciplinas=['Educação Física','Matemática','História','Arte','Física','Biologia','Geografia','Química'];
   persistirBiblioteca(disciplinas.map((disciplina,i)=>({
    id:'qa-picker-'+i,dados:{modo:'plano',conteudo:'Material '+disciplina,disciplina},
    html:'<p>Teste</p>',atualizado:'2026-12-10T00:00:00Z'
   })));
   abrirBibliotecaTipo('');
  });
  await expect(page.locator('#rpBibliotecaFiltros')).not.toHaveAttribute('open','');
  await page.locator('#rpBibliotecaFiltros summary').click();
  const trigger=page.locator('#filtroDisciplinaGatilho');
  const dialog=page.getByRole('dialog',{name:'Disciplina',exact:true});
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded','true');
  await expect(dialog.getByRole('button',{name:'Todas',exact:true})).toHaveAttribute('aria-pressed','true');
  const box=await dialog.boundingBox();
  expect(box.y+box.height).toBeCloseTo(760,0);
  const search=dialog.getByRole('searchbox');
  await expect(search).toBeFocused();
  await search.fill('educacao');
  await dialog.getByRole('button',{name:'Educação Física',exact:true}).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toContainText('Educação Física');
  await expect(page.locator('#filtroDisciplina')).toHaveValue('Educação Física');
  await expect(page.locator('#listaPlanos article')).toHaveCount(1);
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded','false');
  await page.setViewportSize({width:1280,height:900});
  await page.locator('#ordemUXGatilho').click();
  const order=page.getByRole('dialog',{name:'Ordenar',exact:true});
  const centered=await order.boundingBox();
  expect(centered.x).toBeGreaterThan(250);
  expect(centered.y).toBeGreaterThan(10);
  await order.getByRole('button',{name:'Título A–Z',exact:true}).click();
  await expect(page.locator('#ordemUXGatilho')).toContainText('Título A–Z');
 }finally{
  await context.close();
  await new Promise(resolve=>server.close(resolve));
 }
});

test('Agenda keeps the calendar near the top and moves between periods', async ({browser})=>{
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:360,height:760},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base);
  await page.locator('#paMobileNav').getByRole('button',{name:'Agenda',exact:true}).click();
  const agenda=page.locator('#calendario'),grade=agenda.locator('#calGrade');
  await expect(agenda.locator('#calDia')).toBeHidden();
  await expect(agenda.locator('#calMes')).toBeVisible();
  expect((await grade.boundingBox()).y).toBeLessThan(400);
  const mes=await agenda.locator('#calMes').inputValue();
  await agenda.getByRole('button',{name:'Próximo período'}).click();
  await expect(agenda.locator('#calMes')).not.toHaveValue(mes);
  await agenda.getByRole('button',{name:'Período anterior'}).click();
  await expect(agenda.locator('#calMes')).toHaveValue(mes);
  await agenda.locator('#calVisaoGatilho').click();
  await page.getByRole('dialog',{name:'Visualização'}).getByRole('button',{name:'Semanal',exact:true}).click();
  await expect(agenda.locator('#calMes')).toBeHidden();
  await expect(agenda.locator('#calDia')).toBeVisible();
  await expect(grade.getByRole('button')).toHaveCount(7);
  const antes=await agenda.locator('#calDia').inputValue();
  await agenda.getByRole('button',{name:'Próximo período'}).click();
  await expect(agenda.locator('#calDia')).not.toHaveValue(antes);
  await agenda.getByRole('button',{name:'Hoje',exact:true}).click();
  await expect(grade.locator('[data-hoje=true]')).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('A discipline theme colors the dashboard surfaces and keeps its text clean on mobile', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    const background = () => page.locator('body').evaluate(body => getComputedStyle(body).backgroundColor);
    const standard = await background();
    await page.evaluate(() => RedeProfDados.set('planejaaula-teste212-tema-v1', 'disc-0-2'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-arte', 'disc-0-2');
    expect(await background()).not.toBe(standard);
    const hero = page.locator('#dashboard .premium-welcome');
    await expect(hero.locator('h2')).toHaveCSS('text-shadow', 'none');
    await expect.poll(()=>hero.evaluate(el=>getComputedStyle(el,'::after').backgroundImage)).not.toBe('none');
    await expect.poll(()=>hero.evaluate(el=>Number(getComputedStyle(el,'::after').opacity))).toBeGreaterThan(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.evaluate(() => RedeProfDados.set('planejaaula-teste212-temas-intensidade', 'sem'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-decor','sem');
    await expect.poll(()=>hero.evaluate(el=>Number(getComputedStyle(el,'::after').opacity))).toBe(0);
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Library shortcuts show saved materials while a Google account is connected', async ({ browser }) => {
  const auth = `export async function prepareAuth() { return {
    subscribe(listener) { listener({ uid: 'qa-library', displayName: 'Conta de teste' }); }
  }; }`;
  const { server, base } = await serveBeta(file => file === 'firebase/auth.js' ? auth : undefined);
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('planejaaula-account-v1:qa-library:materials', JSON.stringify([
      { id: 'qa-plan', dados: { modo: 'plano', conteudo: 'Plano fictício salvo' }, html: '<p>Plano fictício</p>' }
    ])));
    await page.goto(base);
    await expect(page.locator('#paHomeAccount')).toContainText('Google conectado');
    const library = page.locator('#biblioteca');
    const backup = page.getByRole('dialog', { name: 'Backup e sincronização' });
    await page.getByRole('button', { name: 'Minha biblioteca', exact: true }).click();
    await expect(library).toBeVisible();
    await expect(library).toContainText('Plano fictício salvo');
    await expect(backup).toBeHidden();
    const nav = page.locator('#paMobileNav');
    await nav.getByRole('button', { name: 'Início', exact: true }).click();
    await nav.getByRole('button', { name: 'Biblioteca', exact: true }).click();
    await expect(library).toBeVisible();
    await expect(backup).toBeHidden();
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Mobile profile opens below the header and keeps the logo and save controls reachable', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    await page.locator('#rpUserToggle').click();
    await page.locator('#rpAccountTop').getByRole('button', { name: 'Meu perfil', exact: true }).click();
    const title = page.getByRole('heading', { name: 'Meu perfil', exact: true });
    await expect(title).toBeInViewport();
    const header = await page.locator('body > header').boundingBox();
    expect((await title.boundingBox()).y).toBeGreaterThanOrEqual(header.y + header.height);
    const profile = page.locator('#formPerfil');
    await profile.getByLabel('Seu nome', { exact: true }).fill('Perfil de teste');
    await expect(page.locator('#perfilNomeResumo')).toHaveText('Perfil de teste');
    await expect(profile.locator('#perfilLogo')).toHaveAttribute('type', 'file');
    await expect(profile.locator('label[for="perfilLogo"]')).toHaveText('Escolher imagem');
    await expect(profile.locator('#rpPerfilMateriais')).not.toHaveAttribute('open','');
    await profile.locator('#rpPerfilMateriais > summary').click();
    const chooser = page.waitForEvent('filechooser');
    await profile.locator('label[for="perfilLogo"]').click();
    expect((await chooser).isMultiple()).toBe(false);
    await profile.getByRole('button', { name: 'Salvar perfil' }).click();
    await expect(page.locator('#perfilStatus')).toContainText('Perfil salvo');
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Discover opens from the mobile menu and filters approved opportunities', async ({ browser }) => {
  const fixtures = JSON.parse(fs.readFileSync(path.join(folder, 'oportunidades.json'))).slice(0, 3);
  const { server, base } = await serveBeta(file => file === 'oportunidades.json' ? JSON.stringify(fixtures) : undefined);
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.route('https://raw.githubusercontent.com/conectaesporte/planejaaula-ia/oportunidades-publicas/oportunidades-automaticas.json', route => route.fulfill({
      json: [{ id: 'qa-auto', title: 'Seleção automática de professor', category: 'vagas',
        region: 'Ceará', source: 'IFCE', url: 'https://portal.ifce.edu.br/qa', found: '2026-12-13' }],
      headers: { 'access-control-allow-origin': '*' }
    }));
    await page.goto(base);
    await page.locator('#paMobileNav').getByRole('button', { name: 'Menu' }).click();
    await page.locator('#paMobileMenu').getByRole('button', { name: 'Descobrir', exact: true }).click();
    const screen = page.locator('#descobrir');
    await expect(screen.getByRole('heading', { name: 'Descobrir oportunidades' })).toBeVisible();
    await expect(screen.getByRole('heading', { name: 'Seleção automática de professor' })).toBeVisible();
    await expect(screen.getByText(/Confira o prazo na fonte/)).toBeVisible();
    await expect(screen.getByRole('link', { name: 'Abrir fonte oficial' })).toHaveCount(4);
    await screen.getByRole('button', { name: 'Cursos e formações', exact: true }).click();
    await expect(screen.getByRole('link', { name: 'Abrir fonte oficial' })).toHaveCount(1);
    await expect(screen.getByRole('link', { name: 'Abrir fonte oficial' })).toHaveAttribute('href', 'https://avamec.mec.gov.br/');
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Teacher assistant uses saved agenda and materials to prepare a review draft', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    await page.evaluate(() => {
      agenda = [{ id: 'qa-aula', data: dataLocal(new Date()), assunto: 'Aula de futsal', estado: 'Planejada' }];
      persistirBiblioteca([{ id: 'qa-plano', dados: { modo: 'plano', conteudo: 'Futsal', disciplina: 'Educação Física' },
        html: '<p>Revisar fundamentos do futsal</p>' }]);
    });
    await page.getByRole('button', { name: 'Converse com a Pipa', exact: true }).click();
    const assistant = page.locator('#assistenteProfessor');
    await expect(assistant.getByRole('heading',{name:'Olá, professor!',exact:true})).toBeVisible();
    const message = assistant.getByRole('textbox', { name: 'Sua mensagem' });
    const send = assistant.getByRole('button', { name: 'Enviar mensagem', exact: true });
    const log=assistant.locator('#assistenteConversa');
    const last=()=>log.locator('li.pa-chat-assistant').last();
    const tarefa=assistant.locator('#assistenteTarefa');
    const abrirFerramentas=async()=>{for(const id of ['rpPipaFerramentas','rpPipaFerramentasDiretas']){const details=assistant.locator('#'+id);if(!await details.evaluate(e=>e.open))await details.locator(':scope > summary').click();}};
    await message.fill('Agenda de hoje');await send.click();
    await expect(tarefa.getByText('Aula de futsal',{exact:true})).toBeVisible();
    await message.fill('Encontrar material');
    await send.click();
    await expect(log).toContainText('Qual conteúdo');
    await message.fill('Obrigada, Pipa!');
    await send.click();
    await expect(last()).toContainText(/Por nada|De nada|Fico feliz/);
    expect(await page.evaluate(()=>assistenteContexto.aguardandoAssunto)).toBe(true);
    await message.fill('futsal');
    await send.click();
    await expect(assistant.getByRole('button', { name: 'Abrir material' })).toBeVisible();
    await message.fill('Preparar revisão');
    await send.click();
    await expect(assistant.getByRole('searchbox')).toHaveValue('futsal');
    await expect(tarefa.getByRole('button', { name: 'Preparar revisão' })).toBeVisible();
    await message.fill('O que tenho hoje?');
    await send.click();
    await expect(assistant.getByRole('heading', { name: 'Aulas de hoje' })).toBeVisible();
    await expect(assistant.getByText('Aula de futsal', { exact: true })).toBeVisible();
    await abrirFerramentas();
    await assistant.locator('[data-assistente-acao=material]').click();
    await assistant.getByRole('searchbox').fill('voleibol');
    await expect(assistant.getByText('Nenhum material encontrado.', { exact: true })).toBeVisible();
    await assistant.getByRole('searchbox').fill('futsal');
    await expect(assistant.getByRole('button', { name: 'Abrir material' })).toBeVisible();
    await message.fill('Preparar revisão de futsal em 20 minutos');
    await send.click();
    await tarefa.getByRole('button', { name: 'Preparar revisão', exact: true }).click();
    await expect(page.locator('#duracao')).toHaveValue('20');
    await expect(page.locator('#planejamento')).toBeVisible();
    await expect(page.locator('#modo')).toHaveValue('avaliacao');
    await expect(page.locator('#origemPedagogica')).toHaveValue(/Revisar fundamentos do futsal/);
    await page.evaluate(() => {
      turmas = [{ id: 'qa-turma', serie: '1º ano', letra: 'G' }];
      persistirBiblioteca([{ ...biblioteca[0], dados: { ...biblioteca[0].dados, turmaVinculo: 'qa-turma' } }]);
      irInicio();
    });
    await page.getByRole('button', { name: 'Converse com a Pipa', exact: true }).click();
    await abrirFerramentas();
    await assistant.locator('[data-assistente-acao=agendar]').click();
    await assistant.getByRole('button', { name: 'Vincular à agenda', exact: true }).click();
    await expect(page.locator('#calMaterial')).toHaveValue('qa-plano');
    await expect(page.locator('#calTurma')).toHaveValue('qa-turma');
    await expect(page.locator('#calAssunto')).toHaveValue('Futsal');
    expect(await page.evaluate(() => agenda.length)).toBe(1);
    await page.evaluate(() => irInicio());
    await page.getByRole('button', { name: 'Converse com a Pipa', exact: true }).click();
    await abrirFerramentas();
    await assistant.getByRole('button', { name: 'Ver formações', exact: true }).click();
    await expect(page.locator('#descobrir')).toBeVisible();
    await expect(page.locator('#descobrir .pa-discover-filters select').first()).toHaveValue('cursos');
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Teacher assistant creates a local lesson plan from a chat request', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('planejaaula-workspace-v1:visitante:settings', JSON.stringify([{id:'perfil',value:'Educação Física'}])));
    await page.goto(base);
    await page.getByRole('button', { name: 'Converse com a Pipa', exact: true }).click();
    const assistant = page.locator('#assistenteProfessor');
    const message = assistant.getByRole('textbox', { name: 'Sua mensagem' });
    const send = assistant.getByRole('button', { name: 'Enviar mensagem', exact: true });
    await message.fill('Crie um plano de aula');
    await send.click();
    await expect(assistant.getByRole('log')).toContainText('Qual é o conteúdo');
    await message.fill('Futsal para o 1º ano do Ensino Médio com 50 minutos');
    await send.click();
    await assistant.locator('#assistenteConversa').getByRole('button', { name: 'Abrir rascunho',exact:true }).click();
    await expect(page.locator('#conteudo')).toHaveValue('Futsal');
    await expect(page.locator('#serie')).toHaveValue('1º ano - Ensino Médio');
    await expect(page.locator('#duracao')).toHaveValue('50');
    await page.locator('#uxProximo').click();
    await page.locator('#uxProximo').click();
    await page.getByRole('button', { name: /Gerar plano demonstrativo/ }).click();
    await expect(page.locator('#resultado')).toContainText('PLANO DE AULA — MODELO DEMONSTRATIVO');
    await expect(page.locator('#resultado')).toContainText('Conteúdo: Futsal');
    await page.evaluate(() => irInicio());
    await page.getByRole('button', { name: 'Converse com a Pipa', exact: true }).click();
    await assistant.getByRole('button',{name:'Nova conversa',exact:true}).click();
    await message.fill('Crie um plano de aula');await send.click();
    await message.fill('Voleibol para o 2º ano do Ensino Médio em 40 minutos');
    await send.click();
    await assistant.getByRole('button', { name: 'Gerar modelo agora', exact: true }).last().click();
    await expect(page.locator('#resultado')).toContainText('Conteúdo: Voleibol');
    await expect(page.locator('#resultado')).toContainText('Duração: 40 minutos');
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('RedeProf keeps the current page until the user presses Update', async ({ browser }) => {
  let updated = false;
  const currentVersion=JSON.parse(fs.readFileSync(path.join(folder,'release.json'),'utf8')).version;
  const oldVersion='0.0.0'; // Synthetic fixture, independent of future release numbers.
  const oldLabel='BETA '+oldVersion;
  const currentLabel='BETA '+currentVersion;
  const { server, base } = await serveBeta(file => {
    if (updated || !['index.html', 'sw.js'].includes(file)) return undefined;
    return fs.readFileSync(path.join(folder, file), 'utf8').replace(currentLabel, oldLabel).replace('build-'+currentVersion,'build-'+oldVersion);
  });
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(base);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await expect(page.locator('.version')).toContainText(oldLabel);
    await page.getByRole('button',{name:'Converse com a Pipa',exact:true}).click();
    await page.locator('#assistenteMensagem').fill('Mensagem de teste ainda não enviada');
    updated = true;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    const update = page.getByRole('button', { name: 'Atualizar agora', exact: true });
    await expect(update).toBeVisible();
    await expect(page.locator('#assistenteProfessor')).toBeVisible();
    await expect(page.locator('#assistenteMensagem')).toHaveValue('Mensagem de teste ainda não enviada');
    const aviso=page.locator('#paUpdateNotice'),header=page.locator('#assistenteProfessor .pa-assistant-header');
    await expect(aviso).toHaveCSS('position','static');
    const a=await aviso.boundingBox(),h=await header.boundingBox();
    expect(a.y+a.height).toBeLessThanOrEqual(h.y);
    await expect(page.locator('.version')).toContainText(oldLabel);
    await aviso.getByRole('button',{name:'Mais tarde'}).click();
    await expect(aviso).toHaveCount(0);
    await page.locator('#paVersionCheck').click();
    await expect(update).toBeVisible();
    await expect(page.locator('#assistenteMensagem')).toHaveValue('Mensagem de teste ainda não enviada');
    const second=await context.newPage();await second.goto(base);
    await expect(second.locator('.version')).toContainText(oldLabel);
    await second.close();
    await update.click();
    await expect(page.locator('.version')).toContainText(currentLabel);
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Pipa answers routine and agenda directly, uses follow-ups, and does not duplicate actions', async ({ browser }) => {
  const { server, base } = await serveBeta();
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await page.goto(base);
    await page.evaluate(() => {
      const hoje=new Date(), amanha=new Date(hoje);
      amanha.setDate(amanha.getDate()+1);
      agenda=[
        {id:'qa-hoje',data:dataLocal(hoje),hora:'08:00',assunto:'Futsal de teste',turmaNome:'2º A',estado:'Planejada'},
        {id:'qa-amanha',data:dataLocal(amanha),hora:'10:00',assunto:'Vôlei de teste',turmaNome:'2º B',estado:'Planejada'},
        {id:'qa-cancelada',data:dataLocal(amanha),hora:'14:00',assunto:'Cancelada fictícia',estado:'Cancelada'}
      ];
      persistirBiblioteca([{id:'qa-material',dados:{modo:'plano',conteudo:'Futsal',disciplina:'Educação Física'},html:'<p>Plano fictício</p>'}]);
    });
    await page.getByRole('button',{name:'Converse com a Pipa'}).click();
    const pipa=page.locator('#assistenteProfessor');
    const log=pipa.locator('#assistenteConversa');
    const input=pipa.locator('#assistenteMensagem');
    const send=async(texto)=>{await input.fill(texto);await pipa.getByRole('button',{name:'Enviar mensagem',exact:true}).click();};
    await pipa.locator('#pipaSugestoes').getByRole('button',{name:'Minha rotina de hoje'}).click();
    const ultima=()=>log.locator('li.pa-chat-assistant').last();
    await expect(ultima()).toContainText('Futsal de teste');
    await expect(ultima()).not.toContainText('Confirme para continuar');
    await expect(pipa.locator('#pipaSugestoes button')).toHaveCount(0);
    await send('oq tenho hj?');
    await expect(ultima()).toContainText('08:00 · Futsal de teste');
    await send('e amanhã?');
    await expect(ultima()).toContainText('10:00 · Vôlei de teste');
    await expect(ultima()).not.toContainText('Cancelada fictícia');
    await send('Quero planejar uma aula de Futsal para o 2º ano do Ensino Médio com 50 minutos');
    await expect(pipa.locator('#assistenteTarefa')).toBeHidden();
    await send('Cancelar');
    await send('me mostre o material de futsal');
    await expect(ultima()).toContainText('Encontrei um material');
    await send('Não agende uma aula');
    await expect(ultima()).toContainText('Não vou iniciar essa ação');
    expect(await page.evaluate(()=>agenda.length)).toBe(3);
    await send('Agende uma aula de Dança amanhã às 8h');
    await expect(ultima()).toContainText(/turma/i);
    expect(await page.evaluate(()=>agenda.length)).toBe(3);
    await send('Cancelar');
    await expect(ultima()).toContainText('não salvei nenhuma aula');
    expect(await page.evaluate(()=>agenda.length)).toBe(3);
  } finally {
    await context.close();await new Promise(resolve=>server.close(resolve));
  }
});

test('Pipa personaliza sugestões e resolve turmas abreviadas sem perder os dados do pedido', async ({ browser }) => {
  const {server,base}=await serveBeta();
  const context=await browser.newContext({viewport:{width:390,height:780},serviceWorkers:'block'});
  try{
    const page=await context.newPage();
    await page.goto(base);
    await page.evaluate(()=>{
      turmas=[
        {id:'qa-medio-g',serie:'2º ano - Ensino Médio',letra:'G',disciplina:'Educação Física',turno:'Manhã',escola:'Escola fictícia'},
        {id:'qa-fund-g',serie:'2º ano - Fundamental',letra:'G',disciplina:'Matemática',turno:'Tarde',escola:'Escola fictícia'}
      ];
      agenda=[{id:'qa-aula-pipa',data:dataLocal(new Date()),hora:'08:00',assunto:'Futsal de teste',turma:'qa-medio-g',estado:'Planejada',material:''}];
    });
    await page.getByRole('button',{name:'Converse com a Pipa',exact:true}).click();
    const pipa=page.locator('#assistenteProfessor'), log=pipa.locator('#assistenteConversa');
    const ultima=()=>log.locator('li.pa-chat-assistant').last();
    const enviar=async(texto)=>{await pipa.locator('#assistenteMensagem').fill(texto);await pipa.getByRole('button',{name:'Enviar mensagem',exact:true}).click();};
    await pipa.locator('#pipaSugestoes').getByRole('button',{name:/Preparar: Futsal de teste/}).click();
    await expect(ultima()).toContainText(/Quanto tempo/);
    expect(await page.evaluate(()=>novoPlanoAssistente.turmaId)).toBe('qa-medio-g');
    await enviar('Cancelar');
    await enviar('Crie um plano de aula sobre Futsal para o 2º G com 50 minutos');
    await expect(ultima()).toContainText('mais de uma turma');
    await ultima().getByRole('button',{name:/Ensino Médio.*G.*Educação Física/}).click();
    await expect(ultima()).toContainText('Futsal');
    await expect(ultima()).toContainText('50 minutos');
    expect(await page.evaluate(()=>novoPlanoAssistente.turmaId)).toBe('qa-medio-g');
    await enviar('Cancelar');
    await enviar('Consulte minha agenda de amanhã e encontre material de vôlei');
    await expect(ultima()).toContainText('2 tarefas');
    await ultima().getByRole('button',{name:'Consultar agenda',exact:true}).click();
    await expect(ultima()).toContainText('amanhã');
    await expect(pipa.locator('#pipaSugestoes').getByRole('button',{name:'Continuar: Buscar material',exact:true})).toBeVisible();
    expect(await page.evaluate(()=>agenda.length)).toBe(1);
  }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Pipa aprende hábitos confirmados com opt-in, por turma, e permite esquecer ou pausar', async ({ browser }) => {
  const {server,base}=await serveBeta();
  const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
  try{
    const page=await context.newPage();
    page.on('dialog',d=>d.accept());
    await page.goto(base,{waitUntil:'domcontentloaded'});
    await page.evaluate(()=>{
      turmas=[
        {id:'qa-mem-g',serie:'2º ano - Ensino Médio',letra:'G',disciplina:'Educação Física',turno:'Manhã',escola:'Escola fictícia'},
        {id:'qa-mem-h',serie:'2º ano - Ensino Médio',letra:'H',disciplina:'Educação Física',turno:'Manhã',escola:'Escola fictícia'}
      ];turmasErro=false;
    });
    const pipa=page.locator('#assistenteProfessor'),log=pipa.locator('#assistenteConversa'),ultima=()=>log.locator('li.pa-chat-assistant').last();
    const abrir=()=>page.evaluate(()=>abrirAssistenteProfessor());
    const enviar=async(texto)=>{await pipa.locator('#assistenteMensagem').fill(texto);await pipa.getByRole('button',{name:'Enviar mensagem',exact:true}).click();};
    const painel=page.locator('#pipaMemoriaDialogo'),toggle=painel.locator('#pipaMemoriaAtiva');
    await abrir();
    await pipa.getByRole('button',{name:'Memória e preferências'}).click();
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await expect(painel).toContainText('Aprendizado ativado');
    await painel.getByRole('button',{name:'Fechar',exact:true}).click();
    for(const tema of ['Futsal','Vôlei']){
      await enviar('Crie um plano de aula sobre '+tema+' para o 2º G com 60 minutos');
      await expect(ultima()).toContainText('60 minutos');
      await ultima().getByRole('button',{name:'Abrir rascunho',exact:true}).click();
      await expect(page.locator('#planejamento')).toBeVisible();
      await abrir();
      await pipa.getByRole('button',{name:'Nova conversa'}).click();
    }
    expect(await page.evaluate(()=>memoriaPipa().eventos.filter(e=>e.tipo==='escolha').length)).toBe(2);
    await enviar('Crie um plano de aula sobre Dança para o 2º G');
    await expect(ultima()).toContainText('costuma usar 60 minutos');
    await expect(pipa.locator('#pipaSugestoes').getByRole('button',{name:'60 minutos',exact:true})).toBeVisible();
    await enviar('Cancelar');
    await enviar('Crie um plano de aula sobre Dança para o 2º H');
    await expect(ultima()).toContainText('Quanto tempo');
    await expect(pipa.locator('#pipaSugestoes').getByRole('button',{name:'60 minutos',exact:true})).toHaveCount(0);
    await enviar('Cancelar');
    await pipa.getByRole('button',{name:'Memória e preferências'}).click();
    await expect(painel).toContainText('G · Manhã · Plano: 60 min');
    await toggle.uncheck();await expect(painel).toContainText('Aprendizado desativado');
    await toggle.check();await painel.getByRole('button',{name:'Fechar',exact:true}).click();
    await page.reload({waitUntil:'domcontentloaded'});
    expect(await page.evaluate(()=>memoriaPipa().eventos.filter(e=>e.tipo==='escolha').length)).toBe(2);
    await abrir();await pipa.getByRole('button',{name:'Memória e preferências'}).click();
    await expect(toggle).toBeChecked();
    // A mudança de conta fecha o painel antigo e não herda os hábitos da conta anterior.
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('pa-local-account-change',{detail:{uid:'qa-mem-outro'}})));
    await expect(painel).toHaveCount(0);
    await pipa.getByRole('button',{name:'Memória e preferências'}).click();await expect(toggle).not.toBeChecked();
    await painel.getByRole('button',{name:'Fechar',exact:true}).click();
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('pa-local-account-change',{detail:{uid:null}})));
    await pipa.getByRole('button',{name:'Memória e preferências'}).click();await expect(toggle).toBeChecked();
    await painel.getByRole('button',{name:'Apagar hábitos aprendidos'}).click();
    await expect(painel).toContainText('Hábitos apagados');
    expect(await page.evaluate(()=>memoriaPipa().eventos.length)).toBe(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Preventive audit: stale tabs cannot overwrite pedagogical records',async({browser})=>{
 const {server,base}=await serveBeta();
 const context=await browser.newContext({serviceWorkers:'block'});
 try{
  const a=await context.newPage(),b=await context.newPage();
  await a.goto(base);await b.goto(base);
  const save=page=>page.evaluate(id=>{
   const t={id:'turma-'+id,serie:'2º ano - Ensino Médio',letra:id,disciplina:'Educação Física',turno:'Manhã',escola:'Escola fictícia'};
   const m={id:'plano-'+id,dados:{modo:'plano',conteudo:'Futsal',serie:t.serie,disciplina:t.disciplina,turmaVinculo:t.id},html:'<p>Material fictício</p>'};
   const x={id:'agenda-'+id,data:dataLocal(new Date()),hora:'08:00',assunto:'Aula fictícia',estado:'Planejada',turma:t.id,turmaNome:turmaNome(t),material:m.id};
   return [persistirTurmas([...turmas,t]),persistirBiblioteca([...biblioteca,m]),calPersistir([...agenda,x])];
  },page===a?'A':'B');
  expect(await save(a)).toEqual([true,true,true]);
  expect(await save(b)).toEqual([false,false,false]);
  await expect(b.locator('#paDataConflict')).toContainText('salvamento foi bloqueado');
  await b.reload();
  expect(await save(b)).toEqual([true,true,true]);
  await a.reload();
  const records=await a.evaluate(()=>({turmas:turmas.map(t=>t.id),materiais:biblioteca.map(m=>m.id),agenda:agenda.map(x=>[x.id,x.turma,x.material])}));
  expect(records).toEqual({turmas:['turma-A','turma-B'],materiais:['plano-A','plano-B'],agenda:[['agenda-A','turma-A','plano-A'],['agenda-B','turma-B','plano-B']]});
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Preventive audit: session recovery after observer error and reconnection',async({browser})=>{
 const auth=`export async function prepareAuth(){return {subscribe(onUser,onError){
  const fail=()=>{sessionStorage.setItem('qa-fail','2');onError(Error('simulated observer error'));};
  window.addEventListener('qa-auth-error',fail);
  const remaining=Number(sessionStorage.getItem('qa-fail')||0);
  if(remaining){sessionStorage.setItem('qa-fail',String(remaining-1));onError(Error('simulated error'));}
  else onUser({uid:'qa-session',displayName:'Professor fictício'});
  return ()=>window.removeEventListener('qa-auth-error',fail);
 },synchronizationEnabled(){return false;}};}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:780}});
 try{
  const page=await context.newPage();await page.goto(base);
  const account=page.locator('#paHomeAccount');
  await expect(account).toContainText('Professor fictício');await page.reload();await expect(account).toContainText('Google conectado');
  await page.evaluate(()=>window.dispatchEvent(new Event('qa-auth-error'))).catch(()=>{});
  await expect(account).toContainText('Conexão indisponível');
  expect(await page.evaluate(()=>baseRascunho)).toBe('planejaaula-rascunho-v1:visitante');
  {if(!await account.isVisible())await page.locator('#rpUserToggle').click();await account.click();}
  const dialog=page.getByRole('dialog',{name:'Conta Google'});
  await expect(dialog).toContainText('Os dados antigos não são associados automaticamente');
  await dialog.getByRole('button',{name:'Tentar novamente'}).click();
  await expect(account).toContainText('Google conectado');
  expect(await page.evaluate(()=>RedeProfDados.current().uid)).toBe('qa-session');
  await page.evaluate(()=>{sessionStorage.setItem('qa-fail','1');window.dispatchEvent(new Event('qa-auth-error'));}).catch(()=>{});
  await expect(account).toContainText('Conexão indisponível');
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  // Opening the account retries again if the first observation still failed.
  if(await account.innerText().then(t=>t.includes('Conexão indisponível'))){if(!await account.isVisible())await page.locator('#rpUserToggle').click();await account.click();}
  await expect(account).toContainText('Google conectado');
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Preventive audit: offline local planning, agenda linkage and mobile layout',async({browser})=>{
 const auth=`export async function prepareAuth(){return {subscribe(listener){listener(null);},synchronizationEnabled(){return false;}};}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const page=await context.newPage();await page.goto(base);
  await page.waitForFunction(()=>navigator.serviceWorker.controller);
  await page.evaluate(()=>{
   const t={id:'qa-offline-turma',serie:'2º ano - Ensino Médio',letra:'G',disciplina:'Educação Física',turno:'Manhã',escola:'Escola fictícia'};
   if(!persistirTurmas([t])||!persistirBiblioteca([{id:'qa-offline-plano',dados:{modo:'plano',conteudo:'Futsal offline',serie:t.serie,disciplina:t.disciplina,turmaVinculo:t.id},html:'<p>Plano fictício</p>'}]))throw Error('Fixture');
   PipaMemoria.ativar(localStorage,baseRascunho,true);
  });
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.locator('#paConnectionStatus')).toBeVisible();
  await expect(page.locator('#paConnectionStatus')).toHaveCSS('position','static');
  expect(await page.evaluate(()=>memoriaPipa().ativo)).toBe(true);
  // Link a real saved plan to its class using the existing assistant workflow.
  await page.evaluate(()=>agendarMaterialAssistente(biblioteca.find(m=>m.id==='qa-offline-plano')));
  await expect(page.locator('#calendario')).toBeVisible();
  await expect(page.locator('#calTurma')).toHaveValue('qa-offline-turma');
  await expect(page.locator('#calMaterial')).toHaveValue('qa-offline-plano');
  await expect(page.locator('#calAssunto')).toHaveValue('Futsal offline');
  await page.locator('#calForm').locator('button[type=submit]').click();
  await expect(page.locator('#calStatus')).toContainText('Aula salva');
  await page.reload({waitUntil:'domcontentloaded'});
  const linked=await page.evaluate(()=>agenda.map(a=>[a.turma,a.material,a.assunto]));
  expect(linked).toEqual([['qa-offline-turma','qa-offline-plano','Futsal offline']]);
  await page.getByRole('button',{name:'Converse com a Pipa'}).click();
  await page.locator('#assistenteMensagem').fill('Agenda de hoje');
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(page.locator('#assistenteConversa li.pa-chat-assistant').last()).toContainText('Futsal offline');
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:768,height:1024}]){
   await page.setViewportSize(viewport);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await expect(page.locator('#assistenteMensagem')).toBeVisible();
  }
  const keys=await page.evaluate(async()=>{const name=(await caches.keys()).find(k=>k.startsWith('planejaaula-beta31-offline-build-'));return (await (await caches.open(name)).keys()).map(r=>r.url);});
  expect(keys.every(url=>url.startsWith(base))).toBe(true);
  expect(keys.some(url=>url.endsWith('/modules/backup-workspace.js'))).toBe(true);
  expect(keys.some(url=>/token|firebaseio|googleapis|identitytoolkit/.test(url))).toBe(false);
  // Exercise the exact versioned modules from the installed shell after an offline reload.
  expect(keys.some(url=>url.endsWith('/modules/questoes-ui.js?v='+JSON.parse(fs.readFileSync(path.join(folder,'release.json'),'utf8')).version))).toBe(true);
  expect(keys.some(url=>url.endsWith('/modules/backup.js?v='+JSON.parse(fs.readFileSync(path.join(folder,'release.json'),'utf8')).version))).toBe(true);
  await page.setViewportSize({width:390,height:844});
  const menu=()=>page.locator('#paMobileNav').getByRole('button',{name:'Menu',exact:true}).click();
  await menu();await page.locator('#paMobileMenu').getByRole('button',{name:'Banco de questões',exact:true}).click();
  await expect(page.locator('#bqStatus')).toContainText('Banco local pronto.');
  await expect(page.locator('#bqNova')).toBeEnabled();
  await page.locator('#bqNova').click();
  await expect(page.locator('#bq-enunciado')).toBeVisible();
  await page.locator('#bqCancelar').click();
  await menu();await page.locator('#paMobileMenu').getByRole('button',{name:'Backup e segurança'}).click();
  const backup=page.locator('#paBackup'),senha='qa-offline-backup-ficticio-123';
  await expect(backup).toBeVisible();
  await backup.locator('#paBackupCriar').click();
  await backup.locator('#rpPass').fill(senha);await backup.locator('#rpRepeat').fill(senha);
  const downloaded=page.waitForEvent('download');
  await backup.locator('#paBackupBaixar').click();
  const file=await downloaded,bytes=fs.readFileSync(await file.path());
  assert.ok(bytes.length>48);
  await backup.locator('#paBackupVoltar').click();await backup.locator('#paBackupImportar').click();
  await backup.locator('#paBackupArquivo').setInputFiles({name:'offline.rpb',mimeType:'application/octet-stream',buffer:bytes});
  await backup.locator('#rpRestorePass').fill(senha);await backup.locator('#paBackupConferir').click();
  await expect(backup.locator('#paBackupStatus')).toContainText('Nenhum registro novo disponível');
  await expect(backup.locator('#paBackupContagem')).toContainText('já existente(s)');
  await backup.locator('#paBackupRestaurar').click();
  await expect(backup.locator('#paBackupStatus')).toContainText('Nenhum registro novo foi recuperado');
  await expect(backup.locator('#paBackupNome')).toBeHidden();
  await backup.locator('#paBackupFechar').click();
  await page.reload({waitUntil:'domcontentloaded'});
  expect(await page.evaluate(()=>agenda.map(a=>[a.turma,a.material,a.assunto]))).toEqual(linked);
  expect(await page.evaluate(()=>biblioteca.filter(m=>m.id==='qa-offline-plano').length)).toBe(1);
  expect(await page.evaluate(()=>turmas.filter(t=>t.id==='qa-offline-turma').length)).toBe(1);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Assisted migration preserves originals and isolates full workspace across accounts and visitor',async({browser})=>{
 const auth=`export async function prepareAuth(){return {subscribe(listener){
 const state=JSON.parse(sessionStorage.getItem('qa-auth-state')||'null');listener(state);
 window.addEventListener('qa-auth',e=>{sessionStorage.setItem('qa-auth-state',JSON.stringify(e.detail));listener(e.detail);});
 },synchronizationEnabled(){return false;}};}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base);
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  const original=await page.evaluate(async()=>{
   const t={id:'legacy-t',serie:'2º ano - Ensino Médio',letra:'G',disciplina:'Educação Física',turno:'Manhã',escola:'Escola fictícia'};
   const m={id:'legacy-m',dados:{modo:'plano',conteudo:'Material legado fictício',disciplina:t.disciplina,serie:t.serie,turmaVinculo:t.id},html:'<p>Legado fictício</p>'};
   const x={id:'legacy-a',data:dataLocal(new Date()),assunto:'Agenda legada fictícia',turma:t.id,material:m.id,estado:'Planejada'};
   const q={id:'legacy-q',enunciado:'Questão antiga fictícia',tipo:'discursiva',atualizado:new Date().toISOString()};
   const keys={'planejaaula-teste212-turmas-v1':JSON.stringify([t]),'planejaaula-teste212-biblioteca-v1':JSON.stringify([m]),'planejaaula-teste212-agenda-v1':JSON.stringify([x]),'planejaaula-teste212-documento-v1':JSON.stringify({professor:'Professor legado fictício'}),'planejaaula-teste212-perfil-v1':'Educação Física'};
   for(const [k,v] of Object.entries(keys))localStorage.setItem(k,v);
   const {abrirBanco,salvar}=await import('./modules/questoes-db.js');const db=await abrirBanco('planejaaula-teste212-questoes-v1');try{await salvar(db,q);}finally{db.close();}
   return keys;
  });
  await page.reload();await expect(page.locator('#dashSaudacao')).not.toContainText('Professor legado');
  const snapshot=()=>page.evaluate(async()=>{const {abrirBanco,listar}=await import('./modules/questoes-db.js'),db=await abrirBanco(document.documentElement.dataset.bqDb);try{return {scope:RedeProfDados.current().scope,turmas:turmas.length,materiais:biblioteca.length,agenda:agenda.length,perfil:perfilDisciplina,questions:(await listar(db)).length};}finally{db.close();}});
  expect(await snapshot()).toEqual({scope:'visitante',turmas:0,materiais:0,agenda:0,perfil:'',questions:0});
  await switchIdentity(page,'audit-a');
  expect(await snapshot()).toEqual({scope:'conta:audit-a',turmas:0,materiais:0,agenda:0,perfil:'',questions:0});
  const migrate=async()=>{await page.locator('#paGoogleSession').click();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Migrar meus dados antigos'}).click();return page.getByRole('dialog',{name:'Migração assistida de dados antigos'});};
  const dialog=await migrate();await expect(dialog.getByRole('status')).toContainText('6 itens disponíveis');
  const boxes=dialog.locator('fieldset input[type=checkbox]');await expect(boxes).toHaveCount(6);
  for(const box of await boxes.all())await box.check();
  await expect(dialog.getByRole('button',{name:'Copiar itens selecionados'})).toBeDisabled();
  await dialog.getByRole('checkbox',{name:/Confirmo que/}).check();
  await dialog.getByRole('button',{name:'Copiar itens selecionados'}).click();
  await expect(dialog.getByRole('status')).toContainText('6 copiado(s)');
  await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
  expect(await snapshot()).toEqual({scope:'conta:audit-a',turmas:1,materiais:1,agenda:1,perfil:'Educação Física',questions:1});
  await expect(page.locator('#dashSaudacao')).toContainText('Professor legado fictício');
  const repeat=await migrate();await expect(repeat.getByRole('status')).toContainText('6 itens disponíveis');
  for(const box of await repeat.locator('fieldset input[type=checkbox]').all())await box.check();
  await repeat.getByRole('checkbox',{name:/Confirmo que/}).check();
  await repeat.getByRole('button',{name:'Copiar itens selecionados'}).click();
  await expect(repeat.getByRole('status')).toContainText('0 copiado(s), 6 já existente(s)');
  await repeat.getByRole('button',{name:'Fechar',exact:true}).click();
  await page.reload();await expect(page.locator('#paHomeAccount')).toContainText('audit-a');expect((await snapshot()).materiais).toBe(1);
  await switchIdentity(page,'audit-b');
  expect(await snapshot()).toEqual({scope:'conta:audit-b',turmas:0,materiais:0,agenda:0,perfil:'',questions:0});
  const other=await migrate();await expect(other.getByRole('status')).toContainText('0 itens disponíveis');await other.getByRole('button',{name:'Fechar',exact:true}).click();
  await page.evaluate(()=>{persistirBiblioteca([{id:'b-m',dados:{modo:'plano',conteudo:'Plano B fictício'},html:'<p>B</p>'}]);});
  await switchIdentity(page,null);expect((await snapshot()).materiais).toBe(0);
  await switchIdentity(page,'audit-a');expect((await snapshot()).materiais).toBe(1);
  expect(await page.evaluate(keys=>Object.entries(keys).every(([k,v])=>localStorage.getItem(k)===v),original)).toBe(true);
  expect(await page.evaluate(async()=>{const {abrirBanco,listar}=await import('./modules/questoes-db.js');const db=await abrirBanco('planejaaula-teste212-questoes-v1');try{return (await listar(db))[0].id;}finally{db.close();}})).toBe('legacy-q');
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});


test('Roteiro aplicável reconhece tarefas, orienta a quadra e distingue referências da BNCC',async({browser})=>{
 const {server,base}=await serveBeta();
 const ctx=await browser.newContext({serviceWorkers:'block'});
 try{
   const page=await ctx.newPage();
   await page.goto(base);
   const result=await page.evaluate(async()=>{
     await cargaBNCC;
     const d={modo:'plano',tipo:'Prática',disciplina:'Educação Física',duracao:'50',conteudo:'Corrida de revezamento cooperativa. 30 participantes, seis bastões.'};
     const modelo='### Preparação\nVerifique piso e limites. Defina a espera e o sinal de parada.\n### Metodologia\n[5 min] Aquecimento progressivo e acessível\n[10 min] B\n[27 min] C\n[8 min] D\n### Correção e avaliação\nObserve a troca.\n### ';
     const revisar=secao=>avaliarRoteiro(modelo+secao,d);
     const linhas=BNCCFiltro.filtrar(baseAmpliada,d.disciplina,'6º ano - Fundamental',d.conteudo);
     const ref=BNCCFiltro.sugerir(linhas,d.conteudo);
     return {
       completo:roteiroAplicavel(d),curto:roteiroAplicavel(d,true),
       teoria:roteiroAplicavel({...d,tipo:'Teórica'}),
       validos:['Tarefa proposta\nEm duplas.','Tarefa do aluno\nEntregue o bastão.','**3. Atividade proposta:** Pratique a troca.'].map(revisar),
       semAquecimento:avaliarRoteiro(modelo.replace('Aquecimento progressivo e acessível','A')+'Tarefa proposta\nEm duplas.',d),
       vazio:revisar('Tarefa proposta\n### Acessibilidade\nOutra coisa'),
       ausente:revisar('Observação\nTarefa proposta'),
       risco:avaliarRoteiro(modelo.replace(/Verifique.*parada\./,'Use uma bola.')+'Tarefa proposta\nEm duplas.',d),
       codigos:ref.map(r=>r[0]),nota:conferirBNCC('ef67ef03 e EF67EF01',ref.map(linhaBNCC).join('\n'),linhas,true),
       fora:conferirBNCC('EF06MA07','EF06MA07',linhas),
     };
   });
   assert.deepEqual(result.validos,[[],[],[]]);
   assert.equal(result.semAquecimento.length,1);
   assert.match(result.semAquecimento[0],/aquecimento/);
   for(const lista of [result.vazio,result.ausente])assert(lista.some(s=>s.includes('Tarefa proposta')));
   assert.equal(result.risco.length,2);
   for(const prompt of [result.completo,result.curto]){
     assert.match(prompt,/zona de troca/);assert.match(prompt,/sinal de parada/);
     assert.match(prompt,/sem punição/);assert.match(prompt,/sem corrida/);
   }
   assert.doesNotMatch(result.teoria,/zona de troca/);
   assert.deepEqual(result.codigos,['EF67EF03','EF67EF04']);
   assert.match(result.nota,/fora da referência: EF67EF01/);
   assert.match(result.nota,/citada — EF67EF03/);
   assert.match(result.nota,/não citada no roteiro — EF67EF04/);
   assert.match(result.fora,/não foi localizado/);
 }finally{await ctx.close();server.close()}
});

test('Prévia de IA usa sugestões apenas quando o plano não tem escolha manual',async({browser})=>{
 const auth=`export async function prepareAuth(){return {async generationToken(){return 'ficticio-local'},subscribe(listener){listener(null);},synchronizationEnabled(){return false}}}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const ctx=await browser.newContext({serviceWorkers:'block'});
 try{
   const page=await ctx.newPage();
   await page.goto(base);
   await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
   await page.getByText('IA e criação',{exact:true}).first().click();
   await page.locator('#rpPipaInicioFerramentas').click(); await page.locator('#rpCriacao').getByRole('button',{name:'Plano de aula',exact:true}).click();
   await expect(page.locator('#rpTipoMaterial')).not.toHaveAttribute('open','');
   await expect(page.locator('#modo')).toHaveValue('plano');
   await page.locator('#disciplina').selectOption({label:'Educação Física'});
   await page.locator('#serie').selectOption({label:'6º ano - Fundamental'});
   await page.locator('#conteudo').fill('Corrida de revezamento cooperativa. 30 participantes, meia quadra e seis bastões de papel.');
   await page.locator('#uxProximo').click();
   await page.locator('#tipo').selectOption({label:'Prática'});
   await expect(page.locator('#detalhe')).toBeHidden();
   await page.locator('#rpEstiloPedagogico > summary').click();
   await page.locator('#detalhe').selectOption({label:'Completo'});
   await page.locator('#uxProximo').click();
   await expect(page.locator('#resumoUX')).toContainText('Corrida de revezamento cooperativa');
   await expect(page.locator('#resumoUX')).toContainText('Prática');
   const prompts=[];
   await page.route('https://planejaaula-api.helisondesouza13.workers.dev/generate',async route=>{
     const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,authorization'};
     if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
     prompts.push(route.request().postDataJSON().prompt);
     await route.fulfill({status:429,headers,json:{code:'DAILY_LIMIT'}});
   });
   const preview=async()=>{
     const before=prompts.length;
     await page.locator('#gerarIA').click();
     await expect(page.locator('#rpIAReview')).toBeVisible();
     await expect(page.locator('#rpReviewTitle')).toBeFocused();
     await page.locator('#rpReviewDetails > summary').click();
     const summary=await page.locator('#rpReviewSummary').innerText();
     assert.doesNotMatch(summary,/Você é um assistente pedagógico brasileiro|Gere em português/);
     assert.equal(prompts.length,before);
     await page.locator('#rpReviewSend').click();
     await expect(page.locator('#statusIA')).toContainText('Você usou as 5 gerações');
     await expect(page.locator('#gerarIA')).toBeEnabled();
     assert.equal(prompts.length,before+1);
     return {summary,prompt:prompts.at(-1)};
   };
   const auto=await preview();
   assert.match(auto.summary,/EF67EF03/);assert.match(auto.summary,/EF67EF04/);
   assert.match(auto.prompt,/EF67EF03/);assert.match(auto.prompt,/EF67EF04/);
   assert.match(auto.prompt,/zona de troca/);assert(auto.prompt.length<=5000);
   assert.equal(await page.locator('#bncc').inputValue(),'');
   await page.evaluate(()=>{document.getElementById('bncc').value='EF67EF05'});
   const manual=await preview();
   assert.match(manual.summary,/EF67EF05/);assert.doesNotMatch(manual.summary,/EF67EF0[34]/);assert.match(manual.prompt,/EF67EF05/);assert.doesNotMatch(manual.prompt,/EF67EF0[34]/);
 }finally{await ctx.close();server.close()}
});

test('Backup mobile tem entrada única, seleção antes da senha e validação de arquivos',async({browser})=>{
 const {server,base}=await serveBeta();
 const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:360,height:720},isMobile:true,hasTouch:true});
 try{
  const page=await ctx.newPage();await page.goto(base);
  await page.locator('#paMobileNav').getByRole('button',{name:'Menu',exact:true}).click();
  await page.locator('#paMobileMenu').getByRole('button',{name:'Backup e segurança'}).click();
  const d=page.locator('#paBackup');
  await expect(d).toBeVisible();await expect(d.locator('#rpPass')).toBeHidden();
  await d.locator('#paBackupImportar').click();
  await expect(d.locator('#rpRestorePass')).toBeHidden();
  await d.locator('#paBackupArquivo').setInputFiles({name:'arquivo.txt',mimeType:'text/plain',buffer:Buffer.from('teste')});
  await expect(d.locator('#paBackupStatus')).toContainText('Escolha um arquivo de backup');
  await d.locator('#paBackupArquivo').setInputFiles({name:'teste.rpb',mimeType:'application/octet-stream',buffer:Buffer.from('inválido')});
  await expect(d.locator('#paBackupNome')).toContainText('teste.rpb');
  await expect(d.locator('#rpRestorePass')).toBeVisible();
  await expect(d.locator('#paBackupArquivoTexto')).toHaveText('Trocar arquivo');
  await d.locator('#rpRestorePass').fill('senha-ficticia-123');await d.locator('#paBackupConferir').click();
  await expect(d.locator('#paBackupStatus')).toContainText('arquivo danificado');
  await expect(d.locator('#paBackupNome')).toContainText('teste.rpb');
  await expect(d.locator('#rpRestorePass')).toHaveValue('');
  await expect(d.locator('#paBackupRestaurar')).toBeHidden();
  await d.locator('#paBackupVoltar').click();
  await d.locator('#paBackupCriar').click();
  await expect(d.locator('#rpPass')).toBeVisible();
  await expect(d.locator('#paBackupArquivo')).toBeHidden();
  const bounds=await d.boundingBox();assert(bounds.width<=360);
 }finally{await ctx.close();await new Promise(resolve=>server.close(resolve));}
});


test('Preferências manuais por turma funcionam no celular e não migram entre contas',async({browser})=>{
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>{turmas=[
   {id:'qa-pref-g',serie:'2º ano - Ensino Médio',letra:'G',disciplina:'Educação Física',turno:'Manhã'},
   {id:'qa-pref-h',serie:'2º ano - Ensino Médio',letra:'H',disciplina:'Educação Física',turno:'Manhã'}
  ];turmasErro=false;abrirAssistenteProfessor();});
  const pipa=page.locator('#assistenteProfessor'),painel=page.locator('#pipaMemoriaDialogo'),scope=painel.locator('#pipaPreferenciaEscopo'),tempo=painel.getByRole('spinbutton'),salvar=painel.getByRole('button',{name:'Salvar preferências'});
  await pipa.getByRole('button',{name:'Memória e preferências'}).click();
  await tempo.fill('50');await salvar.click();
  await scope.selectOption('qa-pref-g');await expect(tempo).toHaveValue('');
  await tempo.fill('70');await painel.getByLabel('Formato habitual de avaliação').selectOption('Simulado');await salvar.click();
  await expect(painel).toContainText('Preferências atualizadas');
  await scope.selectOption('qa-pref-h');await expect(tempo).toHaveValue('');
  await scope.selectOption('');await expect(tempo).toHaveValue('50');
  await scope.selectOption('qa-pref-g');await expect(tempo).toHaveValue('70');
  await painel.getByRole('button',{name:'Fechar',exact:true}).click();
  const enviar=async(texto)=>{await pipa.locator('#assistenteMensagem').fill(texto);await pipa.getByRole('button',{name:'Enviar mensagem',exact:true}).click();};
  await enviar('Crie um plano de aula sobre Futsal para o 2º G');
  const ultima=()=>pipa.locator('#assistenteConversa li.pa-chat-assistant').last();
  await expect(ultima()).toContainText('para esta turma é 70 minutos');
  await enviar('Cancelar');await enviar('Crie um plano de aula sobre Vôlei para o 2º H');
  await expect(ultima()).toContainText('geral é 50 minutos');
  await enviar('Cancelar');
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('pa-local-account-change',{detail:{uid:'qa-pref-outro'}})));
  await pipa.getByRole('button',{name:'Memória e preferências'}).click();
  await expect(tempo).toHaveValue('');
  await expect(painel.locator('#pipaMemoriaAtiva')).not.toBeChecked();
  await expect(painel).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Pipa prepara adaptação inclusiva revisável no celular sem gerar conteúdo',async({browser})=>{
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>abrirAssistenteProfessor());
  const pipa=page.locator('#assistenteProfessor');
  await pipa.locator('#assistenteMensagem').fill('Crie uma atividade adaptada sobre Vôlei para nível alfabético');
  await pipa.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await pipa.getByRole('button',{name:'Preparar adaptação',exact:true}).click();
  const form=page.locator('#rpIncForm');await expect(form).toBeVisible();
  await expect(form.locator('#rpIncTema')).toHaveValue('Vôlei');
  await expect(form.locator('input[value="alfabetico"]')).toBeChecked();
  await form.locator('#rpIncDificuldade').selectOption('Fácil');
  await form.locator('#rpIncObjetivo').selectOption('Recomposição de aprendizagens');
  await form.locator('input[value="multimodal"]').check();
  await form.getByRole('button',{name:'Preparar rascunho adaptado'}).click();
  await expect(page.locator('#planejamento')).toBeVisible();
  await expect(page.locator('#conteudo')).toHaveValue('Vôlei');
  await expect(page.locator('#iaContexto')).toHaveValue(/frases curtas.*respostas orais/);
  await expect(page.locator('#dificuldade')).toHaveValue('Fácil');
  await expect(page.locator('#iaObjetivo')).toHaveValue('Recomposição de aprendizagens');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('aprendizagem coletiva filtra turma, compara critério e prepara recuperação sem enviar IA',async({browser})=>{
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>{
   turmas=[{id:'qa-apr-g',serie:'2º ano - Ensino Médio',letra:'G',disciplina:'Educação Física',turno:'Manhã'},{id:'qa-apr-h',serie:'2º ano - Ensino Médio',letra:'H',disciplina:'Educação Física',turno:'Manhã'}];turmasErro=false;
   const r=(id,turma,tema,criterio,total,atingiram,data)=>({id,turma,turmaNome:turma,tema,criterio,total,atingiram,data});
   localStorage.setItem(baseRascunho+':aprendizagem-v1',JSON.stringify([r('a','qa-apr-g','Vôlei','Explica as regras',20,10,'2026-12-20'),r('b','qa-apr-g','Vôlei','Explica as regras',20,14,'2026-12-21'),r('c','qa-apr-h','Atletismo','Identifica provas',20,18,'2026-12-21')]));
   abrirAssistenteProfessor();
  });
  const pipa=page.locator('#assistenteProfessor'),d=page.locator('#rpAprendizagem');
  await pipa.locator('#assistenteMensagem').fill('Recomposição de aprendizagens');
  await pipa.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(d).toBeVisible();
  await expect(d.getByLabel('Registro de aprendizagem').locator('option')).toHaveCount(2);
  await d.locator('#rpAprTurma').selectOption('qa-apr-h');
  await expect(d.getByLabel('Registro de aprendizagem').locator('option')).toHaveCount(1);
  await d.locator('#rpAprTurma').selectOption('qa-apr-g');
  await d.getByRole('button',{name:'Analisar registro'}).click();
  const msg=pipa.locator('#assistenteConversa li.pa-chat-assistant').last();
  await expect(msg).toContainText('14 de 20');await expect(msg).toContainText('+20 pontos percentuais');
  await msg.getByRole('button',{name:'Preparar atividade de revisão'}).click();
  await expect(page.locator('#planejamento')).toBeVisible();
  await expect(page.locator('#turmaVinculo')).toHaveValue('qa-apr-g');
  await expect(page.locator('#conteudo')).toHaveValue('Vôlei');
  await expect(page.locator('#iaObjetivo')).toHaveValue('Recomposição de aprendizagens');
  await expect(page.locator('#iaAvaliacao')).toHaveValue('Formativa');
  await expect(page.locator('#iaContexto')).toHaveValue(/sondagem breve/);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem(baseRascunho+':aprendizagem-v1')).length)).toBe(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Pipa proativa mostra materiais e recuperação, exige ação e invalida sugestões antigas',async({browser})=>{
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>{
   const hoje=dataLocal(new Date()),g={id:'qa-pro-g',serie:'2º ano - Ensino Médio',letra:'G',disciplina:'Educação Física',turno:'Manhã'};
   turmas=[g];turmasErro=false;agendaErro=false;erroBiblioteca=false;
   agenda=[{id:'qa-aula',turma:g.id,assunto:'Vôlei',data:hoje,hora:'08:00',estado:'Planejada',material:''}];
   biblioteca=[{id:'qa-plano',html:'<p>Plano fictício</p>',dados:{modo:'plano',conteudo:'Vôlei',serie:g.serie,disciplina:g.disciplina,turmaVinculo:g.id}}];
   localStorage.setItem(baseRascunho+':aprendizagem-v1',JSON.stringify([{id:'qa-ind',turma:g.id,turmaNome:'2º G',tema:'Atletismo',criterio:'Identifica provas',total:20,atingiram:12,data:hoje}]));
   renderPainelInteligenteRP();
  });
  const painel=page.locator('#rpPipaProativa');
  await expect(painel.getByRole('button',{name:/Reaproveitar plano: Vôlei/})).toBeVisible();
  await expect(painel.getByRole('button',{name:/Revisar aprendizagem: Atletismo/})).toBeVisible();
  expect(await page.evaluate(()=>agenda[0].material)).toBe('');
  await painel.getByRole('button',{name:/Reaproveitar plano: Vôlei/}).click();
  const pipa=page.locator('#assistenteProfessor'),msg=()=>pipa.locator('#assistenteConversa li.pa-chat-assistant').last();
  await expect(msg()).toContainText('Nada será vinculado sem sua confirmação');
  await expect(msg().getByRole('button',{name:'Vincular plano à aula'})).toBeVisible();
  expect(await page.evaluate(()=>agenda[0].material)).toBe('');
  await page.evaluate(()=>{agenda[0].estado='Cancelada';});
  await msg().getByRole('button',{name:'Vincular plano à aula'}).click();
  await expect(msg()).toContainText('A sugestão mudou');
  expect(await page.evaluate(()=>agenda[0].material)).toBe('');
  await pipa.locator('#assistenteMensagem').fill('Sugestões da Pipa');
  await pipa.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await msg().getByRole('button',{name:'Revisar aprendizagem: Atletismo'}).click();
  await expect(msg()).toContainText('12 de 20');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('pa-local-account-change',{detail:{uid:'qa-pro-outra-conta'}})));
  await expect(painel).toBeHidden();await expect(painel.getByRole('button')).toHaveCount(0);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Visible version checks the installed release without deleting local data, including offline',async({browser})=>{
  const {server,base}=await serveBeta();
  const context=await browser.newContext({viewport:{width:360,height:780}});
  try{
    const page=await context.newPage();
    await page.goto(base);
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    const version=JSON.parse(fs.readFileSync(path.join(folder,'release.json'),'utf8')).version;
    await expect(page.locator('.version')).toHaveText('BETA '+version);
    await page.evaluate(()=>localStorage.setItem('qa-version-check','preservado'));
    await page.locator('#paVersionCheck').click();
    await expect(page.locator('#paUpdateNotice')).toContainText('Você está usando a versão mais recente: BETA '+version);
    await page.locator('#paUpdateNotice').getByRole('button',{name:'Fechar'}).click();
    await context.setOffline(true);
    await page.locator('#paVersionCheck').click();
    await expect(page.locator('#paUpdateNotice')).toContainText('Sem internet');
    expect(await page.evaluate(()=>localStorage.getItem('qa-version-check'))).toBe('preservado');
  }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Programa Beta welcomes invited teachers and prepares feedback without sending data',async({browser})=>{
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();
  await page.goto(base+'?programa=beta');
  const programa=page.locator('#rpProgramaBeta');
  await expect(programa).toBeVisible();
  await expect(programa.getByRole('heading',{name:'Programa de professores Beta'})).toBeVisible();
  await expect(programa.getByText('Nada será enviado automaticamente.',{exact:false})).toBeVisible();
  await programa.getByRole('button',{name:'Conversar com a Pipa'}).click();
  await expect(page.locator('#assistenteProfessor')).toBeVisible();
  await page.locator('#paMobileNav [data-mobile-menu]').click();
  await page.locator('#paMobileMenu').getByRole('button',{name:'Programa de professores Beta'}).click();
  await expect(programa).toBeVisible();
  let apiPosts=0;await page.route('**/generate',route=>{apiPosts++;return route.abort()});
  await programa.locator('#rpBetaTipo').selectOption('Sugestão de melhoria');
  await programa.locator('#rpBetaNota').selectOption('4');
  await programa.locator('#rpBetaMensagem').fill('Um relato fictício para testar o programa.');
  await context.setOffline(true);
  await programa.getByRole('button',{name:'Preparar relato'}).click();
  const release=JSON.parse(fs.readFileSync(path.join(folder,'release.json'),'utf8')).version;
  const report=await programa.locator('#rpBetaRelato').inputValue();expect(report).toContain('BETA '+release);expect(report).toContain('Experiência: 4/5');expect(report).toContain('relato fictício');
  await expect(programa.locator('#rpBetaStatus')).toContainText('Nada foi enviado');
  await programa.getByRole('button',{name:'Abrir acesso à IA'}).click();
  await expect(programa.locator('#rpBetaAcessoStatus')).toContainText('Conecte-se');
  await programa.getByRole('button',{name:'Limpar relato'}).click();
  await expect(programa.locator('#rpBetaPrevia')).toBeHidden();
  await expect(programa.locator('#rpBetaMensagem')).toHaveValue('');
  expect(apiPosts).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Beta pilot mobile: voluntary feedback, deletion, and clearing on account change', async ({ browser }) => {
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?`
 export async function prepareAuth(){
  return {generationToken:async()=> 'qa-token',signIn:async()=>{},signOut:async()=>{},
  subscribe(listener){listener({uid:'teacher',email:'teacher@example.invalid'});window.addEventListener('qa-beta-logout',()=>listener(null));}};
 }`:undefined);
 const context=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
 try{
  const page=await context.newPage();let count=0;const calls=[];
  await page.route('https://planejaaula-api.helisondesouza13.workers.dev/**',async route=>{
   if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'}});return}
   const data=route.request().postDataJSON();calls.push(data);
   const reply=data.action==='me'?{admin:false,state:'approved',used:2}:data.action==='beta-me'?{state:'active',until:Date.now()+86400000,reportCount:count}:data.action==='beta-report'?(count++,{ok:true}):data.action==='beta-delete'?(count=0,{ok:true,deleted:1}):{};
   await route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},json:reply});
  });
  await page.goto(base+'acesso.html');
  await expect(page.locator('#betaForm')).toBeVisible();
  await page.locator('#betaType').selectOption('Experiência geral');
  await page.locator('#betaRating').selectOption('4');
  await page.locator('#betaMessage').fill('Teste fictício no celular.');
  await page.locator('#betaSend').click();
  assert.equal(calls.some(c=>c.action==='beta-report'),false);
  await page.locator('#betaConsent').check();
  await page.locator('#betaSend').click();
  await expect(page.locator('#betaFeedbackStatus')).toContainText('Relato recebido');
  assert.equal(calls.filter(c=>c.action==='beta-report').length,1);
  assert.equal(calls.find(c=>c.action==='beta-report').consent,true);
  await page.locator('#betaPrivacy summary').click();
  await expect(page.locator('#betaPrivacy')).toContainText('90 dias');
  page.once('dialog',d=>d.accept());
  await page.locator('#betaDelete').click();
  await expect(page.locator('#betaFeedbackStatus')).toContainText('apagados da base ativa');
  assert.equal(calls.find(c=>c.action==='beta-delete').confirm,true);
  await expect(page.locator('#betaDelete')).toBeHidden();
  await page.locator('#betaMessage').fill('Um rascunho que não pode vazar');
  await page.evaluate(()=>window.dispatchEvent(new Event('qa-beta-logout')));
  await expect(page.locator('#betaSelf')).toBeHidden();
  await expect(page.locator('#betaMessage')).toHaveValue('');
  assert.equal(calls.some(c=>c.action==='generate'),false);
 }finally{await context.close();server.close();}
});
test('Beta pilot admin: protected display, safe text and manual lock',async ({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const page=await context.newPage();let unlocked=false,deleted=false;const calls=[];
  await page.route('https://planejaaula-ia.web.app/**',async route=>{
   const pathName=new URL(route.request().url()).pathname;
   if(pathName==='/firebase/auth.js')return route.fulfill({contentType:'text/javascript',body:`export async function prepareAuth(){return {generationToken:async()=> 'qa-admin',subscribe(listener){listener({uid:'admin',email:'admin@example.invalid'})}}}`});
   const file=pathName==='/acesso.html'?'acesso.html':pathName==='/modules/acesso.js'?'modules/acesso.js':null;
   if(!file)return route.fulfill({status:404});
   return route.fulfill({contentType:file.endsWith('.html')?'text/html':'text/javascript',body:fs.readFileSync(path.join(folder,file))});
  });
  await page.route('https://planejaaula-api.helisondesouza13.workers.dev/**',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'}});
   const data=route.request().postDataJSON();calls.push(data);let reply={};
   if(data.action==='me')reply={admin:true,state:'approved',used:0};
   if(data.action==='beta-me')reply={state:'none'};
   if(data.action==='open'){unlocked=true;reply={sid:'qa-session'}}
   if(data.action==='list')reply={rows:[{uid:'teacher',email:'teacher@example.invalid',state:'pending',version:1,changed:Date.now(),used:0,attempts:[],untracked:0}],next:'',global:{used:12,providerUsed:14,cap:400,remaining:386,minute:1,minuteCap:10,queue:0}};
   if(data.action==='beta-list'){assert.equal(unlocked,true);reply={limit:10,rows:[{uid:'teacher',email:'teacher@example.invalid',state:'active',aiState:'pending',until:Date.now()+86400000,version:1,reports:deleted?[]:[{type:'Experiência geral',rating:5,at:Date.now(),message:'<img src=x onerror=alert(1)> relato fictício'}]}]}}
   if(data.action==='beta-delete-admin'){assert.equal(data.sid,'qa-session');deleted=true;reply={ok:true,deleted:1}}
   if(data.action==='lock'){unlocked=false;reply={locked:true}}
   await route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},json:reply});
  });
  await page.goto('https://planejaaula-ia.web.app/acesso.html');
  await expect(page.locator('#unlock')).toBeVisible();
  await expect(page.locator('#admin')).toBeHidden();
  await page.locator('#unlock').click();
  await expect(page.locator('#globalUsage')).toBeVisible();
  await expect(page.locator('#totalUsage')).toContainText('Brasília: 12 de 400');
  await expect(page.locator('#adminTeachers')).toBeHidden();
  await expect(page.locator('#betaAdmin')).toBeHidden();
  await expect(page.locator('#betaSummary')).toContainText('1 relatos');
  const initialCalls=calls.length;
  await page.locator('[data-admin-view=teachers]').click();
  await expect(page.locator('#rows')).toContainText('teacher@example.invalid');
  await expect(page.getByRole('button',{name:'Aprovar',exact:true})).toBeHidden();
  await page.locator('.admin-person-actions > summary').click();
  await expect(page.getByRole('button',{name:'Aprovar',exact:true})).toBeVisible();
  await page.locator('[data-admin-view=beta]').click();
  await expect(page.locator('#betaSummary')).toContainText('1 relatos');
  expect(calls.length).toBe(initialCalls);
  await page.locator('#betaRows summary').click();
  await expect(page.locator('#betaRows')).toContainText('<img src=x onerror=alert(1)>');
  assert.equal(await page.locator('#betaRows img').count(),0);
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'Apagar relatos',exact:true}).click();
  await expect(page.locator('#betaSummary')).toContainText('Exclusão concluída');
  await expect(page.locator('#betaRows')).not.toContainText('relato fictício');
  await page.locator('#lock').click();
  await expect(page.locator('#admin')).toBeHidden();
  await expect(page.locator('#betaRows')).toBeEmpty();
  await expect(page.locator('#totalUsage')).toBeEmpty();
  await expect(page.locator('#rows')).toBeEmpty();
 }finally{await context.close();}
});

test('Guia opcional da Pipa preserva texto e só prepara exemplos, inclusive offline',async({browser})=>{
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();const calls=[];
  await page.route('https://planejaaula-api.helisondesouza13.workers.dev/**',route=>{calls.push(route.request().url());return route.abort();});
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>abrirAssistenteProfessor());
  const pipa=page.locator('#assistenteProfessor'),guide=pipa.locator('#rpPipaGuia'),input=pipa.locator('#assistenteMensagem'),log=pipa.locator('#assistenteConversa li');
  await expect(guide).toBeHidden();
  const count=await log.count(),requests=calls.length;
  await context.setOffline(true);
  await expect(pipa.locator('#rpPipaFerramentas')).not.toHaveAttribute('open','');
  await pipa.locator('#rpPipaFerramentas > summary').click();
  await expect(input).toHaveJSProperty('tagName','TEXTAREA');
  await pipa.locator('#rpPipaAtalhos > summary').click();
  await input.fill('Minha mensagem\ncom duas linhas');
  await pipa.locator('#rpPipaAtalhos').getByRole('button',{name:'Minhas aulas de hoje'}).click();
  await expect(input).toHaveValue('Minha mensagem\ncom duas linhas');
  await expect(pipa.locator('#rpPipaAtalhoStatus')).toContainText('Envie ou apague');
  await expect(log).toHaveCount(count);
  await input.fill('');
  await pipa.locator('#rpPipaGuiaAbrir').click();
  await expect(guide).toBeVisible();
  await expect(guide.locator('#rpPipaGuiaTitulo')).toHaveText('Consulte sua agenda');
  await expect(guide.locator('#rpPipaGuiaAnterior')).toBeDisabled();
  await guide.locator('#rpPipaGuiaProximo').click();
  await expect(guide.locator('#rpPipaGuiaTitulo')).toHaveText('Encontre seus materiais');
  await input.fill('Minha mensagem ainda em edição');
  await guide.locator('#rpPipaGuiaUsar').click();
  await expect(input).toHaveValue('Minha mensagem ainda em edição');
  await expect(guide.locator('#rpPipaGuiaStatus')).toContainText('mensagem em edição');
  await input.fill('');
  await guide.locator('#rpPipaGuiaUsar').click();
  await expect(input).toHaveValue('Me mostre o material de futsal');
  await expect(guide).toBeHidden();
  await expect(log).toHaveCount(count);
  expect(calls.length).toBe(requests);
  await input.fill('');
  await pipa.locator('#rpPipaGuiaAbrir').click();
  await guide.locator('#rpPipaGuiaProximo').click();
  await guide.locator('#rpPipaGuiaProximo').click();
  await expect(guide.locator('#rpPipaGuiaTitulo')).toHaveText('Prepare uma aula');
  await guide.locator('#rpPipaGuiaProximo').click();
  await expect(guide.locator('#rpPipaGuiaTitulo')).toHaveText('Adapte uma atividade');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.evaluate(()=>window.dispatchEvent(new Event('pa-account-session-ending')));
  await expect(guide).toBeHidden();
  await pipa.locator('#rpPipaGuiaAbrir').click();
  await expect(guide.locator('#rpPipaGuiaEtapa')).toHaveText('Etapa 1 de 4');
  await expect(log).toHaveCount(count);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Pipa trabalha com a turma selecionada, retoma contexto e reaproveita materiais sem gerar IA',async({browser})=>{
 const {server,base}=await serveBeta();
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();const calls=[];
  await page.route('https://planejaaula-api.helisondesouza13.workers.dev/**',route=>{calls.push(route.request().url());return route.abort();});
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>{
   const serie='2º ano - Ensino Médio',disciplina='Educação Física';
   turmas=[{id:'qa-foco-a',serie,disciplina,letra:'A',turno:'Manhã'},{id:'qa-foco-b',serie,disciplina,letra:'B',turno:'Manhã'}];
   const dt=new Date(),amanha=new Date(dt);amanha.setDate(dt.getDate()+1);
   agenda=[
    {id:'qa-aula-a',turma:'qa-foco-a',assunto:'Futsal',data:dataLocal(dt),hora:'08:00',estado:'Planejada',material:''},
    {id:'qa-aula-b',turma:'qa-foco-b',assunto:'Atletismo',data:dataLocal(dt),hora:'09:00',estado:'Planejada',material:''},
    {id:'qa-amanha-a',turma:'qa-foco-a',assunto:'Vôlei',data:dataLocal(amanha),hora:'10:00',estado:'Planejada',material:''}
   ];
   biblioteca=[
    {id:'qa-mat-a',dados:{modo:'plano',conteudo:'Futsal',serie,disciplina,turmaVinculo:'qa-foco-a'},html:'<p>Fictício</p>'},
    {id:'qa-mat-b',dados:{modo:'plano',conteudo:'Outro material',serie,disciplina,turmaVinculo:'qa-foco-b'},html:'<p>Fictício</p>'},
    {id:'qa-mat-livre',dados:{modo:'plano',conteudo:'Dança',serie,disciplina},html:'<p>Fictício</p>'}
   ];
   abrirAssistenteProfessor();
  });
  const pipa=page.locator('#assistenteProfessor'),foco=pipa.locator('#rpPipaFoco'),sel=foco.locator('select');
  const ultima=()=>pipa.locator('#assistenteConversa li.pa-chat-assistant').last();
  const send=async texto=>{await pipa.locator('#assistenteMensagem').fill(texto);await pipa.getByRole('button',{name:'Enviar mensagem',exact:true}).click();};
  await foco.locator('summary').click();await sel.selectOption('qa-foco-a');
  await expect(foco.locator('summary')).toContainText('Educação Física');
  await page.evaluate(()=>{const api=RedeProfLetivo,year=new Date().getFullYear(),store=api.open(localStorage,RedeProfDados.current().scope);let row=api.blank(year,'qa-foco-a','Turma A');row.bimestres['1'].conteudos='Futsal\nVôlei';row=api.setRange(row,'1',year+'-01-01',year+'-12-31');api.mark(row.bimestres['1'],'Futsal',true);store.save(store.read(),row);});
  const requests=calls.length;await context.setOffline(true);
  await foco.getByRole('button',{name:'Acompanhar planejamento',exact:true}).click();await expect(ultima()).toContainText('1 de 2 temas confirmados');await expect(ultima()).toContainText('Próxima aula planejada: Futsal');await expect(ultima()).not.toContainText('Atletismo');
  await foco.getByRole('button',{name:'Agenda da turma',exact:true}).click();
  await expect(ultima()).toContainText('Futsal');await expect(ultima()).not.toContainText('Atletismo');
  await send('E amanhã?');await expect(ultima()).toContainText('Vôlei');await expect(ultima()).not.toContainText('Futsal');
  await send('E os materiais?');await expect(ultima()).toContainText('Futsal');await expect(ultima()).toContainText('Dança');await expect(ultima()).not.toContainText('Outro material');
  await expect(ultima()).toContainText('vinculado à turma');
  await foco.getByRole('button',{name:'Preparar próxima aula',exact:true}).click();
  await expect(ultima()).toContainText('Há material disponível para revisão');
  await expect(ultima().getByRole('button',{name:'Revisar: Futsal'})).toBeVisible();
  await ultima().getByRole('button',{name:'Preparar novo plano'}).click();
  await expect(ultima()).toContainText(/Quanto tempo/);
  expect(await page.evaluate(()=>[novoPlanoAssistente.turmaId,novoPlanoAssistente.disciplina,novoPlanoAssistente.tema])).toEqual(['qa-foco-a','Educação Física','Futsal']);
  await sel.selectOption('qa-foco-b');await expect(sel).toHaveValue('qa-foco-a');await expect(foco.locator('#rpPipaFocoStatus')).toContainText('Conclua ou cancele');
  await send('Cancelar');await sel.selectOption('qa-foco-b');
  await foco.getByRole('button',{name:'Materiais da turma',exact:true}).click();
  await expect(ultima()).toContainText('Outro material');await expect(ultima()).not.toContainText('Futsal');
  expect(await page.evaluate(()=>[agenda.length,biblioteca.length])).toEqual([3,3]);
  expect(calls.length).toBe(requests);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await pipa.locator('#pipaNovaConversa').click();await expect(foco.locator('#rpPipaFocoAcoes')).toBeHidden();await expect(sel).toHaveValue('');
  await foco.locator('summary').click();await sel.selectOption('qa-foco-a');
  await page.evaluate(()=>window.dispatchEvent(new Event('pa-account-session-ending')));
  await expect(sel.locator('option')).toHaveCount(1);
  await expect(foco.locator('#rpPipaFocoAcoes')).toBeHidden();
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Qualidade pedagógica rejeita BNCC incompatível antes do envio e revisa retorno localmente',async({browser})=>{
 const auth=`export async function prepareAuth(){return {async generationToken(){return 'ficticio-local'},subscribe(listener){listener(null);},synchronizationEnabled(){return false}}}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage(),prompts=[];
  const correto=['### Questões','1. Qual ação ajuda a organizar um revezamento cooperativo?','A) Combinar a zona de troca','B) Bloquear todos os colegas','C) Ignorar o percurso','D) Descartar as regras','E) Parar sem aviso','### Gabarito e critérios','1. A','### Alinhamento curricular','EF67EF03: confira a relação com esportes de marca.','### Orientações ao professor','Ofereça comandos curtos e exemplo visual descrito.'].join('\n');
  const ruim=correto.replace('B) Bloquear todos os colegas','B) Combinar a zona de troca').replace('EF67EF03','EF06MA07').replace('1. A\n','1. A\n1. B\n');
  await page.route('https://planejaaula-api.helisondesouza13.workers.dev/generate',async route=>{
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,authorization'};
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   prompts.push(route.request().postDataJSON().prompt);return route.fulfill({json:{text:ruim,remaining:4},headers});
  });
  await page.goto(base);await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>{
   abrirAvaliacao();
   for(const [id,v] of Object.entries({disciplina:'Educação Física',serie:'6º ano - Fundamental',conteudo:'Corrida de revezamento',objetivas:'1',discursivas:'0',bncc:'EF06MA07',iaInclusao:'Leitura simplificada e apoio visual'}))document.getElementById(id).value=v;
   passoUX(2);
  });
  const antes=await page.evaluate(()=>biblioteca.length);
  await page.locator('#gerarIA').click();
  await expect(page.locator('#statusIA')).toContainText('EF06MA07');
  await expect(page.locator('#statusIA')).toContainText('Nenhuma IA foi solicitada');
  assert.equal(prompts.length,0);
  await page.evaluate(()=>{document.getElementById('bncc').value='EF67EF03';});
  await page.locator('#gerarIA').click();
  await page.locator('#rpReviewDetails > summary').click();await expect(page.locator('#rpReviewSummary')).toContainText('EF67EF03');await expect(page.locator('#rpIAReview textarea')).toHaveCount(0);
  await page.getByText('Revisei, gerar com a Pipa').click();
  const dialog=page.locator('#rpQualidadeRevisao');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#rpQualidadeErros')).toContainText('EF06MA07');
  await expect(dialog.locator('#rpQualidadeErros')).toContainText('alternativas vazias ou repetidas');
  await expect(dialog.locator('#rpQualidadeErros')).toContainText('mais de uma resposta');
  assert.equal(await page.evaluate(()=>biblioteca.length),antes);
  await dialog.getByRole('button',{name:'Conferir e salvar'}).click();await expect(dialog).toBeVisible();
  await dialog.locator('textarea').fill(correto);await context.setOffline(true);
  await dialog.getByRole('button',{name:'Conferir e salvar'}).click();
  await expect(page.locator('#painelResultado')).toBeVisible();
  await expect(page.locator('#resultado')).toContainText('EF67EF03');
  await expect(page.locator('#resultado')).not.toContainText('EF06MA07');
  assert.equal(prompts.length,1);assert.equal(await page.evaluate(()=>biblioteca.length),antes+1);
  expect(prompts[0]).toContain('comandos curtos');expect(prompts[0].length).toBeLessThanOrEqual(5000);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});


test('Class list shows records first, and opens creation or editing on demand', async ({browser}) => {
 const auth=`export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
 try{
  const page=await context.newPage();await page.goto(base);
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>abrirTurmas());
  await expect(page.locator('#formTurma')).toBeHidden();
  await page.locator('#rpNovaTurma').click();
  await expect(page.locator('#formTurma')).toBeVisible();
  await expect(page.locator('#turmaQtd')).toBeHidden();
  await page.locator('#turmaSerie').selectOption({label:'2º ano - Ensino Médio'});
  await page.locator('#turmaLetra').fill('QA fictícia');
  await page.locator('#turmaDisciplina').selectOption({label:'Educação Física'});
  await page.locator('#rpTurmaExtras > summary').click();
  await page.locator('#turmaQtd').fill('30');
  await page.locator('#turmaSalvar').click();
  await expect(page.locator('#formTurma')).toBeHidden();
  await expect(page.locator('#turmaLista')).toContainText('QA fictícia');
  await expect(page.locator('#turmaLista')).toContainText('30 estudantes');
  const card=page.locator('#turmaLista .rp-turma-card').filter({hasText:'QA fictícia'});
  await expect(card.getByRole('button',{name:'Excluir',exact:true})).toBeHidden();
  await card.locator('summary').click();
  await card.getByRole('button',{name:'Editar',exact:true}).click();
  await expect(page.locator('#turmaQtd')).toHaveValue('30');
  await page.locator('#turmaLetra').fill('QA não salva');
  await page.locator('#formTurma').getByRole('button',{name:'Cancelar',exact:true}).click();
  await expect(page.locator('#turmaLista')).not.toContainText('QA não salva');
  await card.getByRole('button',{name:'Abrir turma',exact:true}).click();
  await expect(page.locator('#rpCentralTurma')).toBeVisible();
  await expect(page.locator('#rpTurmaAcoes')).toContainText('Rotina da turma');
  await expect(page.locator('#rpTurmaAcoes')).toContainText('Planejamento');
  await expect(page.locator('#rpTurmaAcoes').getByRole('button')).toHaveCount(13);
  await expect(page.locator('#rpTurmaAcoes').getByRole('button',{name:'Planejamento letivo',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});


test('Agenda consults a day before opening the lesson form', async ({browser})=>{
 const auth=`export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
 try{
  const page=await context.newPage();await page.goto(base);
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>{persistirTurmas([{id:'qa-agenda',serie:'2º ano - Ensino Médio',letra:'QA',disciplina:'Educação Física',turno:'Manhã'}]);abrirCalendario(false);});
  await expect(page.locator('#calForm')).toBeHidden();
  const day=page.locator('#calGrade button[data-hoje=true]');
  const date=await day.getAttribute('data-data');await day.click();
  await expect(day).toHaveAttribute('aria-pressed','true');await expect(page.locator('#calForm')).toBeHidden();
  await page.locator('#rpAgendaNova').click();await expect(page.locator('#calForm')).toBeVisible();
  await expect(page.locator('#calData')).toHaveValue(date);
  await page.locator('#calTurma').selectOption('qa-agenda');await page.locator('#calAssunto').fill('Aula fictícia');
  await expect(page.locator('#calNotas')).toBeHidden();await page.locator('#rpAgendaExtras summary').click();await page.locator('#calNotas').fill('Observação coletiva fictícia');
  await page.locator('#calForm button[type=submit]').click();await expect(page.locator('#calForm')).toBeHidden();await expect(page.locator('#calLista')).toContainText('Aula fictícia');
  await page.locator('#calLista').getByRole('button',{name:'Editar',exact:true}).click();await expect(page.locator('#calNotas')).toHaveValue('Observação coletiva fictícia');
  await page.locator('#calAssunto').fill('Não salvar');await page.locator('#calForm').getByRole('button',{name:'Cancelar',exact:true}).click();await expect(page.locator('#calLista')).toContainText('Aula fictícia');
  await page.locator('#rpAgendaTodas').click();await expect(page.locator('#rpAgendaListaTitulo')).toHaveText('Aulas do período');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});


test('Library categories and compact filters preserve stored materials', async ({browser})=>{
 const auth=`export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
 try{
  const page=await context.newPage();await page.goto(base);
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>{persistirBiblioteca([{id:'qa-lib1',dados:{modo:'plano',conteudo:'Ginástica',disciplina:'Educação Física',serie:'2º ano'},html:'<p>Plano fictício</p>',atualizado:'2026-12-20T00:00:00Z'},{id:'qa-lib2',dados:{modo:'avaliacao',conteudo:'Frações',disciplina:'Matemática',serie:'6º ano'},html:'<p>Avaliação fictícia</p>',atualizado:'2026-12-21T00:00:00Z'}]);abrirBibliotecaTipo('');});
  await expect(page.locator('#rpBibliotecaFiltros')).not.toHaveAttribute('open','');
  await page.locator('#rpBibliotecaCategorias').getByRole('button',{name:'Avaliações',exact:true}).click();
  await expect(page.locator('#listaPlanos article')).toHaveCount(1);await expect(page.locator('#listaPlanos')).toContainText('Frações');
  await page.locator('#rpBibliotecaCategorias').getByRole('button',{name:'Todos',exact:true}).click();
  await expect(page.locator('#listaPlanos article')).toHaveCount(2);
  await page.locator('#buscaPlanos').fill('Ginástica');
  const card=page.locator('[data-material-biblioteca="qa-lib1"]');await expect(card).toBeVisible();await expect(card.getByRole('button',{name:'Exportar',exact:true})).toBeHidden();
  await card.locator('summary').click();await expect(card.getByRole('button',{name:'Exportar',exact:true})).toBeVisible();
  await expect(card.getByRole('button',{name:'Duplicar',exact:true})).toBeVisible();
  await card.getByRole('button',{name:'Abrir',exact:true}).click();await expect(page.locator('#painelResultado')).toBeVisible();
  await page.locator('#painelResultado').getByRole('button',{name:/Biblioteca/}).click();await expect(page.locator('#buscaPlanos')).toHaveValue('Ginástica');
  expect(await page.evaluate(()=>biblioteca.length)).toBe(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});


test('Compact menu, question filters and theme gallery remain usable at 320px',async({browser})=>{
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?"export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}":undefined);
 const context=await browser.newContext({viewport:{width:320,height:740},serviceWorkers:'block',reducedMotion:'reduce'});
 try{const page=await context.newPage();await page.goto(base);await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  const menu=page.locator('#paMobileMenu'),abrir=()=>page.locator('#paMobileNav').getByRole('button',{name:'Menu'}).click();await abrir();
  const grid=menu.locator('.pa-menu-grid').first();await expect(grid).toBeVisible();expect(await grid.evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(1);
  await menu.getByRole('button',{name:'Banco de questões',exact:true}).click();await expect(page.locator('#rpBqFiltros')).not.toHaveAttribute('open','');await expect(page.locator('#bqBusca')).toBeVisible();
  await page.locator('#rpBqFiltros > summary').click();await page.locator('#bqFiltroTipo').selectOption('discursiva');await expect(page.locator('#rpBqFiltroResumo')).toHaveText('1 ativo');await page.locator('#rpBqFiltros > summary').click();await expect(page.locator('#rpBqFiltroResumo')).toHaveText('1 ativo');
  await abrir();await menu.getByRole('button',{name:'Galeria de Temas',exact:true}).click();await expect(page.locator('#rpAtelierDecoracao')).not.toHaveAttribute('open','');await page.locator('#rpAtelierDecoracao > summary').click();await expect(page.locator('#atelierIntensidade')).toBeVisible();await expect(page.locator('#atelierAnimar')).toBeVisible();
  await abrir();await menu.getByRole('button',{name:'Descobrir',exact:true}).click();await expect(page.locator('.pa-discover-chips')).toBeVisible();expect(await page.locator('.pa-discover-chips').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(2);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Planejamento letivo persiste por turma e ano, funciona offline e isola contas',async({browser})=>{
 const auth=`export async function prepareAuth(){return {subscribe(listener){listener(JSON.parse(sessionStorage.getItem('qa-auth-state')||'null'));window.addEventListener('qa-auth',e=>{sessionStorage.setItem('qa-auth-state',JSON.stringify(e.detail));listener(e.detail);});},synchronizationEnabled(){return false;}};}`;
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({viewport:{width:320,height:740}});
 try{
  const page=await context.newPage();await page.goto(base);await page.waitForFunction(()=>navigator.serviceWorker.controller);await switchIdentity(page,'qa-letivo-a');
  await page.evaluate(()=>{persistirTurmas([{id:'t-a',serie:'2º ano',letra:'A',disciplina:'Educação Física'},{id:'t-b',serie:'2º ano',letra:'B',disciplina:'Educação Física'}]);abrirPlanejamentoLetivoRP('t-a');});
  await expect(page.locator('#rpLetivo')).toBeVisible();
  const year=await page.locator('#rpLetAno').inputValue();
  await page.evaluate(year=>{persistirBiblioteca([{id:'letivo-m1',dados:{modo:'plano',conteudo:'Atividade de cooperação',turmaVinculo:'t-a'},html:'<p>Material de teste</p>'},{id:'letivo-m2',dados:{modo:'plano',conteudo:'Outra turma',turmaVinculo:'t-b'},html:'<p>Outro</p>'}]);calPersistir([{id:'letivo-a1',data:year+'-02-03',hora:'08:00',assunto:'Jogos em equipe',turma:'t-a',material:'letivo-m1',estado:'Ministrada'},{id:'letivo-a2',data:year+'-03-03',hora:'08:00',assunto:'Aula planejada',turma:'t-a',estado:'Planejada'},{id:'letivo-a3',data:year+'-05-03',hora:'08:00',assunto:'Fora do bimestre',turma:'t-a',estado:'Ministrada'},{id:'letivo-a4',data:year+'-02-03',hora:'08:00',assunto:'Outra turma',turma:'t-b',estado:'Ministrada'}]);},year);
  await page.locator('#rpLetCampos').getByRole('button',{name:/1º bimestre/}).click();
  await page.locator('#rpLetCampo-conteudos').fill('Jogos cooperativos\nDanças');
  await expect(page.locator('#rpLetStatus')).toContainText('salvo');
  await page.locator('#rpLetProgresso').getByText('Marcar conteúdos',{exact:true}).click();await page.locator('#rpLetProgresso').getByRole('checkbox',{name:'Jogos cooperativos'}).check();await expect(page.locator('#rpLetProgressoResumo')).toContainText('1 de 2');
  await expect(page.locator('#rpLetResumo')).toContainText('Defina as datas');
  await page.locator('#rpLetCampos').getByText('Datas do bimestre',{exact:true}).click();
  await page.locator('#rpLetData-inicio').fill(year+'-02-01');await page.locator('#rpLetData-fim').fill(year+'-04-30');
  await page.getByRole('button',{name:'Salvar datas'}).click();await expect(page.locator('#rpLetResumo')).toContainText('1 ministrada(s) · 1 planejada(s)');
  await page.locator('#rpLetTurma').selectOption('t-b');
  await expect(page.locator('#rpLetCampo-conteudos')).toHaveValue('');
  await page.locator('#rpLetCampo-conteudos').fill('Danças');
  await page.locator('#rpLetTurma').selectOption('t-a');
  await expect(page.locator('#rpLetCampo-conteudos')).toHaveValue('Jogos cooperativos\nDanças');
  await page.locator('#rpLetAno').selectOption(String(Number(year)+1));
  await expect(page.locator('#rpLetCampo-conteudos')).toHaveValue('');
  await page.locator('#rpLetAno').selectOption(year);
  await expect(page.locator('#rpLetCampo-conteudos')).toHaveValue('Jogos cooperativos\nDanças');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>abrirPlanejamentoLetivoRP('t-a'));
  await page.locator('#rpLetCampos').getByRole('button',{name:/1º bimestre/}).click();
  await expect(page.locator('#rpLetCampo-conteudos')).toHaveValue('Jogos cooperativos\nDanças');
  await expect(page.locator('#rpLetResumo')).toContainText('1 ministrada(s) · 1 planejada(s)');
  await expect(page.locator('#rpLetProgressoResumo')).toContainText('1 de 2');await expect(page.locator('#rpLetPipaSugestao')).toBeVisible();
  await page.locator('#rpLetAcompanhamento').getByText('Materiais da turma (1)').click();await expect(page.locator('#rpLetAcompanhamento').getByRole('button',{name:'Atividade de cooperação'})).toBeVisible();await expect(page.locator('#rpLetAcompanhamento').getByRole('button',{name:'Outra turma'})).toHaveCount(0);
  const downloaded=page.waitForEvent('download');await page.locator('#rpLetAcompanhamento').getByRole('button',{name:'Baixar relatório do período'}).click();const report=fs.readFileSync(await(await downloaded).path(),'utf8');expect(report).toContain('Trabalhado: Jogos cooperativos');expect(report).toContain('Sem confirmação: Danças');
  await page.locator('#rpLetAgenda').click();
  await expect(page.locator('#calFiltro')).toHaveValue('t-a');await expect(page.locator('#calMes')).toHaveValue(year+'-02');
  await context.setOffline(false);
  await page.evaluate(()=>abrirPlanejamentoLetivoRP('t-a'));await switchIdentity(page,'qa-letivo-b');
  await page.evaluate(()=>abrirPlanejamentoLetivoRP());await page.locator('#rpLetCampos').getByRole('button',{name:/1º bimestre/}).click();
  await expect(page.locator('#rpLetCampo-conteudos')).toHaveValue('');
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Workspace-specific navigation and studio retain shared tools on mobile and desktop',async({browser})=>{
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?"export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}":undefined);
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base);await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  const menu=page.locator('#paMobileMenu'),open=()=>page.locator('#paMobileNav').getByRole('button',{name:'Menu'}).click();
  await open();await expect(menu.locator('.pa-menu-section').first()).toContainText('Rotina pedagógica');
  await menu.getByRole('button',{name:'Planejamento letivo',exact:true}).click();
  await expect(page.locator('#rpLetivo')).toBeVisible();await page.locator('#rpLetVoltar').click();
  await expect(page.locator('#dashSaudacao')).toHaveText('Minha rotina');
  await page.locator('#redeprofAmbientes').getByRole('button',{name:'IA e criação',exact:true}).click();
  await expect(page.locator('#rpPipaInicio')).toBeVisible(); await expect(page.locator('.pa-quick')).toBeHidden();
  await open();await expect(menu.locator('.pa-menu-section').first()).toContainText('Estúdio de criação');
  await expect(menu.getByRole('button',{name:'Minhas turmas',exact:true})).toBeVisible();
  await menu.getByRole('button',{name:'Central de criação',exact:true}).click();
  const studio=page.locator('#rpCriacao');await expect(studio).toBeVisible();
  for(const [i,n] of [[0,4],[1,2],[2,3]])await expect(studio.locator('.rp-studio-group').nth(i).getByRole('button')).toHaveCount(n);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await studio.getByRole('button',{name:'← Início',exact:true}).click();
  await expect(page.locator('#rpPipaInicioTitulo')).toBeVisible();
  await page.setViewportSize({width:1280,height:800});
  await expect(page.locator('#rpQuickWorkspace')).toHaveText('Criar');
  await page.locator('#rpQuickWorkspace').click();await expect(studio).toBeVisible();
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});
test('Quick review validates essentials, reuses class context and preserves personalization',async({browser})=>{
 const auth="export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}";
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base);await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>{persistirTurmas([{id:'qa-quick-g',serie:'2º ano - Ensino Médio',letra:'G',disciplina:'Educação Física',turno:'Manhã'}]);atualizarVinculos();novoPlano();});
  const next=page.locator('#rpRevisarDireto'),steps=page.locator('#passosUX'),summary=page.locator('#resumoUX');
  await next.click();await expect(page.locator('#conteudo')).toBeFocused();await expect(steps.getByRole('button',{name:'Dados'})).toHaveAttribute('aria-current','step');
  await page.locator('#conteudo').fill('Jogos cooperativos fictícios');
  await page.locator('#turmaVinculo').selectOption('qa-quick-g');
  await expect(page.locator('#disciplina')).toHaveValue('Educação Física');await expect(page.locator('#serie')).toHaveValue('2º ano - Ensino Médio');
  await expect(page.locator('#rpContextoCampos')).not.toHaveAttribute('open','');
  await expect(page.locator('#rpContextoResumo')).toContainText('Educação Física');
  await page.locator('#rpContextoCampos > summary').click();
  await expect(page.locator('#disciplina')).toBeVisible();
  await page.locator('#rpContextoCampos > summary').click();
  await page.locator('#duracao').fill('45');await expect(page.locator('#rpCriacaoPadraoTexto')).toContainText('45 min');
  await next.click();await expect(summary).toBeVisible();await expect(summary).toContainText('Jogos cooperativos fictícios');await expect(summary).toContainText('45 min');
  await page.locator('#uxAnterior').click();await page.locator('#tipo').selectOption('Prática');await page.locator('#observacoes').fill('Atividade coletiva');
  await page.locator('#uxProximo').click();await expect(summary).toContainText('Prática');
  await page.locator('#uxWizardNav').getByRole('button',{name:'Gerar plano demonstrativo',exact:true}).click();await expect(page.locator('#painelResultado')).toBeVisible();await expect(page.locator('#resultado')).toContainText('Atividade coletiva');
  await page.evaluate(()=>abrirAvaliacao());
  await expect(page.locator('#rpCriacaoPadraoTexto')).toContainText('5 objetivas · 2 discursivas');
  await page.locator('#conteudo').fill('Frações fictícias');await page.locator('#disciplina').selectOption('Matemática');await page.locator('#serie').selectOption('6º ano - Fundamental');
  await next.click();await expect(summary).toContainText('5 objetivas · 2 discursivas');await expect(page.locator('#gerarIA')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});
test('Pipa offers review of unconfirmed current-period topic, scoped to the chosen class',async({browser})=>{
 const auth="export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}";
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base);await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>{
   persistirTurmas([{id:'qa-pipa-a',serie:'2º ano - Ensino Médio',letra:'A',disciplina:'Educação Física',turno:'Manhã'},{id:'qa-pipa-b',serie:'2º ano - Ensino Médio',letra:'B',disciplina:'Educação Física',turno:'Manhã'}]);
   const api=RedeProfLetivo,store=api.open(localStorage,RedeProfDados.current().scope),year=Number(dataLocal(new Date()).slice(0,4));
   for(const [id,topic] of [['qa-pipa-a','Jogos cooperativos'],['qa-pipa-b','Danças']]){
    const r=api.setRange(api.blank(year,id,id),'1',year+'-01-01',year+'-12-31');r.bimestres['1'].conteudos=topic;
    store.save(store.read(),r);
   }
   abrirAssistenteProfessor();
  });
  const pipa=page.locator('#assistenteProfessor'),card=pipa.locator('#rpPipaContextual');
  await expect(card).toBeVisible();await expect(card).toContainText('Jogos cooperativos');
  await pipa.locator('#rpPipaFoco > summary').click();await pipa.locator('#rpPipaFocoTurma').selectOption('qa-pipa-b');
  await expect(card).toContainText('Danças');await expect(card).not.toContainText('Jogos cooperativos');
  await card.getByRole('button').click();const msg=pipa.locator('#assistenteConversa li.pa-chat-assistant').last();
  await expect(msg).toContainText('sem confirmação de trabalho');await expect(msg).toContainText('não significa que ainda não foi ministrado');
  await expect(card).toBeHidden();await msg.getByRole('button',{name:'Abrir planejamento do bimestre'}).click();
  await expect(page.locator('#rpLetivo')).toBeVisible();await expect(page.locator('#rpLetTurma')).toHaveValue('qa-pipa-b');
  await expect(page.locator('#rpLetPeriodo')).toHaveValue('1');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});
test('Pipa reviews diary topics with local class context and drafts assessments only on request',async({browser})=>{
 const auth="export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}";
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base);await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.evaluate(()=>{
   const data=dataLocal(new Date());
   persistirTurmas([{id:'qa-diario-a',serie:'2º ano - Ensino Médio',letra:'A',disciplina:'Educação Física',turno:'Manhã',diarioRP:[{id:'a1',data,conteudo:'Jogos cooperativos',obs:'PRIVADO_TESTE'}]},{id:'qa-diario-b',serie:'2º ano - Ensino Médio',letra:'B',disciplina:'Educação Física',turno:'Manhã',diarioRP:[{id:'b1',data,conteudo:'Danças'}]}]);
   abrirAssistenteProfessor();
  });
  const pipa=page.locator('#assistenteProfessor');
  await pipa.locator('#rpPipaFoco > summary').click();await pipa.locator('#rpPipaFocoTurma').selectOption('qa-diario-a');
  await pipa.getByRole('button',{name:'Acompanhar aprendizagem',exact:true}).click();
  const msg=pipa.locator('#assistenteConversa li.pa-chat-assistant').last();
  await expect(msg).toContainText('Jogos cooperativos');await expect(msg).not.toContainText('Danças');await expect(msg).not.toContainText('PRIVADO_TESTE');await expect(msg).toContainText('não comprova aprendizagem');
  await msg.getByRole('button',{name:'Preparar avaliação formativa: Jogos cooperativos'}).click();
  await expect(page.locator('#planejamento')).toBeVisible();await expect(page.locator('#modo')).toHaveValue('avaliacao');await expect(page.locator('#conteudo')).toHaveValue('Jogos cooperativos');await expect(page.locator('#turmaVinculo')).toHaveValue('qa-diario-a');
  await expect(page.locator('#gerarIA')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('IA home starts a conversation directly and preserves the management dashboard',async({browser})=>{
 const auth="export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}";
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base);await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  const home=page.locator('#rpPipaInicio'),hero=page.locator('#dashboard .premium-welcome'),field=home.locator('textarea'),send=home.locator('#rpPipaInicioEnviar');
  const mode=(nome)=>page.locator('#redeprofAmbientes').getByRole('button',{name:nome,exact:true});
  await expect(hero).toBeVisible();await expect(home).toBeHidden();await mode('IA e criação').click();
  await expect(home).toBeVisible();await expect(hero).toBeHidden();await expect(page.locator('#rpPersonalizarInicio')).toBeHidden();
  await expect(send).toBeDisabled();
  await home.getByRole('button',{name:'Planejar uma aula',exact:true}).click();await expect(field).toHaveValue('Quero criar um plano de aula');await expect(page.locator('#assistenteProfessor')).toBeHidden();
  await send.click();await expect(page.locator('#assistenteProfessor')).toBeVisible();await expect(page.locator('#assistenteConversa')).toContainText('Quero criar um plano de aula');await expect(page.locator('#assistenteConversa')).toContainText('Qual é o conteúdo da aula?');
  await page.locator('#paMobileNav').getByRole('button',{name:'Início',exact:true}).click();await expect(field).toHaveValue('');
  await field.fill('Texto fictício não enviado');await page.evaluate(()=>window.dispatchEvent(new Event('pa-local-account-change')));await expect(field).toHaveValue('');
  await mode('Gestão').click();await expect(home).toBeHidden();await expect(hero).toBeVisible();await expect(page.locator('#rpPersonalizarInicio')).toBeVisible();
  await mode('IA e criação').click();await expect(home).toBeVisible();
  for(const width of [320,360,768,1280]){await page.setViewportSize({width,height:780});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

test('Pipa accepts a complete natural lesson request from the new IA home without asking twice',async({browser})=>{
 const auth="export async function prepareAuth(){return {subscribe(fn){fn(null)},synchronizationEnabled(){return false}}}";
 const {server,base}=await serveBeta(file=>file==='firebase/auth.js'?auth:undefined);
 const context=await browser.newContext({viewport:{width:360,height:780},serviceWorkers:'block'});
 try{
  const page=await context.newPage();await page.goto(base);await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rp-session-loading'));
  await page.locator('#redeprofAmbientes').getByRole('button',{name:'IA e criação',exact:true}).click();
  const home=page.locator('#rpPipaInicio');await home.getByRole('button',{name:'Planejar uma aula',exact:true}).click();
  await home.locator('#rpPipaInicioEnviar').click();
  const pipa=page.locator('#assistenteProfessor'),ultima=()=>pipa.locator('#assistenteConversa li.pa-chat-assistant').last();
  await expect(ultima()).toContainText('Qual é o conteúdo da aula?');
  await pipa.locator('#assistenteMensagem').fill('Jogos cooperativos, Educação Física, 2º ano do Ensino Médio, 50 minutos');
  await pipa.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(ultima()).toContainText('Jogos cooperativos · Educação Física · 2º ano - Ensino Médio · 50 minutos');
  await expect(ultima()).not.toContainText('Qual é o componente curricular');
  await ultima().getByRole('button',{name:'Abrir rascunho',exact:true}).click();
  await expect(page.locator('#conteudo')).toHaveValue('Jogos cooperativos');
  await expect(page.locator('#disciplina')).toHaveValue('Educação Física');
  await expect(page.locator('#serie')).toHaveValue('2º ano - Ensino Médio');
  await expect(page.locator('#duracao')).toHaveValue('50');
 }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
});

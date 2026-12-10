const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, expect } = require('playwright/test');

const folder = path.resolve('teste-3.1');
const previous = '56ab4fb8f3f0b112b269663c701c6b2aa88c5ffe';
const legacy = new Map(['index.html', 'sw.js'].map(file => [
  file, execFileSync('git', ['show', previous + ':teste-3.1/' + file]),
]));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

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

test('Beta update keeps a saved plan and replaces only its old cache', async ({ browser }) => {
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
      return registration?.active?.state === 'activated' && !registration.waiting &&
        !(await caches.has('planejaaula-beta31-offline-v23'));
    }, base);
    await newPage.goto(base, { waitUntil: 'domcontentloaded' });
    await newPage.waitForFunction(() => navigator.serviceWorker.controller);
    const release = JSON.parse(fs.readFileSync(path.join(folder, 'release.json'), 'utf8'));
    assert.equal(await newPage.locator('.version').textContent(), 'TESTE ISOLADO · BETA ' + release.version);
    assert.deepEqual(await newPage.evaluate(() => biblioteca.find(item => item.id === 'qa-upgrade')), plan);
    const keys = await newPage.evaluate(() => caches.keys());
    assert(keys.includes('planejaaula-beta31-offline-build-' + release.version));
    assert(keys.includes('qa-unrelated-cache'));
    assert(!keys.includes('planejaaula-beta31-offline-v23'));
    await context.setOffline(true);
    await newPage.reload({ waitUntil: 'domcontentloaded' });
    assert.deepEqual(await newPage.evaluate(() => biblioteca.find(item => item.id === 'qa-upgrade')), plan);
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
          listener(null);
          window.addEventListener('qa-auth', event => listener(event.detail));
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
      conteudo: 'Atletismo', tipo: 'discursiva', origem: 'manual',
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

    const switchAccount = uid => page.evaluate(value => {
      window.dispatchEvent(new CustomEvent('qa-auth', { detail: { uid: value, displayName: value } }));
    }, uid);
    await switchAccount('qa-account-a');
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
    const bank = page.locator('[data-questions]');
    const copied = bank.getByText(question.enunciado, { exact: false });
    await expect(copied).toHaveCount(1);
    await bank.getByLabel('Origem').selectOption('ia');
    await expect(copied).toHaveCount(0);
    await bank.getByLabel('Origem').selectOption('manual');
    await expect(copied).toHaveCount(1);
    await switchAccount('qa-account-b');
    await expect(copied).toHaveCount(0);
    await switchAccount('qa-account-a');
    await expect(copied).toHaveCount(1);
    await page.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(page.getByRole('heading', { name: question.enunciado })).toBeVisible();
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
});

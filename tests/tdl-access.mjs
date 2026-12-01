import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
const base = process.env.PORTAL_URL || 'http://127.0.0.1:3193';
const server = process.env.PORTAL_URL ? null : spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3193'], { windowsHide: true, stdio: 'inherit' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server?.exitCode != null) throw new Error('Portal exited before tests.');
    ready = await fetch(base, { signal: AbortSignal.timeout(1000) }).then(r => r.ok).catch(() => false);
    if (ready) break; await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error('Build the portal before running this test.');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const role of ['ADMIN', 'CLERK']) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const user = { id: role.toLowerCase(), name: 'TDL Test Staff', role, email: 'staff@example.test', defaultSiteId: 'a', authorizedSiteIds: ['a'] };
    const state = { fail: false, imports: 0, previews: 0, holdNextRead: false };
    let releaseRead;
    await page.route('**/api/v1/**', async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname.replace('/api/v1', '');
      let json = [];
      if (path === '/auth/me') json = user;
      else if (path === '/sites') json = [{ id: 'a', name: 'Site A', isActive: true }, { id: 'b', name: 'Site B', isActive: true }];
      else if (path.endsWith('/preview')) {
        expect(req.headers()['content-type']).toContain('multipart/form-data; boundary=');
        expect(req.postDataBuffer().toString()).toContain('example.csv'); state.previews++;
        json = { kind: 'history', count: 3, departments: [{ name: 'Kia', count: 2, siteId: 'a' }, { name: 'Used', count: 1, siteId: '' }], sites: [{ id: 'a', name: 'Site A' }] };
      } else if (path.endsWith('/import')) {
        expect(req.postDataBuffer().toString()).toContain('{"Kia":"a","Used":""}'); state.imports++; json = { count: 3, unmapped: 1 };
      } else if (path.startsWith('/tdl/')) {
        if (state.holdNextRead) {
          state.holdNextRead = false;
          await new Promise(resolve => { releaseRead = resolve; });
        }
        if (state.fail) return route.fulfill({ status: 503, json: { message: 'TDL temporarily unavailable' } });
        const requested = url.searchParams.get('siteId');
        if (role !== 'ADMIN' && requested !== 'all' && !user.authorizedSiteIds.includes(requested)) return route.fulfill({ status: 403, json: { message: 'This record is outside your assigned sites.' } });
        const sites = (role === 'ADMIN' ? ['a', 'b'] : user.authorizedSiteIds).filter(id => requested === 'all' || requested === id);
        json = { kind: 'history', columns: ['rego', 'customer_name'], total: sites.length, page: 1, pages: 1, sourceAsOf: '2026-12-01', sourceTotal: 3, unmapped: 1,
          items: sites.map(id => ({ id, siteId: id, data: { rego: `REGO-${id}`, customer_name: `Customer ${id.toUpperCase()}` } })) };
      } else if (path.endsWith('/kpis')) json = { totalCars: 0, available: 0, outNow: 0, dueSoon: 0, overdue: 0 };
      await route.fulfill({ json });
    });
    await page.addInitScript(user => { localStorage.setItem('booran_user', JSON.stringify(user)); localStorage.setItem('booran_auth_token', 'session_v1.tdl-test-session'); }, user);
    await page.goto(base + '/loaners');
    await page.getByRole('button', { name: 'Show TDL loan records' }).click();
    await expect(page.getByText('Customer A', { exact: true })).toBeVisible();
    await expect(page.getByText('Customer B', { exact: true })).toHaveCount(role === 'ADMIN' ? 1 : 0);
    await page.getByLabel('TDL dataset').selectOption('bookings');
    await expect(page.getByText('Customer A', { exact: true })).toBeVisible();
    if (role === 'ADMIN') {
      await expect(page.getByRole('option', { name: 'Site B', exact: true }).first()).toHaveCount(1);
      await page.getByLabel('TDL dataset').selectOption('history');
      await page.getByText('Import or replace this dataset', { exact: true }).click();
      await page.getByLabel('TDL CSV file').setInputFiles({ name: 'example.csv', mimeType: 'text/csv', buffer: Buffer.from('synthetic fixture only') });
      await page.getByRole('button', { name: 'Preview CSV', exact: true }).click();
      await expect(page.getByText('3 source records', { exact: true })).toBeVisible();
      await expect(page.getByLabel('Site for Used')).toHaveValue('');
      await page.getByRole('button', { name: 'Import verified dataset', exact: true }).click();
      await expect(page.getByText('Imported 3 records. 1 unmapped records are admin-only.')).toBeVisible();
      await expect(page.getByLabel('TDL CSV file')).toHaveValue('');
      expect(state.previews).toBe(1); expect(state.imports).toBe(1);
    } else await expect(page.getByText('Import or replace this dataset', { exact: true })).toHaveCount(0);
    state.fail = true; await page.getByRole('button', { name: 'Refresh records', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'TDL temporarily unavailable' })).toBeVisible();
    await expect(page.getByText('Customer A', { exact: true })).toHaveCount(0);
    state.fail = false; await page.getByRole('button', { name: 'Retry records', exact: true }).click();
    await expect(page.getByText('Customer A', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Hide TDL loan records' }).click();
    state.holdNextRead = true;
    await page.getByRole('button', { name: 'Show TDL loan records' }).click();
    await expect(page.getByText('Loading TDL records…', { exact: true })).toBeVisible();
    await expect(page.getByText('Customer A', { exact: true })).toHaveCount(0);
    await expect.poll(() => typeof releaseRead).toBe('function');
    releaseRead(); releaseRead = undefined;
    await expect(page.getByText('Customer A', { exact: true })).toBeVisible();
    if (role === 'CLERK') {
      user.authorizedSiteIds = ['b'];
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(page.getByText('Customer A', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('alert').filter({ hasText: 'outside your assigned sites' })).toBeVisible();
      await page.reload();
      await page.getByRole('button', { name: 'Show TDL loan records' }).click();
      await expect(page.getByText('Customer B', { exact: true })).toBeVisible();
      await expect(page.getByText('Customer A', { exact: true })).toHaveCount(0);
    }
    expect(errors).toEqual([]);
    console.log(`PASS ${role}: TDL site scope, dataset switch, imports, failure and retry`);
    await context.close();
  }
} finally { await browser?.close(); server?.kill(); }

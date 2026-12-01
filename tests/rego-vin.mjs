import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

// Isolated browser checks; all API requests are intercepted. No provider calls.
const url = 'http://127.0.0.1:3189';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3189'], { windowsHide: true, stdio: 'inherit' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode != null) throw new Error('Build the portal first.');
    ready = await fetch(url).then(response => response.ok).catch(() => false);
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error('Portal server did not start.');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const user = { id: 'rego-tech', name: 'Rego Technician', role: 'TECHNICIAN', defaultSiteId: 'rego-site', authorizedSiteIds: ['rego-site'] };
  const calls = []; let vinCalls = 0, failure = false, mismatch = false, invalidVin = false, hold = false, release;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    let json = [];
    if (path === '/auth/me') json = user;
    else if (path === '/sites') json = [{ id: 'rego-site', name: 'Rego Workshop', isActive: true, authorizedBrandIds: ['brand_kia'] }];
    else if (path === '/brands') json = [{ id: 'brand_kia', name: 'Kia' }];
    else if (path === '/vehicle/decode-vin') vinCalls++;
    else if (path === '/vehicle/decode-rego') {
      const body = route.request().postDataJSON(); calls.push(body);
      expect(route.request().headers().authorization).toBe('Bearer session_v1.rego-test');
      if (hold) await new Promise(resolve => { release = resolve; });
      if (failure) return route.fulfill({ status: 503, json: { message: 'Provider unavailable. Please retry.' } });
      json = { ...body, rego: mismatch ? 'OTHER' : body.rego, vin: invalidVin ? 'INVALID' : '1HGCM82633A004352', make: 'Honda', model: 'Accord', year: 2003, provider: 'InfoAgent NEVDIS', requiresManualConfirm: false };
    }
    try { await route.fulfill({ json }); } catch { /* Request deliberately cancelled. */ }
  });
  await page.addInitScript(user => {
    if (!localStorage.getItem('booran_user')) localStorage.setItem('booran_user', JSON.stringify(user)); localStorage.setItem('booran_auth_token', 'session_v1.rego-test');
  }, user);
  await page.goto(`${url}/cases/new`);
  await expect(page.getByRole('button', { name: 'Look Up Rego', exact: true })).toBeDisabled();
  await page.getByLabel('Australian Rego').fill('abc-123'); await page.getByLabel('Registration state').selectOption('VIC');
  await page.getByRole('button', { name: 'Look Up Rego', exact: true }).click();
  await expect(page.getByLabel('Vehicle VIN', { exact: true })).toHaveValue('1HGCM82633A004352');
  await expect(page.getByPlaceholder('e.g. BYD')).toHaveValue('Honda');
  expect(calls).toEqual([{ rego: 'ABC123', state: 'VIC' }]); expect(vinCalls).toBe(0);
  console.log('PASS: Portal Rego populates VIN and details in one authenticated request without a second VIN lookup.');
  failure = true;
  await page.getByLabel('Australian Rego').fill('NEW123');
  await expect(page.getByLabel('Vehicle VIN', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Look Up Rego', exact: true }).click();
  await expect(page.locator('p[role="alert"]')).toContainText('Provider unavailable');
  failure = false;
  await page.getByRole('button', { name: 'Retry Rego Lookup', exact: true }).click();
  await expect(page.getByLabel('Vehicle VIN', { exact: true })).toHaveValue('1HGCM82633A004352');
  expect(calls).toHaveLength(3);
  console.log('PASS: Failed requests are retryable and changing Rego clears the previous looked-up vehicle.');
  hold = true;
  await page.getByLabel('Australian Rego').fill('SLOW123');
  await page.getByRole('button', { name: 'Look Up Rego', exact: true }).click();
  await expect.poll(() => calls.length).toBe(4);
  await expect(page.getByRole('button', { name: 'Looking up…', exact: true })).toBeDisabled();
  await page.getByLabel('Australian Rego').fill('OTHER123'); release();
  await expect(page.getByLabel('Vehicle VIN', { exact: true })).toHaveValue('');
  console.log('PASS: Loading prevents duplicate clicks and stale responses cannot overwrite a changed Rego.');
  await page.clock.install();
  await page.getByRole('button', { name: 'Look Up Rego', exact: true }).click();
  await expect.poll(() => calls.length).toBe(5);
  await page.clock.fastForward(12001);
  await expect(page.locator('p[role="alert"]')).toContainText('timed out');
  await expect(page.getByRole('button', { name: 'Retry Rego Lookup', exact: true })).toBeEnabled(); release();
  console.log('PASS: Deadline ends the loading state and offers retry.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  mkdirSync('.tmp', { recursive: true });
  await page.screenshot({ path: '.tmp/rego-vin-portal.png' });
  expect(errors).toEqual([]);
  hold = false;
  mismatch = true;
  await page.getByLabel('Australian Rego').fill('ABC123');
  await page.getByRole('button', { name: 'Look Up Rego', exact: true }).click();
  await expect(page.locator('p[role="alert"]')).toContainText('does not match');
  await expect(page.getByLabel('Vehicle VIN', { exact: true })).toHaveValue('');
  mismatch = false; invalidVin = true;
  await page.getByRole('button', { name: 'Retry Rego Lookup', exact: true }).click();
  await expect(page.locator('p[role="alert"]')).toContainText('No valid VIN');
  await expect(page.getByLabel('Vehicle VIN', { exact: true })).toHaveValue('');
  invalidVin = false;
  await page.getByRole('button', { name: 'Retry Rego Lookup', exact: true }).click();
  await expect(page.getByLabel('Vehicle VIN', { exact: true })).toHaveValue('1HGCM82633A004352');
  await page.getByLabel('Registration state').selectOption('NSW');
  await expect(page.getByLabel('Vehicle VIN', { exact: true })).toHaveValue('');
  await expect(page.getByPlaceholder('e.g. BYD')).toHaveValue('');
  console.log('PASS: Mismatched registrations and invalid VINs are rejected; changing state clears the previously matched vehicle.');
  user.role = 'CLERK';
  await page.evaluate(() => {
    const user = JSON.parse(localStorage.getItem('booran_user')); user.role = 'CLERK'; localStorage.setItem('booran_user', JSON.stringify(user));
  });
  await page.goto(`${url}/cases`);
  await page.getByText('Find VIN from Rego', { exact: true }).click();
  await page.getByLabel('Australian Rego').fill('ABC123'); await page.getByLabel('Registration state').selectOption('VIC');
  await page.getByRole('button', { name: 'Look Up Rego', exact: true }).click();
  await expect(page.getByLabel('Lookup VIN', { exact: true })).toHaveValue('1HGCM82633A004352');
  console.log('PASS: Warranty clerks can look up Rego from the portal review queue without technician ticket-creation privileges.');
  await context.close();
} finally { await browser?.close(); server.kill(); }

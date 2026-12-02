import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

// Isolated browser checks; all API requests are intercepted. No provider calls.
const url = 'http://127.0.0.1:3191';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3191'], { windowsHide: true, stdio: 'inherit' });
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
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const sites = ['a', 'b', 'c'].map(id => ({ id: 'site-' + id, name: 'Site ' + id.toUpperCase(), isActive: true, authorizedBrandIds: [], location: id, roPrefix: id }));
  let user = { id: 'site-clerk', name: 'Site Clerk', email: 'clerk@example.test', role: 'CLERK', defaultSiteId: 'site-a', authorizedSiteIds: ['site-a', 'site-b'] };
  let editedUser = { id: 'tech', name: 'Site Technician', email: 'tech@example.test', role: 'TECHNICIAN', defaultSiteId: 'site-a', authorizedSiteIds: ['site-a', 'site-b'] };
  const hoists = sites.map((site, i) => ({ id: 'hoist-' + site.id, siteId: site.id, name: 'Bay ' + site.name, facility: ['southland', 'dandenong_gwm', 'frankston_chery'][i], facilityName: 'Workshop', hoistNumber: i + 1, status: 'OPERATIONAL', capacityKg: 3000, type: 'Two post', isActive: true }));
  const calls = []; let saved;
  await page.route('**/api/v1/**', async route => {
    const request = route.request(); const parsed = new URL(request.url()); const path = parsed.pathname.replace('/api/v1', '');
    calls.push({ path, siteId: parsed.searchParams.get('siteId'), method: request.method() });
    expect(request.headers().authorization).toBe('Bearer session_v1.site-test');
    const allowed = user.role === 'ADMIN' ? sites : sites.filter(site => user.authorizedSiteIds.includes(site.id));
    const visible = hoists.filter(hoist => allowed.some(site => site.id === hoist.siteId) && (!parsed.searchParams.has('siteId') || hoist.siteId === parsed.searchParams.get('siteId')));
    let json = [];
    if (path === '/auth/me') json = user;
    else if (path === '/sites') json = sites; // Exercise client filtering with an overbroad directory response.
    else if (path === '/hoists') json = visible;
    else if (path === '/hoists/summary') json = { totalHoists: visible.length, pendingToday: visible.length, inspectedToday: 0, operational: visible.length, faultIdentified: 0, outOfService: 0, todayDate: '2026-12-01' };
    else if (path === '/auth/users') json = [editedUser];
    else if (path === '/auth/users/tech' && request.method() === 'PATCH') { saved = request.postDataJSON(); editedUser = { ...editedUser, ...saved, defaultSiteId: saved.siteId || '' }; json = editedUser; }
    await route.fulfill({ json });
  });
  await page.addInitScript(user => {
    localStorage.setItem('booran_user', JSON.stringify(user)); localStorage.setItem('booran_auth_token', 'session_v1.site-test');
  }, user);
  await page.goto(`${url}/hoists`);
  await expect(page.getByRole('heading', { name: 'Bay Site A', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bay Site B', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bay Site C', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Frankston Chery', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Dandenong GWM', exact: true })).toBeVisible();
  expect(await page.getByLabel('Switch active rooftop').locator('option').allTextContents()).not.toContain('Site C');
  await page.getByLabel('Switch active rooftop').selectOption('site-a');
  await expect(page.getByRole('heading', { name: 'Bay Site B', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Bay Site A', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dandenong GWM', exact: true })).toHaveCount(0);
  expect(calls.some(call => call.path === '/hoists/summary' && call.siteId === 'site-a')).toBe(true);
  console.log('PASS: Clerk sees assigned hoists only; active site scopes both bays and totals.');
  await page.evaluate(() => { localStorage.setItem('booran_active_site_site-clerk', 'site-c'); localStorage.setItem('booran_user', JSON.stringify({ id: 'site-clerk', role: 'ADMIN', authorizedSiteIds: ['site-c'] })); });
  await page.reload();
  await expect(page.getByLabel('Switch active rooftop')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bay Site C', exact: true })).toHaveCount(0);
  expect(calls.some(call => call.path === '/hoists' && call.siteId === 'site-c')).toBe(false);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('booran_user')).role)).toBe('CLERK');
  console.log('PASS: Forged stored role and unauthorized saved site selection are discarded.');
  await page.goto(`${url}/cases`);
  const caseRooftops = page.getByLabel('Filter cases by rooftop').locator('option');
  await expect(caseRooftops).toHaveText(['All Assigned Sites', 'Site A', 'Site B']);
  await page.goto(`${url}/hoists`);
  await expect(page.getByRole('heading', { name: 'Bay Site A', exact: true })).toBeVisible();
  user = { ...user, authorizedSiteIds: [] }; // Deliberately retain the stale default.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: 'Bay Site A', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Switch active rooftop')).toHaveCount(0);
  user = { ...user, role: 'ADMIN' };
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bay Site C', exact: true })).toBeVisible();
  console.log('PASS: Administrators retain access across all sites.');
  await page.goto(`${url}/users`);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.locator('[aria-labelledby="user-access-title"]');
  await expect(form).toBeVisible();
  await form.getByRole('checkbox').nth(0).uncheck();
  await form.getByRole('checkbox').nth(1).uncheck();
  await form.getByRole('button', { name: /Save|Update/ }).click();
  await expect.poll(() => saved).toMatchObject({ authorizedSiteIds: [], siteId: '' });
  console.log('PASS: Admin can revoke every site assignment without silently restoring the default site.');
  expect(errors).toEqual([]);
  await context.close();
} finally { await browser?.close(); server.kill(); }

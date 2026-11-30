import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

// Run after building the portal, or set PORTAL_URL to a local running portal.
const portalUrl = process.env.PORTAL_URL || 'http://127.0.0.1:3188';
const server = process.env.PORTAL_URL ? null : spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3188'], { windowsHide: true, stdio: 'inherit' });
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server?.exitCode != null) throw new Error('Portal server exited. Build the portal first.');
    ready = await fetch(portalUrl, { signal: AbortSignal.timeout(1000) }).then(response => response.ok).catch(() => false);
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error('Portal did not become ready.');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const powertrain of ['ICE', 'EV']) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 1000 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const user = { id: 'clerk', name: 'Evidence Clerk', role: 'CLERK', authorizedSiteIds: ['site-test'], defaultSiteId: 'site-test' };
    let warrantyCase = { id: 'CASE-EVIDENCE-1234', siteId: 'site-test', siteName: 'Kia Workshop', brandId: 'brand_kia', brandName: 'Kia', brandPackId: 'common', brandPackVersion: 1, powertrain, vin: 'KNA00000000000001', odometer: 12345, make: 'Kia', model: 'Test Vehicle', year: 2026, roNumber: 'RO123', status: 'Uploading', technicianId: 'tech', technicianName: 'Test Technician', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), concernTitle: 'Visual defect', concernType: 'VISUAL', submissionType: 'PWA', repairStage: 'Pre-repair only', evidenceItems: [], voiceNotes: [], flagHistory: [] };
    const uploads = [];
    const rules = [{ ruleKey: 'technical_hotline_pdf', name: 'Technical Hotline PDF', mediaType: 'document' }, { ruleKey: 'causal_part_number', name: 'Causal Part Number', mediaType: 'text' }];
    await page.route('**/api/v1/**', async route => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname.replace('/api/v1', '');
      let json = [];
      if (pathname === '/auth/me') json = user;
      else if (pathname.endsWith('/evidence-requirements')) {
        const missingRules = rules.filter(rule => rule.ruleKey === 'causal_part_number' ? !warrantyCase.causalPartNumber : !uploads.length);
        json = { requiredRules: rules, missingRules, totalMandatory: rules.length, completedMandatory: rules.length - missingRules.length };
      } else if (pathname.endsWith('/evidence/upload')) {
        uploads.push(request.postDataBuffer().toString());
        json = warrantyCase;
      } else if (pathname === `/warranty-cases/${warrantyCase.id}`) {
        if (request.method() === 'PATCH') warrantyCase = { ...warrantyCase, ...request.postDataJSON() };
        json = warrantyCase;
      }
      await route.fulfill({ json });
    });
    await page.addInitScript(user => {
      localStorage.setItem('booran_user', JSON.stringify(user));
      localStorage.setItem('booran_auth_token', 'session_v1.evidence-test');
    }, user);
    await page.goto(`${portalUrl}/cases/${warrantyCase.id}`);
    const section = page.locator('section').filter({ hasText: 'Required Warranty Evidence' });
    await expect(section.getByText('Missing: Technical Hotline PDF', { exact: true })).toBeVisible();
    await section.getByLabel('Causal Part Number').fill('KIA-OEM-123');
    await section.getByLabel('Submission Type').selectOption('CLAIM');
    await section.getByText('Save Evidence Details', { exact: true }).click();
    await expect(section.getByText('Complete: Causal Part Number', { exact: true })).toBeVisible();
    expect(warrantyCase).toMatchObject({ submissionType: 'CLAIM', causalPartNumber: 'KIA-OEM-123' });
    if (powertrain === 'ICE') {
      await section.getByRole('button', { name: 'Attach PDF' }).click();
      await page.locator('input[type=file][accept="application/pdf,.pdf"]').setInputFiles({ name: 'hotline.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nScanned repair order\n%%EOF') });
      await expect(page.getByText('PDF: hotline.pdf', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Save Evidence to Case' }).click();
      await expect(section.getByText('Complete: Technical Hotline PDF', { exact: true })).toBeVisible();
      expect(uploads[0]).toContain('technical_hotline_pdf');
      expect(uploads[0]).toContain('%PDF-1.7');
      mkdirSync('.tmp', { recursive: true });
      await section.screenshot({ path: '.tmp/clerk-evidence-requirements.png' });
    } else {
      await expect(section.getByText('Kia EV: the technician must provide the Hotline PDF because access is restricted.', { exact: true })).toBeVisible();
      await expect(section.getByRole('button', { name: 'Attach PDF' })).toHaveCount(0);
      expect(uploads).toHaveLength(0);
    }
    expect(errors).toEqual([]);
    console.log(`PASS: Kia ${powertrain} clerk evidence details and Hotline PDF permissions.`);
    await context.close();
  }
  const newContext = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await newContext.newPage();
  const tech = { id: 'tech', name: 'Test Technician', role: 'TECHNICIAN', authorizedSiteIds: ['test-site'], defaultSiteId: 'test-site' };
  let releasePwa;
  const holdPwa = new Promise(resolve => { releasePwa = resolve; });
  let pwaPending = false, pwaReturned = false, claimReturned = false;
  await page.route('**/api/v1/**', async route => {
    const pathname = new URL(route.request().url()).pathname.replace('/api/v1', '');
    let json = [];
    if (pathname === '/auth/me') json = tech;
    else if (pathname === '/sites') json = [{ id: 'test-site', name: 'Chery Workshop', isActive: true, authorizedBrandIds: ['brand_chery'] }];
    else if (pathname === '/brands') json = [{ id: 'brand_chery', name: 'Chery', isActive: true }];
    else if (pathname === '/brand-packs/evaluate-rules') {
      const dto = route.request().postDataJSON();
      if (dto.submissionType === 'PWA') { pwaPending = true; await holdPwa; }
      json = { mandatoryCount: 1, resolvedRules: [{ id: 'out', ruleKey: 'odometer_out_photo', name: 'Odometer Out', isMandatory: dto.submissionType !== 'PWA', mediaType: 'image' }] };
      await route.fulfill({ json });
      if (dto.submissionType === 'PWA') pwaReturned = true;
      else claimReturned = true;
      return;
    }
    await route.fulfill({ json });
  });
  await page.addInitScript(user => {
    localStorage.setItem('booran_user', JSON.stringify(user));
    localStorage.setItem('booran_auth_token', 'session_v1.evidence-test');
  }, tech);
  await page.goto(`${portalUrl}/cases/new`);
  await expect(page.getByLabel('Causal Part Number *')).toBeVisible();
  await expect(page.getByText('Odometer Out', { exact: true }).locator('../..')).toContainText('Required');
  await page.getByLabel('Submission Type').selectOption('PWA');
  await expect.poll(() => pwaPending).toBe(true);
  claimReturned = false;
  await page.getByLabel('Submission Type').selectOption('CLAIM');
  await expect.poll(() => claimReturned).toBe(true);
  releasePwa();
  await expect.poll(() => pwaReturned).toBe(true);
  await expect(page.getByText('Odometer Out', { exact: true }).locator('../..')).toContainText('Required');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  console.log('PASS: Chery new-ticket form ignores a delayed PWA checklist after switching to a claim.');
  await newContext.close();
} finally {
  await browser?.close();
  server?.kill();
}

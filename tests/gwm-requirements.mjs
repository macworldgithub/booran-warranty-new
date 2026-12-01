import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';

const url = 'http://127.0.0.1:3192';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3192'], { windowsHide: true, stdio: 'inherit' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode != null) throw new Error('Build the portal first.');
    ready = await fetch(url).then((response) => response.ok).catch(() => false);
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error('Portal server did not start.');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  const user = {
    id: 'tech-gwm',
    name: 'Linda Clarke',
    email: 'lindac@booranmotors.com.au',
    role: 'TECHNICIAN',
    defaultSiteId: 'site_dandenong_gwm',
    authorizedSiteIds: ['site_dandenong_gwm'],
  };
  let createdPayload = null;
  let uploadedVinPhoto = false;

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const parsed = new URL(request.url());
    const path = parsed.pathname.replace('/api/v1', '');
    let json = [];
    if (path === '/auth/me') json = user;
    else if (path === '/sites') json = [{ id: 'site_dandenong_gwm', name: 'Dandenong GWM', roPrefix: 'GWM-', location: 'Dandenong VIC', authorizedBrandIds: ['brand_gwm'], isActive: true }];
    else if (path === '/brands') json = [{ id: 'brand_gwm', name: 'GWM', code: 'GWM', seedChecklistReference: 'GWM Warranty Evidence Requirements', activeBrandPackId: 'brandpack_gwm_v1', isActive: true }];
    else if (path === '/brand-packs/evaluate-rules') {
      json = {
        brandPackId: 'brandpack_gwm_v1',
        brandPackVersion: 1,
        packName: 'GWM Warranty Evidence Requirements',
        resolvedRules: [
          { id: 'r1', ruleKey: 'front_vehicle_photo', name: 'Front', mediaType: 'image', isMandatory: true },
          { id: 'r2', ruleKey: 'engine_bay_photo', name: 'Engine', mediaType: 'image', isMandatory: true },
          { id: 'r3', ruleKey: 'passenger_side_photo', name: 'Left Side', mediaType: 'image', isMandatory: true },
          { id: 'r4', ruleKey: 'rear_vehicle_photo', name: 'Rear', mediaType: 'image', isMandatory: true },
          { id: 'r5', ruleKey: 'driver_side_photo', name: 'Right Side', mediaType: 'image', isMandatory: true },
          { id: 'r6', ruleKey: 'vin_photo', name: 'VIN Plate', mediaType: 'image', isMandatory: true },
          { id: 'r7', ruleKey: 'odometer_photo', name: 'Odometer & Cluster', mediaType: 'image', isMandatory: true },
          { id: 'r8', ruleKey: 'modifications_photo', name: 'Modifications', mediaType: 'image', isMandatory: false },
        ],
        mandatoryCount: 7,
        optionalCount: 1,
      };
    } else if (path === '/evidence-ai/analyze') {
      json = {
        id: 'ai-vin-1',
        model: 'gpt-4.1-mini',
        analyzedAt: '2026-12-01T00:00:00.000Z',
        original: { quality: 'Clear', view: 'VIN Plate', findings: '', vin: 'LGWFF6A50RH000001', odometer: '', notes: '' },
      };
    } else if (path === '/vehicle/decode-vin') {
      json = {
        vin: 'LGWFF6A50RH000001',
        make: 'GWM',
        model: 'Haval H6',
        year: 2025,
        powertrain: 'Hybrid',
        provider: 'InfoAgent',
        isValidCheckDigit: true,
        requiresManualConfirm: false,
      };
    } else if (path === '/warranty-cases' && request.method() === 'POST') {
      createdPayload = request.postDataJSON();
      json = { id: 'CASE-GWM-1', ...createdPayload };
    } else if (path === '/warranty-cases/CASE-GWM-1/evidence/upload') {
      uploadedVinPhoto = true;
      json = { id: 'CASE-GWM-1' };
    } else if (path === '/warranty-cases/CASE-GWM-1') {
      json = { id: 'CASE-GWM-1', status: 'Uploading', ...createdPayload };
    } else if (path === '/warranty-cases/CASE-GWM-1/evidence-requirements') {
      json = { requiredRules: [], missingRules: [], totalMandatory: 7, completedMandatory: 1 };
    }
    await route.fulfill({ json });
  });

  await page.addInitScript((u) => {
    localStorage.setItem('booran_user', JSON.stringify(u));
    localStorage.setItem('booran_auth_token', 'session_v1.gwm-test');
  }, user);

  await page.goto(`${url}/cases/new`);
  await expect(page.getByText('Find VIN from registration')).toBeVisible();

  // 1. State defaults to VIC, while still allowing state changes.
  const stateSelect = page.getByLabel('Registration state');
  await expect(stateSelect).toHaveValue('VIC');
  await stateSelect.selectOption('NSW');
  await expect(stateSelect).toHaveValue('NSW');
  await stateSelect.selectOption('VIC');

  // 2. Uploading VIN plate photo populates VIN, Year, Make & Model automatically via AI.
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: 'vin_plate.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('fake-jpeg-bytes'),
  });
  await expect(page.getByLabel('Vehicle VIN')).toHaveValue('LGWFF6A50RH000001');
  await expect(page.getByPlaceholder('e.g. BYD')).toHaveValue('GWM');
  await expect(page.getByPlaceholder('e.g. ATTO 3 Extended')).toHaveValue('Haval H6');
  await expect(page.getByPlaceholder('e.g. 2024')).toHaveValue('2025');
  console.log('PASS: VIN plate photo AI read populated VIN, Year, Make & Model; Rego lookup defaults to VIC.');

  // 3. All 10 consolidated fault categories are available.
  const expectedCategories = [
    'Engine / Performance',
    'Leaks / Fluids / Exhaust',
    'Transmission / Driveline / 4WD',
    'Brakes',
    'Steering / Suspension / Wheels & Tyres',
    'Body / Exterior / Interior',
    'Electrical / Battery / Charging',
    'A/C / Heating / Ventilation',
    'Safety / Security / Lighting',
    'Accessories / Controls / Other',
  ];
  const categorySelect = page.locator('label:has-text("Fault Category") + select');
  await expect(categorySelect.locator('option')).toHaveText(expectedCategories);
  await categorySelect.selectOption('Brakes');

  // 4. Three C's (Concern, Cause, Correction) are filled and submitted cleanly.
  await page.getByPlaceholder('e.g. CR-95260').fill('GWM-2001');
  await page.getByPlaceholder('e.g. 14250').fill('12500');
  await page.getByPlaceholder('Describe customer complaint & symptom...').fill('Brake pedal vibration at highway speed');
  await page.getByPlaceholder('Root cause identified during diagnosis...').fill('Front brake disc runout exceeds tolerance');
  await page.getByPlaceholder('Repair action and verification...').fill('Replaced front discs and pads, road tested OK');

  await page.getByRole('button', { name: /Create Ticket/i }).click();
  await expect(page).toHaveURL(/\/cases\/CASE-GWM-1/);

  expect(createdPayload.faultCategory).toBe('Brakes');
  expect(createdPayload.technicianNotes).toEqual({
    concern: 'Brake pedal vibration at highway speed',
    cause: 'Front brake disc runout exceeds tolerance',
    correction: 'Replaced front discs and pads, road tested OK',
  });
  expect(uploadedVinPhoto).toBe(true);
  expect(errors).toEqual([]);
  console.log('PASS: All 10 GWM fault categories, Three Cs technicianNotes, and VIN photo carry-over verified.');
} finally {
  await browser?.close();
  server.kill();
}

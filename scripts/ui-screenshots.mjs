import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.APP_URL || 'http://localhost:3000';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = path.resolve('docs/screenshots');
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const problems = [];

async function makePage(viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('console', (message) => {
    // 401 is the expected anonymous bootstrap probe before sign-in.
    if (message.type() === 'error' && !message.text().includes('401')) problems.push(`[console] ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`));
  page.on('requestfailed', (request) => problems.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText}`));
  return { context, page };
}

async function settle(page) {
  await page.waitForFunction(() => document.fonts?.status === 'loaded').catch(() => {});
  await page.waitForTimeout(450);
}

async function shot(page, name) {
  await settle(page);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
  console.log('shot', name);
}

async function openSignIn(page) {
  if (await page.locator('#authScreen').isVisible()) return;
  await page.waitForSelector('#homeScreen:not([hidden])');
  await page.locator('.home-signin').click();
  await page.waitForSelector('#authScreen:not([hidden])');
}

async function signIn(page, demoIndex = 0) {
  await openSignIn(page);
  await page.locator('.demo-account').nth(demoIndex).click();
  await page.locator('#loginSubmit').click();
  await page.waitForSelector('#app:not([hidden])', { timeout: 20000 });
  await page.waitForSelector('#view .page-title', { timeout: 20000 });
}

async function visit(page, route, name) {
  await page.locator(`.nav-item[data-route="${route}"]`).click();
  await page.waitForFunction((r) => location.hash === `#/${r}` && !!document.querySelector('#view .page-title'), route);
  await page.waitForSelector('#view .boot-state', { state: 'detached' }).catch(() => {});
  if (route === 'reports') await page.locator('#reportPanel .pie-svg .pie-slice').first().waitFor();
  await page.waitForTimeout(500);
  await shot(page, name);
}

// Desktop admin pass
{
  const { context, page } = await makePage({ width: 1440, height: 900 });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeScreen:not([hidden])');
  await page.waitForFunction(() => document.querySelector('[data-stat="rooms"]')?.textContent.trim() !== '—');
  await page.waitForTimeout(700);
  await shot(page, '24-home-desktop');
  await settle(page);
  await page.screenshot({ path: path.join(OUT, '24-home-desktop-full.png'), fullPage: true });
  console.log('shot 24-home-desktop-full');
  await openSignIn(page);
  await page.waitForTimeout(600);
  await shot(page, '01-login-desktop');

  await signIn(page, 0);
  await shot(page, '02-dashboard-admin');

  for (const [route, name] of [
    ['spaces', '03-spaces-admin'],
    ['bookings', '04-bookings-admin'],
    ['maintenance', '05-maintenance-admin'],
    ['equipment', '06-equipment-admin'],
    ['people', '07-people-admin'],
    ['reports', '08-reports-admin'],
    ['activity', '09-activity-admin'],
  ]) {
    await visit(page, route, name);
  }

  await context.close();
}

// Mobile admin pass
{
  const { context, page } = await makePage({ width: 390, height: 844 });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#homeScreen:not([hidden])');
  await page.waitForFunction(() => document.querySelector('[data-stat="rooms"]')?.textContent.trim() !== '—');
  await page.waitForTimeout(700);
  await shot(page, '25-home-mobile');
  await settle(page);
  await page.screenshot({ path: path.join(OUT, '25-home-mobile-full.png'), fullPage: true });
  console.log('shot 25-home-mobile-full');
  await openSignIn(page);
  await shot(page, '10-login-mobile');
  await signIn(page, 0);
  await shot(page, '11-dashboard-admin-mobile');

  // Open navigation drawer and capture it.
  await page.locator('#menuBtn').click();
  await page.waitForTimeout(350);
  await shot(page, '12-drawer-admin-mobile');
  await page.locator('#drawerScrim').click({ force: true });
  await page.waitForTimeout(300);

  for (const [route, name] of [
    ['spaces', '13-spaces-admin-mobile'],
    ['reports', '14-reports-admin-mobile'],
  ]) {
    await page.evaluate((r) => { location.hash = `#/${r}`; }, route);
    await page.waitForFunction((r) => location.hash === `#/${r}` && !!document.querySelector('#view .page-title'), route);
    if (route === 'reports') await page.locator('#reportPanel .pie-svg .pie-slice').first().waitFor();
    await page.waitForTimeout(600);
    await shot(page, name);
  }
  await context.close();
}

await browser.close();

if (problems.length > 0) {
  console.log('\nBROWSER PROBLEMS:');
  for (const problem of problems) console.log(problem);
  process.exitCode = 1;
} else {
  console.log('\nNo browser console or page errors.');
}

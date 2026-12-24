import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.APP_URL || 'http://localhost:3000';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = path.resolve('docs/screenshots');
await mkdir(OUT, { recursive: true });

const BOOKING_PURPOSE = 'E2E test booking';
const STUDENT_PURPOSE = 'E2E student request';
const ISSUE_TITLE = 'E2E test issue — loose cable near lectern';
const FACILITY_NAME = 'E2E Robotics Lab';
const ROOM_NUMBER = 'ROB-201';
const EQUIPMENT_NAME = 'E2E Test Oscilloscope';
const USER_EMAIL = 'e2e.test@uiu.ac.bd';

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const problems = [];
const passed = [];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function step(name, fn) {
  process.stdout.write(`• ${name} ... `);
  await fn();
  passed.push(name);
  console.log('ok');
}

async function makePage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`));
  page.on('console', (message) => {
    // 401 = anonymous bootstrap probe; 403 = expected rejection of an inactive login.
    if (message.type() === 'error' && !/status of (401|403)/.test(message.text())) problems.push(`[console] ${message.text()}`);
  });
  return page;
}

async function signIn(page, demoIndex) {
  if (!(await page.locator('#authScreen').isVisible())) {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeScreen:not([hidden])');
    await page.locator('.home-signin').click();
    await page.waitForSelector('#authScreen:not([hidden])');
  }
  await page.locator('.demo-account').nth(demoIndex).click();
  await page.locator('#loginSubmit').click();
  await page.waitForSelector('#app:not([hidden])', { timeout: 20000 });
  await page.waitForSelector('#view .page-title', { timeout: 20000 });
}

async function logout(page) {
  await page.locator('#accountBtn').click();
  await page.locator('#logoutBtn').click();
  await page.waitForSelector('#authScreen:not([hidden])');
}

async function nav(page, route) {
  if (await page.locator(`.nav-item[data-route="${route}"]`).count() === 0) {
    await page.locator('#menuBtn').click();
    await page.waitForTimeout(250);
  }
  await page.locator(`.nav-item[data-route="${route}"]`).click();
  await page.waitForFunction((r) => location.hash === `#/${r}` && !!document.querySelector('#view .page-title'), route);
  await page.waitForTimeout(450);
}

async function closeDialog(page) {
  const dialog = page.locator('dialog.modal');
  if (await dialog.count()) await dialog.locator('.modal-foot [data-close], .modal-head [data-close]').first().click();
  await page.waitForSelector('dialog.modal', { state: 'detached' }).catch(() => {});
}

async function toastText(page, text) {
  await page.locator('.toast', { hasText: text }).first().waitFor({ timeout: 8000 });
}

const page = await makePage();

try {
  await step('Home page opens with live campus figures', async () => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeScreen:not([hidden])');
    await page.waitForFunction(() => document.querySelector('[data-stat="rooms"]')?.textContent.trim() !== '—');
    const stats = await page.locator('#homeScreen [data-stat]').allTextContents();
    check(stats.length === 4 && stats.every((value) => Number(value.replace(/,/g, '')) > 0), 'Home page figures did not load from the database');
    check((await page.locator('#homeScreen .hero-copy h1').count()) === 1, 'Home page headline is missing');
    await page.locator('.home-signin').click();
    await page.waitForSelector('#authScreen:not([hidden])');
  });

  await step('Admin signs in with the demo account', async () => {
    await signIn(page, 0);
    const name = await page.locator('#accountName').textContent();
    check(name.includes('Sabrina Chowdhury'), `Expected admin name, got ${name}`);
  });

  await step('Admin requests a room from Spaces', async () => {
    await nav(page, 'spaces');
    await page.locator('[data-book-room]').first().click();
    await page.waitForSelector('#bookingForm');
    await page.locator('#bookingDate').fill('2027-01-15');
    await page.locator('#bookingStart').fill('10:00');
    await page.locator('#bookingEnd').fill('11:00');
    await page.locator('#bookingPurpose').fill(BOOKING_PURPOSE);
    await page.screenshot({ path: path.join(OUT, '15-booking-form.png') });
    await page.locator('#bookingSubmit').click();
    await page.waitForSelector('dialog.modal', { state: 'detached' });
    await page.waitForFunction(() => location.hash === '#/bookings');
    await page.locator('.booking-row', { hasText: BOOKING_PURPOSE }).waitFor();
    const rowText = await page.locator('.booking-row', { hasText: BOOKING_PURPOSE }).innerText();
    check(/Pending/i.test(rowText), 'New booking is not Pending');
  });

  await step('Admin approves the request and the list updates', async () => {
    const row = page.locator('.booking-row', { hasText: BOOKING_PURPOSE });
    await row.locator('[data-approve]').click();
    await toastText(page, 'Booking confirmed');
    await page.waitForFunction((purpose) => {
      const row = Array.from(document.querySelectorAll('.booking-row')).find((item) => item.textContent.includes(purpose));
      return row && /Confirmed/i.test(row.textContent) && !/Pending/i.test(row.textContent);
    }, BOOKING_PURPOSE);
    await page.screenshot({ path: path.join(OUT, '16-bookings-after-approve.png') });
  });

  await step('Admin opens the booking, assigns equipment and marks it returned', async () => {
    await page.locator('.booking-row', { hasText: BOOKING_PURPOSE }).locator('.booking-purpose').click();
    await page.waitForSelector('dialog.modal #assignEquipmentSelect');
    await page.screenshot({ path: path.join(OUT, '17-booking-detail.png') });
    const value = await page.locator('#assignEquipmentSelect').evaluate((select) => {
      const option = Array.from(select.options).find((item) => item.value && !item.disabled);
      return option ? option.value : '';
    });
    check(Boolean(value), 'No available equipment in the select');
    await page.locator('#assignEquipmentSelect').selectOption(value);
    await page.locator('#assignEquipmentBtn').click();
    await page.waitForFunction(() => document.querySelectorAll('dialog.modal .alloc-row').length > 0);
    await toastText(page, 'Equipment assigned');
    await page.screenshot({ path: path.join(OUT, '18-booking-equipment.png') });
    await page.locator('dialog.modal [data-return]').first().click();
    await page.waitForFunction(() => {
      const dialog = document.querySelector('dialog.modal');
      return dialog && dialog.textContent.includes('Returned') && !dialog.querySelector('[data-return]');
    });
    await toastText(page, 'Equipment marked as returned');
    await closeDialog(page);
  });

  await step('Admin reports a maintenance issue and assigns Rashed', async () => {
    await nav(page, 'maintenance');
    await page.locator('#newIssueBtn').click();
    await page.waitForSelector('#requestForm');
    await page.locator('#issueRoom').selectOption({ index: 1 });
    await page.locator('#issueTitle').fill(ISSUE_TITLE);
    await page.locator('#issueDescription').fill('The power cable next to the lectern is loose and the socket sparks when touched.');
    await page.locator('input[name="priority"][value="HIGH"]').check();
    await page.locator('#issueSubmit').click();
    await page.waitForSelector('dialog.modal', { state: 'detached' });
    const row = page.locator('.request-row', { hasText: ISSUE_TITLE });
    await row.waitFor();
    await row.locator('[data-assign]').click();
    await page.waitForSelector('#assignForm');
    const staffValue = await page.locator('#assignStaff').evaluate((select) => {
      const option = Array.from(select.options).find((item) => item.value && item.textContent.includes('Rashed'));
      return option ? option.value : '';
    });
    check(Boolean(staffValue), 'Rashed is not in the staff list');
    await page.locator('#assignStaff').selectOption(staffValue);
    await page.locator('#assignRole').fill('Electrical technician');
    await page.locator('#assignSubmit').click();
    await toastText(page, 'Staff member assigned');
    await page.waitForFunction((title) => {
      const dialog = document.querySelector('dialog.modal');
      return dialog && !dialog.querySelector('#assignForm') && dialog.textContent.includes(title)
        && dialog.querySelector('.assignment-row')?.textContent.includes('Rashed Karim')
        && dialog.querySelector('.row-wrap .status')?.textContent.trim() === 'Assigned';
    }, ISSUE_TITLE);
    await page.screenshot({ path: path.join(OUT, '19-maintenance-detail.png') });
    await closeDialog(page);
    const rowText = await page.locator('.request-row', { hasText: ISSUE_TITLE }).innerText();
    check(/Assigned/i.test(rowText), 'Issue did not move to Assigned');
    check(/Reassign/.test(rowText), 'Reassign action missing after assignment');
  });

  await step('Admin adds a facility, a room, and sets the facility inactive', async () => {
    await nav(page, 'spaces');
    await page.locator('#addFacilityBtn').click();
    await page.waitForSelector('#facilityForm');
    await page.locator('#facilityName').fill(FACILITY_NAME);
    await page.locator('#facilityType').selectOption('LABORATORY');
    await page.locator('#facilityLocation').fill('Ashulia Campus, Building C, Level 2');
    await page.locator('#facilityDescription').fill('Robotics and automation teaching lab used for E2E verification.');
    await page.locator('#facilitySubmit').click();
    await page.waitForFunction((name) => document.querySelector('#facilityDetail .facility-title')?.textContent === name, FACILITY_NAME);
    await page.locator('[data-add-room-main]').click();
    await page.waitForSelector('#roomForm');
    await page.locator('#roomNumber').fill(ROOM_NUMBER);
    await page.locator('#roomCapacity').fill('36');
    await page.locator('#roomType').fill('Laboratory');
    await page.locator('#roomStatus').selectOption('AVAILABLE');
    await page.locator('#roomSubmit').click();
    await page.waitForFunction((room) => document.querySelector('#facilityDetail')?.textContent.includes(room), ROOM_NUMBER);
    await page.screenshot({ path: path.join(OUT, '20-spaces-new-facility.png') });
    await page.locator('[data-facility-status]').click();
    await page.waitForSelector('#facilityStatusSelect');
    await page.locator('#facilityStatusSelect').selectOption('INACTIVE');
    await page.locator('#facilityStatusSubmit').click();
    await page.waitForFunction(() => document.querySelector('.facility-title-row .status')?.textContent.trim() === 'Inactive');
  });

  await step('Admin adds equipment in the new room', async () => {
    await nav(page, 'equipment');
    await page.locator('#addEquipmentBtn').click();
    await page.waitForSelector('#equipmentForm');
    await page.locator('#equipmentName').fill(EQUIPMENT_NAME);
    await page.locator('#equipmentCategoryInput').fill('Test & Measurement');
    await page.locator('#equipmentSerial').fill('UIU-EQ-TEST');
    await page.locator('#equipmentCondition').selectOption('EXCELLENT');
    const roomValue = await page.locator('#equipmentLocation').evaluate((select, room) => {
      const option = Array.from(select.options).find((item) => item.textContent.includes(room));
      return option ? option.value : '';
    }, ROOM_NUMBER);
    check(Boolean(roomValue), 'New room is missing from the location select');
    await page.locator('#equipmentLocation').selectOption(roomValue);
    await page.locator('#equipmentSubmit').click();
    await toastText(page, 'Equipment added');
    await page.locator('#equipmentSearch').fill('E2E Test');
    await page.waitForFunction((name) => {
      const rows = Array.from(document.querySelectorAll('#equipmentTableWrap tbody tr'));
      return rows.length === 1 && rows[0].textContent.includes(name);
    }, EQUIPMENT_NAME);
    const rowText = await page.locator('#equipmentTableWrap tbody tr').first().innerText();
    check(rowText.includes(ROOM_NUMBER), 'Equipment row does not show the new room');
  });

  await step('Admin adds a department and a user, then deactivates the user', async () => {
    await nav(page, 'people');
    await page.locator('#addDepartmentBtn').click();
    await page.waitForSelector('#departmentForm');
    await page.locator('#departmentName').fill('Robotics & Automation');
    await page.locator('#departmentCode').fill('ROB');
    await page.locator('#departmentSubmit').click();
    await toastText(page, 'Department added');
    await page.locator('.department-row', { hasText: 'Robotics & Automation' }).waitFor();

    await page.locator('#addUserBtn').click();
    await page.waitForSelector('#userForm');
    await page.waitForTimeout(80);
    await page.locator('#userFullName').fill('E2E Test User');
    await page.locator('#userEmail').fill(USER_EMAIL);
    await page.locator('#userPhone').fill('+8801700000000');
    const deptValue = await page.locator('#userDepartment').evaluate((select) => {
      const option = Array.from(select.options).find((item) => item.textContent.includes('Robotics & Automation'));
      return option ? option.value : '';
    });
    check(Boolean(deptValue), 'New department is missing from the user form');
    await page.locator('#userDepartment').selectOption(deptValue);
    await page.locator('#userType').selectOption('STUDENT');
    await page.locator('#userPassword').fill('E2eTest#2026');
    await page.locator('#userSubmit').click();
    await toastText(page, 'User added');
    await page.locator('#userSearch').fill('e2e.test');
    await page.waitForFunction((email) => {
      const row = document.querySelector('#usersTableWrap tbody tr');
      return row && row.textContent.includes(email);
    }, USER_EMAIL);
    await page.screenshot({ path: path.join(OUT, '21-people-new-user.png') });
    await page.locator('#usersTableWrap tbody tr').first().locator('[data-user-id]').click();
    await page.waitForFunction(() => document.querySelector('#usersTableWrap tbody tr')?.textContent.includes('Inactive'));
    check(true, 'User not deactivated');
  });

  await step('Admin runs a report and the activity log filters and pages', async () => {
    await nav(page, 'reports');
    await page.locator('[data-query-id="1"]').click();
    await page.waitForFunction(() => document.querySelector('#reportPanel .report-head h2')?.textContent.includes('Confirmed bookings'));
    await page.locator('#reportPanel .pie-svg .pie-slice').first().waitFor();
    const sliceCount = await page.locator('#reportPanel .pie-slice').count();
    const legendCount = await page.locator('#reportPanel .pie-legend-row').count();
    const pieTotal = await page.locator('#reportPanel .pie-value').textContent();
    check(sliceCount >= 2 && sliceCount === legendCount, `Donut slices (${sliceCount}) do not match legend rows (${legendCount})`);
    check(Number(pieTotal.replace(/,/g, '')) > 0, 'Donut centre total is not a positive number');
    check((await page.locator('#reportPanel .sql-code, #reportPanel .sql-block, #reportPanel .copy-btn').count()) === 0, 'Reports still show SQL code');
    await page.locator('[data-query-id="2"]').click();
    await page.waitForFunction(() => document.querySelector('#reportPanel .report-head h2')?.textContent.includes('Bookings with assigned equipment'));
    await page.locator('#reportPanel .pie-svg .pie-slice').first().waitFor();
    check((await page.locator('#reportPanel .pie-slice').count()) >= 1, 'Second report chart has no slices');
    await page.screenshot({ path: path.join(OUT, '23-reports-pie.png') }).catch(() => {});

    await nav(page, 'activity');
    await page.locator('#activitySearch').fill('E2E');
    await page.waitForFunction(() => {
      const rows = Array.from(document.querySelectorAll('#activityTableWrap tbody tr'));
      return rows.length > 0 && rows.some((row) => row.textContent.includes('E2E'));
    });
    await page.locator('#activitySearch').fill('');
    await page.locator('#activityAction').selectOption('BOOKING_CREATED');
    await page.waitForFunction(() => {
      const tags = Array.from(document.querySelectorAll('#activityTableWrap .action-tag'));
      return tags.length > 0 && tags.every((tag) => tag.textContent === 'BOOKING_CREATED');
    });
    await page.locator('#activityAction').selectOption('');
    await page.waitForFunction(() => document.querySelectorAll('#activityTableWrap tbody tr').length === 50);
    await page.locator('#loadMoreBtn').click();
    await page.waitForFunction(() => document.querySelectorAll('#activityTableWrap tbody tr').length > 50);
  });

  await step('Admin signs out', async () => {
    await logout(page);
    check(await page.locator('#authScreen').isVisible(), 'Sign-in screen did not appear after logout');
  });

  await step('Student navigation hides staff pages and blocks direct URL access', async () => {
    await signIn(page, 1);
    const navRoutes = await page.locator('.nav-item').evaluateAll((items) => items.map((item) => item.dataset.route));
    check(navRoutes.includes('bookings') && navRoutes.includes('spaces'), 'Student is missing core workspace links');
    check(!navRoutes.some((route) => ['people', 'reports', 'activity', 'equipment'].includes(route)), 'Student sees restricted navigation links');
    await page.evaluate(() => { location.hash = '#/reports'; });
    await page.waitForFunction(() => location.hash === '#/overview');
    await page.waitForSelector('#view .page-title');
    check((await page.locator('#view .page-title').innerText()).includes('Your campus'), 'Restricted route did not fall back to overview');
  });

  await step('Student requests a room and cancels it; other users\' bookings are not listed', async () => {
    await nav(page, 'spaces');
    await page.locator('[data-book-room]').first().click();
    await page.waitForSelector('#bookingForm');
    await page.locator('#bookingDate').fill('2027-01-16');
    await page.locator('#bookingStart').fill('12:00');
    await page.locator('#bookingEnd').fill('13:00');
    await page.locator('#bookingPurpose').fill(STUDENT_PURPOSE);
    await page.locator('#bookingSubmit').click();
    await page.waitForFunction(() => location.hash === '#/bookings');
    const row = page.locator('.booking-row', { hasText: STUDENT_PURPOSE });
    await row.waitFor();
    const listText = await page.locator('#view').innerText();
    check(!listText.includes(BOOKING_PURPOSE), 'Student can see another user\'s booking');
    await row.locator('[data-cancel]').click();
    await page.waitForFunction((purpose) => {
      const row = Array.from(document.querySelectorAll('.booking-row')).find((item) => item.textContent.includes(purpose));
      return row && /Cancelled/i.test(row.textContent);
    }, STUDENT_PURPOSE);
  });

  await step('Student signs out and faculty sees the right workspace', async () => {
    await logout(page);
    await signIn(page, 2);
    const navRoutes = await page.locator('.nav-item').evaluateAll((items) => items.map((item) => item.dataset.route));
    check(navRoutes.includes('bookings') && !navRoutes.includes('reports') && !navRoutes.includes('equipment'), 'Faculty navigation is not role-aware');
    await nav(page, 'spaces');
    await page.locator('[data-book-room]').first().waitFor();
    check((await page.locator('[data-book-room]').count()) > 0, 'Faculty cannot see Book room actions');
    await logout(page);
  });

  await step('Maintenance staff moves the request from Assigned to Resolved', async () => {
    await signIn(page, 3);
    const navRoutes = await page.locator('.nav-item').evaluateAll((items) => items.map((item) => item.dataset.route));
    check(navRoutes.includes('maintenance') && navRoutes.includes('equipment') && !navRoutes.includes('bookings'), 'Maintenance navigation is not role-aware');
    await nav(page, 'maintenance');
    const row = page.locator('.request-row', { hasText: ISSUE_TITLE });
    await row.waitFor();
    await row.locator('[data-update][data-next="IN_PROGRESS"]').click();
    await page.waitForSelector('#updateForm');
    await page.locator('#updateNote').fill('Inspected the socket and secured the loose cable.');
    await page.locator('#updateSubmit').click();
    await toastText(page, 'Request moved to in progress');
    await page.waitForFunction((title) => {
      const dialog = document.querySelector('dialog.modal');
      return dialog && !dialog.querySelector('#updateForm') && dialog.textContent.includes(title)
        && dialog.querySelector('.row-wrap .status')?.textContent.trim() === 'In progress'
        && dialog.querySelector('.update-item');
    }, ISSUE_TITLE);
    await closeDialog(page);
    await page.waitForFunction((title) => {
      const row = Array.from(document.querySelectorAll('.request-row')).find((item) => item.textContent.includes(title));
      return row && /In progress/i.test(row.textContent) && row.querySelector('[data-update][data-next="RESOLVED"]');
    }, ISSUE_TITLE);
    const rowInProgress = page.locator('.request-row', { hasText: ISSUE_TITLE });
    await rowInProgress.locator('[data-update][data-next="RESOLVED"]').click();
    await page.waitForSelector('#updateForm');
    await page.locator('#updateNote').fill('Replaced the damaged socket and tested the cable.');
    await page.locator('#updateSubmit').click();
    await toastText(page, 'Request moved to resolved');
    await page.waitForFunction((title) => {
      const dialog = document.querySelector('dialog.modal');
      return dialog && !dialog.querySelector('#updateForm') && dialog.textContent.includes(title)
        && dialog.querySelector('.row-wrap .status')?.textContent.trim() === 'Resolved'
        && dialog.querySelectorAll('.update-item').length >= 2;
    }, ISSUE_TITLE);
    await page.screenshot({ path: path.join(OUT, '22-maintenance-resolved.png') });
    await closeDialog(page);
    const rowResolved = page.locator('.request-row', { hasText: ISSUE_TITLE });
    check(/Resolved/i.test(await rowResolved.innerText()), 'Request not resolved');
    await logout(page);
  });

  await step('Admin closes the resolved request', async () => {
    await signIn(page, 0);
    await nav(page, 'maintenance');
    const row = page.locator('.request-row', { hasText: ISSUE_TITLE });
    await row.waitFor();
    await row.locator('[data-update][data-next="CLOSED"]').click();
    await page.waitForSelector('#updateForm');
    await page.locator('#updateNote').fill('Verified the repair with the requester.');
    await page.locator('#updateSubmit').click();
    await toastText(page, 'Request moved to closed');
    await page.waitForFunction((title) => {
      const dialog = document.querySelector('dialog.modal');
      return dialog && !dialog.querySelector('#updateForm') && dialog.textContent.includes(title)
        && dialog.querySelector('.row-wrap .status')?.textContent.trim() === 'Closed'
        && dialog.querySelectorAll('.update-item').length >= 3;
    }, ISSUE_TITLE);
    await closeDialog(page);
    const rowClosed = page.locator('.request-row', { hasText: ISSUE_TITLE });
    check(/Closed/i.test(await rowClosed.innerText()), 'Request not closed');
    await logout(page);
  });

  await step('Inactive account cannot sign in', async () => {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('#homeScreen:not([hidden])');
    await page.locator('.home-signin').click();
    await page.waitForSelector('#authScreen:not([hidden])');
    await page.locator('#loginEmail').fill(USER_EMAIL);
    await page.locator('#loginPassword').fill('E2eTest#2026');
    await page.locator('#loginSubmit').click();
    await page.waitForSelector('#loginError:not([hidden])');
    const message = await page.locator('#loginError').innerText();
    check(/inactive|disabled|not active/i.test(message), `Unexpected inactive login message: ${message}`);
  });
} catch (error) {
  problems.push(`[flow failed] ${error.message}`);
  await page.screenshot({ path: path.join(OUT, 'flow-failure.png') }).catch(() => {});
} finally {
  await browser.close();
}

console.log(`\nPassed steps (${passed.length}):`);
for (const name of passed) console.log(`  ✓ ${name}`);
if (problems.length > 0) {
  console.log('\nProblems:');
  for (const problem of problems) console.log(`  ✗ ${problem}`);
  process.exitCode = 1;
} else {
  console.log('\nAll UI flow checks passed with no browser errors.');
}

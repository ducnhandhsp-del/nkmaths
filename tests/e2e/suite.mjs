import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { build, preview } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { manualChunks } from '../../vite.chunks.ts';
import { close, db, owner, periodPath, projectId, seed } from './seed.mjs';

// npm exec exposes the pinned Playwright CLI on PATH without changing app dependencies.
const pkg = process.env.PATH.split(delimiter)
  .map(dir => join(dir, '..', 'playwright', 'package.json')).find(existsSync);
assert.ok(pkg, 'Run npm run test:e2e:emulator');
const { chromium } = createRequire(pkg)('playwright');
const origin = 'http://127.0.0.1:4189';
const admin = '/firebase-admin-app.html';
const fixture = '/tests/e2e/fixture.html';
const outDir = 'output/playwright/preview';
const config = { configFile: false, envDir: 'tests/e2e', logLevel: 'warn', build: { outDir } };
Object.assign(process.env, { VITE_BACKEND_PROFILE: 'firebase', VITE_FIREBASE_ENV: 'local', VITE_FIREBASE_PROJECT_ID: projectId });
let server, browser;
try {
  await build({ ...config, plugins: [react(), tailwindcss()], build: {
    outDir, emptyOutDir: true,
    rollupOptions: { input: [admin.slice(1), 'portal.html', fixture.slice(1)], output: { manualChunks } },
  } });
  server = await preview({ ...config, preview: { host: '127.0.0.1', port: 4189, strictPort: true } });
  browser = await chromium.launch({ channel: existsSync(chromium.executablePath()) ? 'chromium' : 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
    await seed();
    await run(viewport);
  }
} finally {
  await browser?.close();
  await server?.close();
  await close();
}

async function run(viewport) {
  const mobile = viewport.width === 390;
  const context = await browser.newContext({ viewport, baseURL: origin, isMobile: mobile, hasTouch: mobile,
    serviceWorkers: 'block', timezoneId: 'Asia/Ho_Chi_Minh', locale: 'vi-VN' });
  const errors = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' && ['4189', '5001', '8080', '9099'].includes(url.port)) return route.continue();
    if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' });
    if (url.hostname === 'img.vietqr.io') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
    errors.push('External request ' + url.hostname);
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const nav = page.locator(mobile ? 'nav.ltn-bnav' : 'aside nav');
  const button = name => page.getByRole('button', { name, exact: true });
  const go = name => nav.getByRole('button', { name, exact: true }).click();
  const visible = locator => locator.waitFor({ state: 'visible' });
  const loaded = pattern => page.waitForResponse(res => pattern.test(res.url()) && res.ok() && res.request().method() !== 'OPTIONS');
  // The shell renders before a cold Functions emulator grants write access.
  const ready = async navigate => {
    const [response] = await Promise.all([loaded(/\/systemGetCapabilities$/), navigate()]);
    assert.equal((await response.json()).result.data.domains.operations.writesEnabled, true);
  };
  const label = text => page.getByText(text, { exact: true });
  try {
    await page.goto(admin);
    await visible(label('Đăng nhập Admin'));
    await page.goto(fixture);
    await page.evaluate(credentials => window.signInOwner(credentials), owner);
    await ready(() => page.goto(admin));
    const main = page.locator('main');
    const dialog = page.getByRole('dialog');
    const heading = name => visible(main.getByRole('heading', { name, exact: true }));
    const fit = async () => {
      assert.equal(await page.evaluate(() => innerWidth), viewport.width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow');
    };
    const pass = step => {
      assert.deepEqual(errors, []);
      console.log(viewport.width, 'PASS', step);
    };
    await heading('Tổng quan');
    await visible(main.getByRole('button', { name: /3 Học sinh đang học/i }));
    assert.equal(await page.locator('nav').getByText(/thuê phòng/i).count(), 0);
    await fit();
    pass('Owner / Tổng quan');

    if (mobile) {
      for (const [tab, title = tab] of [['Đào tạo', 'Học sinh'], ['Điểm số'], ['Vận hành'], ['Tài chính', 'Công nợ'], ['Báo cáo'], ['Tổng quan']]) {
        await go(tab);
        await heading(title);
        assert.equal(await nav.locator('[aria-current="page"]').innerText(), tab);
        await fit();
      }
      pass('Bottom navigation');
    }

    await go('Vận hành');
    await heading('Vận hành');
    if (mobile) await button('Thao tác nhanh').click();
    await (mobile ? button('Ghi buổi học').last() : button('Ghi buổi học').first()).click();
    const selects = dialog.getByRole('combobox');
    await selects.first().selectOption({ label: 'Lớp LOP12A' });
    await selects.nth(1).selectOption({ label: '⏰ 9h15' });
    await page.getByPlaceholder(/Phương trình/).fill('Đại số E2E');
    const statuses = ['Có mặt', 'Vắng', 'Có phép'];
    for (const [i, name] of statuses.entries()) await button(name).nth(i).click();
    await button('Lưu').click();
    await dialog.waitFor({ state: 'hidden' });
    const lessons = await db.collection('lessonSessions').get();
    assert.equal(lessons.size, 1);
    const lesson = lessons.docs[0];
    const expected = { HS0001: 'present', HS0002: 'absent', HS0003: 'excused' };
    const marks = await lesson.ref.collection('attendance').get();
    assert.deepEqual(Object.fromEntries(marks.docs.map(d => [d.id, d.get('status')])), expected);
    await ready(() => page.reload());
    await go('Vận hành');
    await button('Buổi học').click();
    await label('Đại số E2E').first().click();
    for (const name of statuses) await visible(button(name + ' · 1'));
    await button('Đóng').first().click();
    await page.waitForFunction(async id => {
      if (!(await indexedDB.databases()).some(d => d.name === 'nk-attendance-cache-v1')) return false;
      return new Promise((resolve, reject) => {
        const open = indexedDB.open('nk-attendance-cache-v1');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const read = open.result.transaction('entries').objectStore('entries').getAll();
          read.onerror = () => reject(read.error);
          read.onsuccess = () => resolve(read.result.find(item => item.entries[id])?.entries[id].rows);
          open.result.close();
        };
      });
    }, lesson.id).then(async handle => {
      const rows = await handle.jsonValue();
      assert.deepEqual(Object.fromEntries(rows.map(r => [r.studentId, r.status])), expected);
    });
    pass('Buổi học / F5 / IndexedDB');

    await go('Tài chính');
    await button('Công nợ').click();
    const debt = main.getByRole(mobile ? 'button' : 'row', { name: /An E2E.*500\.000đ.*Thu học phí/i });
    const balance = async () => (await db.doc(periodPath).get()).get('balance');
    await visible(debt);
    assert.equal(await balance(), 500000);
    await debt.getByRole('button', { name: 'Thu học phí' }).click();
    assert.equal(await dialog.getByRole('spinbutton').inputValue(), '500000');
    await button('Lưu').click();
    const receipt = page.getByRole('article').filter({ hasText: 'Số CT' });
    await visible(receipt);
    const payments = await db.collection('payments').get();
    assert.equal(payments.size, 1);
    const payment = payments.docs[0];
    assert.equal(payment.get('status'), 'confirmed');
    assert.equal(payment.get('amount'), 500000);
    assert.equal(payment.get('studentId'), 'HS0001');
    await visible(receipt.getByText(payment.get('receiptNumber')));
    await visible(receipt.getByText('500.000đ'));
    assert.equal(await balance(), 0);
    await button('Đóng lại').click();
    await debt.waitFor({ state: 'hidden' });
    await button('Phiếu thu').click();
    const student = main.getByText(/^An E2E$/i).first();
    await student.click();
    await button('Hủy phiếu thu').click();
    await page.getByLabel('Lý do hủy').fill('Hủy phiếu E2E');
    await button('Hủy phiếu').click();
    await dialog.waitFor({ state: 'hidden' });
    await button('Công nợ').click();
    await visible(debt);
    assert.equal((await payment.ref.get()).get('status'), 'voided');
    assert.equal(await balance(), 500000);
    pass('Thu / biên lai / hủy / khôi phục nợ');

    await go('Đào tạo');
    await heading('Học sinh');
    await Promise.all([
      loaded(/\/StudentProfileDetail-.*\.js$/), loaded(/\/studentHistory$/), student.click(),
      page.getByRole('tab', { name: 'Học tập' }).click(),
    ]);
    await visible(label('Chi tiết chuyên cần'));
    await visible(label('1/1 buổi · 100%'));
    await Promise.all([loaded(/\/MonthlyNoticeModal-.*\.js$/), button('Phiếu cuối tháng').click()]);
    await visible(label('Có mặt 1/1 buổi'));
    await fit();
    pass('360 / Học tập / Phiếu cuối tháng');

    await portal(page, visible, button);
    await fit();
    pass('Parent Portal');

    await recovery(page, go, heading, button, visible, fit);
    assert.deepEqual(errors.filter(e => !/fixture-private-detail|ERR_INTERNET_DISCONNECTED|Failed to fetch dynamically imported module.*(ReportsTab|App-)/.test(e)), []);
    console.log(viewport.width, 'PASS Runtime / lazy chunk');
  } catch (err) {
    console.log(errors);
    writeFileSync('output/playwright/failure.txt', await page.locator('body').ariaSnapshot());
    await page.screenshot({ path: 'output/playwright/failure.png' });
    throw err;
  } finally {
    await context.close();
  }
}

// The public lookup service lives outside this repo. Exercise the Portal's real
// request and rendering with an emulator-backed adapter, never the remote URL.
async function portal(page, visible, button) {
  const url = origin + '/lookup';
  await page.addInitScript(scriptUrl => {
    if (location.pathname === '/portal.html') localStorage.setItem('ltn-settings', JSON.stringify({ scriptUrl }));
  }, url);
  await page.route(url, async route => {
    const { action, studentId, parentPhone } = route.request().postDataJSON();
    assert.equal(action, 'lookupStudentPortal');
    const doc = await db.doc('students/' + studentId).get();
    if (!doc.exists || doc.get('parentPhone') !== parentPhone) return route.fulfill({ json: { ok: false } });
    const student = { id: doc.id, name: doc.get('name'), classId: doc.get('currentClassId'), status: 'active' };
    return route.fulfill({ json: { ok: true, student, payments: [], attendance: [] } });
  });
  await page.goto('/portal.html');
  for (const [id, phone, valid] of [['hs0001', '0900 000 001', true], ['HS9999', '0900000001', false], ['HS0001', '0900000009', false]]) {
    await page.getByLabel('Mã học sinh').fill(id);
    await page.getByLabel('Số điện thoại phụ huynh').fill(phone);
    const [response] = await Promise.all([page.waitForResponse(url), button('Tra cứu').click()]);
    assert.equal((await response.json()).ok, valid);
    if (valid) await visible(page.locator('.portal-grid').getByText('An E2E', { exact: true }));
    else {
      await visible(page.getByText(/Không tìm thấy thông tin phù hợp/));
      assert.equal(await page.locator('.portal-grid').count(), 0);
    }
  }
}

async function recovery(page, go, heading, button, visible, fit) {
  const card = page.getByRole('alert');
  const retry = button('Thử lại');
  const reload = button('Tải lại trang');
  await page.goto(fixture + '#runtime');
  const documentId = () => page.evaluate(() => performance.timeOrigin);
  const first = await documentId();
  await visible(card.getByText(/Đã xảy ra lỗi/));
  assert.doesNotMatch(await card.innerText(), /fixture-private-detail/);
  await fit();
  await page.evaluate(() => { window.recovered = true; });
  await retry.click();
  await visible(page.getByText('Đã khôi phục'));
  assert.equal(await documentId(), first);

  // Vite can preload a module and then import it in separate requests.
  // Keep both offline until the fallback appears.
  const disconnect = route => route.abort('internetdisconnected');
  await page.route('**/App-*.js', disconnect);
  await page.goto(admin);
  const startup = await documentId();
  await visible(card.getByText(/Không tải được nội dung/));
  await page.unroute('**/App-*.js', disconnect);
  await retry.click();
  await heading('Tổng quan');
  assert.equal(await documentId(), startup);
  const second = await documentId();
  await page.route('**/ReportsTab-*.js', disconnect);
  await go('Báo cáo');
  await visible(card.getByText(/Không tải được nội dung/));
  await visible(reload);
  await fit();
  await page.unroute('**/ReportsTab-*.js', disconnect);
  await retry.click();
  await heading('Báo cáo');
  assert.equal(await documentId(), second);

  await page.goto(fixture + '#runtime');
  const third = await documentId();
  await Promise.all([page.waitForEvent('load'), reload.click()]);
  assert.notEqual(await documentId(), third);
  await visible(retry);
}

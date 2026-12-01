import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url);
const mime = new Map([['/', 'text/html'], ['/styles.css', 'text/css'],
  ['/app.mjs', 'text/javascript'], ['/booking.mjs', 'text/javascript'], ['/i18n.mjs', 'text/javascript']]);
const server = createServer(async (request, response) => {
  const type = mime.get(request.url);
  if (!type) return response.writeHead(404).end();
  const file = request.url === '/' ? 'index.html' : request.url.slice(1);
  response.writeHead(200, { 'Content-Type': type }).end(await readFile(new URL(file, root)));
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const evidence = fileURLToPath(new URL('evidence/', root));
await mkdir(evidence, { recursive: true });
let browser;

async function capture(page, width, name) {
  await page.screenshot({ path: `${evidence}/${width}-${name}.png`, fullPage: true });
}

async function runFlow(width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: 'light' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://telegram.org/js/telegram-web-app.js', route =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.goto(url);
  await page.getByRole('heading', { name: 'Choose a service' }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  await capture(page, width, 'services');
  const picks = () => page.locator('[data-action="time"]:enabled');
  const selectTime = async (open = 0) => {
    await page.getByRole('button', { name: 'Continue' }).click();
    const dates = await page.locator('#book-date option').evaluateAll(options => options.map(item => item.value));
    await page.locator('#book-date').selectOption(dates[open + 1]);
    if (!await picks().count()) await page.locator('#book-date').selectOption(dates[open + 2]);
  };
  const submit = async (name, contact) => {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Email, phone or Telegram username').fill(contact);
    await page.getByRole('button', { name: 'Request booking' }).click();
  };
  await selectTime();
  await picks().first().click();
  const original = await page.locator('[data-action="time"][aria-pressed="true"]').getAttribute('data-minute');
  await submit('Taylor Morgan', 'invalid');
  await page.getByRole('alert').getByText(/valid email/).waitFor();
  await page.getByLabel('Email, phone or Telegram username').fill('taylor@example.com');
  await page.getByRole('button', { name: 'Request booking' }).click();
  await page.getByText('Pending', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Owner view' }).click();
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await page.getByText('Confirmed', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Book', exact: true }).click();
  await selectTime();
  const blocked = page.locator(`[data-action="time"][data-minute="${original}"]`);
  assert.ok(await blocked.isDisabled());
  assert.match(await blocked.innerText(), /Taken/);
  await picks().first().click();
  await submit('Alex Sample', '@alex_sample');
  await page.getByText('Pending', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Owner view' }).click();
  const second = page.locator('.request').filter({ hasText: 'Alex Sample' });
  await second.getByRole('button', { name: 'Decline' }).click();
  await second.getByText('Declined', { exact: true }).waitFor();
  const first = page.locator('.request').filter({ hasText: 'Taylor Morgan' });
  await first.getByRole('button', { name: 'Reschedule' }).click();
  await page.locator(`[data-action="edit-time"]:enabled:not([data-minute="${original}"])`).first().click();
  await first.getByRole('button', { name: 'Confirm new time' }).click();
  await first.getByText('Rescheduled · confirmed', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  await capture(page, width, 'owner');
  await page.reload();
  await page.getByRole('button', { name: 'My bookings' }).click();
  await page.getByText('Rescheduled · confirmed', { exact: true }).waitFor();
  await page.getByText('Declined', { exact: true }).waitFor();
  if (width === 390) {
    for (const language of [
      { code: 'ru', mine: 'Мои записи', confirmed: 'Перенесена и подтверждена', declined: 'Отклонена',
        owner: 'Для владельца', requestList: 'Заявки на запись', book: 'Запись', service: 'Фирменная стрижка',
        next: 'Продолжить', name: 'Имя', request: 'Отправить заявку', error: /действительный адрес/ },
      { code: 'de', mine: 'Meine Termine', confirmed: 'Verschoben und bestätigt', declined: 'Abgelehnt',
        owner: 'Studioverwaltung', requestList: 'Terminanfragen', book: 'Buchen', service: 'Signature-Haarschnitt',
        next: 'Weiter', name: 'Name', request: 'Termin anfragen', error: /gültige E-Mail-Adresse/ },
    ]) {
      await page.locator('#language').selectOption(language.code);
      await page.getByText(language.confirmed, { exact: true }).waitFor();
      await page.getByText(language.declined, { exact: true }).waitFor();
      await page.getByRole('button', { name: language.owner, exact: true }).click();
      await page.getByRole('heading', { name: language.requestList }).waitFor();
      await page.getByRole('button', { name: language.book, exact: true }).click();
      await page.getByRole('button', { name: new RegExp(language.service) }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await capture(page, width, language.code + '-services');
      await page.getByRole('button', { name: language.next }).click();
      const options = await page.locator('#book-date option').evaluateAll(items => items.map(item => item.value));
      await page.locator('#book-date').selectOption(options[3]);
      if (!await picks().count()) await page.locator('#book-date').selectOption(options[4]);
      await picks().first().click();
      await page.getByRole('button', { name: language.next }).click();
      await page.getByLabel(language.name, { exact: true }).fill('Alex Sample');
      await page.getByRole('button', { name: language.request }).click();
      await page.getByRole('alert').getByText(language.error).waitFor();
      await page.reload();
      assert.equal(await page.locator('html').getAttribute('lang'), language.code);
      assert.equal(await page.locator('#language').inputValue(), language.code);
      await page.getByRole('button', { name: language.mine, exact: true }).click();
      await page.getByText(language.confirmed, { exact: true }).waitFor();
    }
    await page.locator('#language').selectOption('en');
    await page.getByText('Rescheduled · confirmed', { exact: true }).waitFor();
    console.log('390px: EN/RU/DE switching, customer and owner copy, localized validation, persistence and no horizontal overflow');
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`${width}px: request, validation, conflict, confirm, decline, reschedule, reload, no horizontal overflow`);
}

async function runBridgeFlow() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route('https://telegram.org/js/telegram-web-app.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `window.calls = []; window.handlers = {}; const button = name => ({
      onClick: cb => handlers[name] = cb, setText: text => calls.push(text), enable(){}, disable(){}, show(){}, hide(){}
    }); window.Telegram = { WebApp: {
      platform: 'android', colorScheme: 'dark', themeParams: { bg_color: '#19232a' },
      MainButton: button('main'), BackButton: button('back'),
      onEvent: (event, cb) => handlers[event] = cb,
      ready: () => calls.push('ready'), expand: () => calls.push('expand')
    }};`,
  }));
  await page.goto(url);
  await page.getByRole('heading', { name: 'Choose a service' }).waitFor();
  const theme = await page.evaluate(() => ({
    color: getComputedStyle(document.documentElement).getPropertyValue('--page').trim(), calls: window.calls,
  }));
  assert.equal(theme.color, '#19232a');
  assert.ok(theme.calls.includes('ready') && theme.calls.includes('expand') && theme.calls.includes('Continue'));
  await page.locator('#language').selectOption('de');
  assert.equal(await page.evaluate(() => window.calls.at(-1)), 'Weiter');
  await page.locator('#language').selectOption('en');
  await page.evaluate(() => window.handlers.main());
  await page.getByRole('heading', { name: 'Choose a time' }).waitFor();
  await page.evaluate(() => window.handlers.back());
  await page.getByRole('heading', { name: 'Choose a service' }).waitFor();
  await page.evaluate(() => {
    window.Telegram.WebApp.colorScheme = 'light';
    window.Telegram.WebApp.themeParams.bg_color = '#edeff4';
    window.handlers.themeChanged();
  });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  await page.close();
  console.log('Telegram bridge simulation: theme, themeChanged, ready, expand, MainButton, BackButton');
}

try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  await runFlow(390);
  await runFlow(1280);
  await runBridgeFlow();
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

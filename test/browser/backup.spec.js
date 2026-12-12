// Password-sealed backups.
const { test, expect } = require('@playwright/test');
const { reset, serverState, saved, open, useLanguage, startMeeting, say, expectCash } = require('./helpers.js');

test.beforeEach(async ({ request }) => { await reset(request); });

const lastApp = (page) => page.locator('.msg.app').last();

test('a backup sealed with a password restores only with that password', async ({ page }) => {
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  await page.locator('#bkMake').click();
  await page.locator('#bkPw').fill('neem-42');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#bkForm button.primary').click()]);
  const file = await download.path();
  const text = require('fs').readFileSync(file, 'utf8');
  expect(text).not.toContain('Sunita');
  expect(JSON.parse(text).enc).toBe('AES-GCM');
  await page.locator('#bkFile').setInputFiles(file);
  await page.locator('#rpwIn').fill('wrong');
  await page.locator('#rpw button.primary').click();
  await expect(page.locator('#modal')).toContainText('Wrong password');
  await page.locator('#rpwIn').fill('neem-42');
  await page.locator('#rpw button.primary').click();
  await expect(page.locator('#modal')).toContainText('Replace everything on this phone');
  await page.locator('#modal [data-a=yes]').click();
  await expect(page.locator('#toast')).toContainText('Backup restored');
});

test('the NGO list and visit notes on this phone come back from a backup', async ({ page }) => {
  await useLanguage(page, 'en');
  await open(page, '#/ngo');
  await page.locator('#ngoAddBtn').click();
  await page.locator('#ngoFName').fill('Kiran Mahila SHG');
  await page.locator('#ngoFVillage').fill('Rampur');
  await page.locator('#ngoAddForm button.primary').click();
  await expect(page.locator('.ngo-join')).toContainText('Not linked');
  await expect(page.locator('.ngo-join')).not.toContainText('PIN');
  await open(page, '#/settings');
  await page.locator('#bkMake').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#bkForm button.primary').click()]);
  const file = await download.path();
  expect(JSON.parse(require('fs').readFileSync(file, 'utf8')).data.ngo.added[0].name).toBe('Kiran Mahila SHG');
  await page.evaluate(() => localStorage.removeItem('baithak.ngo')); // a new phone
  await page.reload();
  await page.locator('#bkFile').setInputFiles(file);
  await page.locator('#modal [data-a=yes]').click();
  await expect(page.locator('#toast')).toContainText('Backup restored');
  await open(page, '#/ngo');
  await expect(page.locator('#view')).toContainText('Kiran Mahila SHG');
});

test('a damaged NGO list in a backup is cleaned, and a backup with a strange member id is refused', async ({ page }) => {
  await useLanguage(page, 'en');
  await open(page, '#/settings');
  await page.locator('#bkMake').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#bkForm button.primary').click()]);
  const book = JSON.parse(require('fs').readFileSync(await download.path(), 'utf8'));
  const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'bk-'));
  const write = (name, data) => { const f = require('path').join(dir, name); require('fs').writeFileSync(f, JSON.stringify({ ...book, data })); return f; };
  // notes that are not lists, a note with no date, and a group with no name
  const ngo = { added: [{ id: 'gabc123', name: 'Kiran SHG', village: 'Rampur' }, { id: 'gxyz', name: '' }, 'junk'], notes: { gabc123: 'not a list', d1: [{ at: 5, text: 'x' }] } };
  await page.locator('#bkFile').setInputFiles(write('ngo.json', { ...book.data, ngo }));
  await page.locator('#modal [data-a=yes]').click();
  await expect(page.locator('#toast')).toContainText('Backup restored');
  await open(page, '#/ngo');
  await expect(page.locator('#view')).toContainText('Kiran SHG');
  await page.locator('#view a[href*="gabc123"]').first().click();
  await expect(page.locator('#view')).toContainText('Rampur');
  const bad = JSON.parse(JSON.stringify(book.data));
  bad.group.members[0].id = 'm1" onfocus="x';
  await open(page, '#/settings');
  await page.locator('#bkFile').setInputFiles(write('bad.json', bad));
  await expect(page.locator('#toast')).toContainText(/not a Baithak backup|could not/i);
});

test('a UPI ID changed on another phone is announced and logged here', async ({ page }) => {
  await useLanguage(page, 'en');
  await startMeeting(page);
  await saved(page);
  const status = await page.evaluate(async () => {
    const got = await (await fetch('/api/state')).json();
    got.state.group.upi = 'someone.else@okaxis';
    return (await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev: got.rev, state: got.state }) })).status;
  });
  expect(status).toBe(200);
  await page.reload();
  await expect(page.locator('#toast')).toContainText('someone.else@okaxis', { timeout: 15000 });
});

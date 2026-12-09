// The sample group, the loan advisor, voice passbooks and the bank's loan file, used as a person would.
const { test, expect } = require('@playwright/test');
const { reset, serverState, saved, startMeeting, say, expectCash } = require('./helpers.js');

async function useSample(page, request, lang) {
  await reset(request, { empty: true });
  await page.goto('/');
  await page.locator(`.ob-lang[data-lang="${lang || 'en'}"]`).click();
  await page.locator('#obSample').click();
  await expect(page).toHaveURL(/#\/home/);
  await saved(page);
}

test('one tap gives a ready sample group with six past meetings, saved on the server too', async ({ page, request }) => {
  await useSample(page, request);
  await expect(page.getByText('(sample)').filter({ visible: true }).first()).toBeVisible();
  await expect(page.locator('.health .score b')).toHaveText('5');
  const st = await serverState(request);
  expect(st.history).toHaveLength(6);
  expect(st.group.name).toContain('(sample)');
  expect(st.group.loanMultiple).toBe(3);
});

test('the loan advisor answers with its reasons, records nothing, and follows the group\'s rule', async ({ page, request }) => {
  await useSample(page, request);
  await startMeeting(page);
  await say(page, 'Meena ko kitna loan de sakte hain');
  await expect(page.locator('#feed')).toContainText('Meena can get a loan of up to ₹5,900 today.');
  await expect(page.locator('#feed')).toContainText('Group rule: 3 × savings of ₹2,300 = ₹6,900.');
  await expect(page.locator('#feed')).toContainText('Loan still due: ₹1,000');
  await say(page, 'Meena ko 8000 loan de sakte hain?');
  await expect(page.locator('#feed')).toContainText('No: ₹8,000 is more than Meena can get today. The most is ₹5,900.');
  await expectCash(page, 9550); // nothing was lent
  await saved(page);
  expect((await serverState(request)).meeting.batches).toEqual([]);

  await page.goto('/#/settings');
  await page.locator('#groupForm input[name="loanMultiple"]').fill('2');
  await page.locator('#groupForm button').click();
  await saved(page);
  expect((await serverState(request)).group.loanMultiple).toBe(2);
  await page.goto('/#/meeting');
  await say(page, 'Meena ko kitna loan de sakte hain');
  await expect(page.locator('#feed')).toContainText('Meena can get a loan of up to ₹3,600 today.');
});

test('a voice passbook link shows and reads one member\'s balance, in any of the seven languages, with a way to say it is wrong', async ({ page, request }) => {
  await useSample(page, request);
  const id = (await serverState(request)).history[0].id;
  await page.goto(`/#/meetings/${id}`);
  const open = page.locator('[data-pb-open="s3"]');
  const href = await open.getAttribute('href');
  expect(href).toContain('/passbook.html#');
  const wa = decodeURIComponent(await page.locator('.pb-row', { has: open }).locator('a.whatsapp').getAttribute('href'));
  expect(wa.startsWith('https://wa.me/?text=')).toBe(true);
  expect(wa).toContain(href);

  await page.goto(href);
  await expect(page.locator('#pbName')).toHaveText('Meena');
  await expect(page.locator('#pbBody')).toContainText('Total savings ₹2,300. Loan due ₹1,000.');
  await expect(page.locator('#pbBody')).toContainText(/Seal of this meeting: [0-9A-F]{4}-[0-9A-F]{4}/);
  await page.locator('#pbLangs button', { hasText: 'हिन्दी' }).click();
  await expect(page.locator('#pbName')).toHaveText('मीना');
  await page.evaluate(() => { window.saidAloud = []; speechSynthesis.speak = (u) => window.saidAloud.push([u.text, u.lang]); });
  await page.locator('#pbListen').click();
  const [[text, lang]] = await page.evaluate(() => window.saidAloud);
  expect(lang).toBe('hi-IN');
  expect(text).toContain('मीना');
  expect(text).toContain('2300 रुपये');

  const wrong = decodeURIComponent(await page.locator('#pbWrong').getAttribute('href'));
  expect(wrong.startsWith('https://wa.me/?text=')).toBe(true); // no number: she picks the chat
  expect(wrong).toContain('मीना');
  expect(wrong).toContain('/passbook.html#');

  await page.goto('/passbook.html#not-a-real-passbook');
  await expect(page.locator('#pbWrong')).toBeHidden();
  await expect(page.locator('#pbBody')).toContainText('not complete');
  await expect(page.locator('#pbListen')).toBeHidden();
});

test('the bank\'s loan file: five checks, every member, six sealed meetings, an English copy, and print', async ({ page, request }) => {
  await useSample(page, request, 'hi');
  await page.goto('/#/reports');
  await page.locator('a[href="#/bankfile"]').first().click();
  const file = page.locator('.bankfile');
  await expect(file).toBeVisible();
  const tables = file.locator('.bf-table');
  await expect(tables).toHaveCount(3);
  await expect(tables.nth(0).locator('tr.ok')).toHaveCount(5);
  await expect(tables.nth(1).locator('tbody tr')).toHaveCount(10);
  await expect(tables.nth(2).locator('tbody tr')).toHaveCount(6);
  await expect(tables.nth(2).locator('td.seal-code').first()).toHaveText(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
  await expect(file).toContainText('मीना');

  await page.locator('#bfLang').click();
  await expect(file).toContainText('Loan file for the bank');
  await expect(file).toContainText('Group health: 5/5');
  await expect(file).toContainText('Meena');
  await page.evaluate(() => { window.printed = 0; window.print = () => { window.printed++; }; });
  await page.locator('#bfPrint').click();
  expect(await page.evaluate(() => window.printed)).toBe(1);
});

test('a member\'s number is kept only when she agreed, and clearing the tick removes it', async ({ page, request }) => {
  await useSample(page, request);
  await page.goto('/#/members/s1');
  const phone = page.locator('#phone');
  const ok = page.locator('#phoneOk');
  await phone.fill('');
  await phone.dispatchEvent('change');
  await expect(ok).not.toBeChecked();
  await phone.fill('9876543210');
  await phone.dispatchEvent('change');
  await page.locator('#smsBtn').click();
  await expect(page.locator('#smsStatus')).toContainText('Ask her first');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('baithak.v5')).group.members.find((m) => m.id === 's1').phone)).toBe('');
  await ok.check();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('baithak.v5')).group.members.find((m) => m.id === 's1').phone)).toBe('9876543210');
  await ok.uncheck();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('baithak.v5')).group.members.find((m) => m.id === 's1').phone)).toBe('');
  await page.goto('/#/settings');
  await expect(page.locator('.privacy')).toContainText('only if she agrees');
});

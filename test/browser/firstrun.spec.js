// A new group from nothing, then the README's 60-second walkthrough for judges, step by step.
const { test, expect } = require('@playwright/test');
const { reset, serverState, saved, startMeeting, say, expectCash } = require('./helpers.js');

test('set up a group by typing, then the judges\' walkthrough works as the README says', async ({ page, request }) => {
  await reset(request, { empty: true });
  await page.goto('/');
  await page.locator('.ob-lang[data-lang="en"]').click();
  expect(await page.locator('#shell').evaluate((el) => el.inert)).toBe(true); // the app behind setup is out of Tab's and screen readers' reach
  await page.locator('#obNext').click();
  await page.locator('#obGroup input[name="name"]').fill('Test SHG');
  await page.locator('#obGroup input[name="village"]').fill('Indore');
  await page.locator('#obGroup input[name="interestRatePct"]').fill('36');
  await page.locator('#obNext').click();
  await expect(page.locator('#obGroup')).toBeVisible(); // 36% a month is refused; the form stays
  await page.locator('#obGroup input[name="interestRatePct"]').fill('2');
  await page.locator('#obGroup input[name="openingCash"]').fill('5000');
  await page.locator('#obNext').click();
  for (const name of ['Sunita', 'Rekha', 'Meena']) {
    await page.locator('#obNameInput').fill(name);
    await page.locator('#obNameInput').press('Enter');
  }
  await page.locator('#obNext').click();
  await expect(page.locator('#startForm')).toBeVisible(); // setup ends on the Meeting page, ready to start
  expect(await page.locator('#shell').evaluate((el) => el.inert)).toBe(false);
  await saved(page);
  const st = await serverState(request);
  expect(st.group.name).toBe('Test SHG');
  expect(st.group.members.map((m) => m.name)).toEqual(['Sunita', 'Rekha', 'Meena']);
  expect(st.group.openingCash).toBe(5000);

  // README, "For the judges", steps 2 to 4
  await startMeeting(page);
  await say(page, 'Sunita 100 bachat. Rekha 100 bachat. Meena ko do hazaar loan.');
  await expect(page.locator('#feed')).toContainText('Meena · loan ₹2,000');
  await expectCash(page, 3200);
  await say(page, 'Meena 200 byaaj');
  await expect(page.locator('#feed .note').last()).toBeVisible();
  await expectCash(page, 3200); // interest on a loan given today is not written down
  await say(page, 'baithak band');
  await page.locator('#countIn').fill('3100');
  await page.locator('#countIn').press('Enter');
  await expect(page.locator('#countOut')).toContainText('₹100 less than the books');
  await expect(page.locator('#countOut')).toContainText('Sunita');
});

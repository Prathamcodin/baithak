// Speech gets unusual names wrong. Found testing a group with "Soumy" and "Somi Ka Lover Saumya":
// Chrome wrote "Swami" and "Saumya". Baithak asks instead of guessing, a tap answers, and it learns.
const { test, expect } = require('@playwright/test');
const { reset, serverState, saved, startMeeting, say } = require('./helpers.js');

test('a misheard or sound-alike name is asked about with member buttons, and the answer is learned', async ({ page, request }) => {
  await reset(request, { empty: true });
  await page.goto('/');
  await page.locator('.ob-lang[data-lang="en"]').click();
  await page.locator('#obNext').click();
  await page.locator('#obGroup input[name="name"]').fill('Name test SHG');
  await page.locator('#obNext').click();
  for (const name of ['Prat', 'Soumy', 'Somi Ka Lover Saumya']) {
    await page.locator('#obNameInput').fill(name);
    await page.locator('#obNameInput').press('Enter');
  }
  await page.locator('#obNext').click();
  await startMeeting(page);

  // 1. "Swami" matches no one: Baithak asks, the members are buttons, the tap records it and keeps "swami"
  await say(page, 'Swami ne do hazar rupay jama kiye');
  const pick = page.locator('.pick-row').last();
  await expect(pick.locator('[data-pick]')).toHaveCount(3);
  await pick.locator('[data-pick]', { hasText: /^Soumy$/ }).click();
  await expect(page.locator('#feed')).toContainText('Soumy · saving ₹2,000');
  await expect(page.locator('#feed')).toContainText('“swami” is now kept as another way of saying Soumy.');
  await expect(page.locator('.pick-row')).toHaveCount(0);

  // a reload while the question waits (an app update, or Android closing the tab) keeps the buttons and the amount
  await say(page, 'Saumya ne 300 jama kiye');
  await expect(page.locator('.pick-row').last().locator('[data-pick]')).toHaveCount(2);
  await saved(page);
  await page.reload();
  await page.locator('.pick-row').last().locator('[data-pick]', { hasText: /^Soumy$/ }).click();
  await expect(page.locator('#feed')).toContainText('Soumy · saving ₹300');
  await expect(page.locator('.pick-row')).toHaveCount(0);

  // 2. next time "Swami" is Soumy straight away
  await say(page, 'Swami ne 100 jama kiye');
  await expect(page.locator('#feed')).toContainText('Soumy · saving ₹100');
  await expect(page.locator('.pick-row')).toHaveCount(0);

  // 3. "Saumya" sounds like two members: only those two are offered; saying the name answers
  await say(page, 'Saumya ne 500 jama kiye');
  await expect(page.locator('.pick-row').last().locator('[data-pick]')).toHaveCount(2);
  await say(page, 'Soumy');
  await expect(page.locator('#feed')).toContainText('Soumy · saving ₹500');

  await saved(page);
  let st = await serverState(request);
  const soumy = st.group.members.find((m) => m.name === 'Soumy');
  expect(soumy.aliases).toEqual(['swami']);
  expect(st.meeting.batches.flatMap((b) => b.entries).filter((e) => e.memberId === soumy.id).map((e) => e.amount)).toEqual([2000, 300, 100, 500]);
  expect(st.meeting.batches.flatMap((b) => b.entries).some((e) => e.memberId !== soumy.id)).toBe(false);

  // 4. her page shows what was learned, and it can be forgotten
  await page.goto(`/#/members/${soumy.id}`);
  await expect(page.locator('.aka')).toContainText('swami');
  await page.locator('[data-rm-alias="swami"]').click();
  await expect(page.locator('.aka')).toHaveCount(0);
  await saved(page);
  st = await serverState(request);
  expect(st.group.members.find((m) => m.name === 'Soumy').aliases).toEqual([]);
});

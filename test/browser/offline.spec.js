// The offline copy: the service worker installs, caches every app file whole, and the app opens with no network.
const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'allow' });

test('the offline copy installs with every file and opens the app with no network', async ({ page, context }) => {
  await page.goto('/#/home');
  const got = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    for (let i = 0; i < 50 && !(await caches.keys()).some((k) => /^baithak-v\d+$/.test(k)); i++) await new Promise((r) => setTimeout(r, 100));
    const name = (await caches.keys()).find((k) => /^baithak-v\d+$/.test(k));
    const files = name ? (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname) : [];
    return { active: Boolean(reg.active), name, files };
  });
  expect(got.active).toBe(true);
  expect(got.files).toEqual(expect.arrayContaining(['/boot.js', '/app.js', '/index.html', '/styles.css']));
  await page.reload(); // now controlled by the worker
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#view')).not.toBeEmpty();
  await context.setOffline(false);
});

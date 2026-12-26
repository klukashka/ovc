import assert from 'node:assert/strict';

export async function checkViewer(page, language, capture) {
  const ru = language === 'ru';
  const content = page.locator('#content');
  await content.waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('html').getAttribute('lang'), language);
  for (const width of [320, 360, 800, 1280]) {
    await page.setViewportSize({ width, height: 870 });
    for (const view of ['overview', 'monitor']) {
      const control = page.locator('#' + view);
      await control.click();
      assert.equal(await control.getAttribute('aria-pressed'), 'true');
      assert.equal(
        await page.locator('h1').innerText(),
        view === 'overview' ? (ru ? 'Обзор' : 'Overview') : ru ? 'Мониторинг' : 'Monitoring',
      );
      assert.equal(await content.locator('article').count(), 4);
      assert.equal(await page.locator('#hosts').isVisible(), view === 'monitor');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      if (width <= 360) {
        const nav = await page.locator('nav').boundingBox();
        assert.ok(nav && Math.abs(nav.y + nav.height - 870) < 2);
      }
      if (width === 360 || width === 1280) await capture(view, width);
    }
  }
  await page.locator('#meet').click();
  assert.equal(await page.locator('#meet').getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('#metric').innerText(), /Meet/);
  const theme = page.locator('#theme');
  const previous = await theme.getAttribute('aria-pressed');
  await theme.click();
  assert.notEqual(await theme.getAttribute('aria-pressed'), previous);
  await theme.click();
}

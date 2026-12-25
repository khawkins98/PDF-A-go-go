import { test, expect, type Page } from '@playwright/test';
import { expectInk, openFixture, renderMetrics, scrollToLastPage } from './viewer-performance';

const fixture = '/stress-test-large-pdf.html?debug';

async function heapMiB(page: Page) {
  return page.evaluate(() => {
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return memory ? memory.usedJSHeapSize / (1024 * 1024) : null;
  });
}

function checkGrowth(before: number | null, after: number | null, limit: number) {
  if (before !== null && after !== null) expect(after - before).toBeLessThan(limit);
}

async function displayedWidth(page: Page, number: number) {
  return page.locator(`canvas.pdfagogo-page-canvas[data-page="${number}"]`)
    .evaluate(el => el.getBoundingClientRect().width);
}

async function zoom(page: Page, key: '=' | '-' | '0', count = 1) {
  await page.locator('#pdfagogo-container').focus();
  await page.keyboard.down('Control');
  try {
    for (let i = 0; i < count; i++) await page.keyboard.press(key);
  } finally {
    await page.keyboard.up('Control');
  }
}

test('827-page PDF stays responsive through scrolling, zoom and return navigation', async ({ page }) => {
  const initial = await heapMiB(page);
  const metrics = await openFixture(page, fixture, 1);
  await expect(page.locator('.pdfagogo-page-total')).toHaveText('827');
  expect(metrics.initialRenderTime).toBeGreaterThanOrEqual(0);
  expect(metrics.initialRenderTime).toBeLessThan(1000);
  const loaded = await heapMiB(page);
  checkGrowth(initial, loaded, 100);

  const scrollMs = await scrollToLastPage(page, 827);
  expect(scrollMs).toBeLessThan(20000);
  const scrolled = await heapMiB(page);
  checkGrowth(loaded, scrolled, 100);

  // The final sheet is blank. Zoom in on the preceding page of credits.
  const input = page.locator('.pdfagogo-goto-page');
  await input.fill('826');
  await input.press('Enter');
  await expectInk(page, 826);
  const width = await displayedWidth(page, 826);
  await zoom(page, '=', 3);
  await expect.poll(async () => await displayedWidth(page, 826) / width).toBeCloseTo(1.3, 2);
  await expectInk(page, 826);
  checkGrowth(scrolled, await heapMiB(page), 50);

  const start = Date.now();
  for (const number of [414, 1]) {
    await input.fill(String(number));
    await input.press('Enter');
    await expectInk(page, number);
  }
  const navigationMs = Date.now() - start;
  expect(navigationMs).toBeLessThan(5000);
  const final = await renderMetrics(page);
  console.log({ ...final, scrollMs, navigationMs });
  expect(final.samples.length).toBeGreaterThan(0);
  const mean = final.samples.reduce((sum, duration) => sum + duration, 0) / final.samples.length;
  expect(final.averageHighResRenderTime).toBeCloseTo(mean);
  expect(final.averageHighResRenderTime).toBeLessThan(1000);
  checkGrowth(initial, await heapMiB(page), 200);
});

test('rapid keyboard zoom changes displayed size and resets to fit on an 827-page PDF', async ({ page }) => {
  await openFixture(page, fixture, 1);
  const width = () => displayedWidth(page, 1);
  const original = await width();
  const start = Date.now();
  await zoom(page, '=', 10);
  await expect.poll(async () => await width() / original).toBeCloseTo(2, 2);
  await zoom(page, '-', 10);
  await expect.poll(width).toBeCloseTo(original, 0);

  // Reset from a different size so an ignored shortcut cannot pass.
  await zoom(page, '=', 3);
  await expect.poll(width).toBeGreaterThan(original);
  await zoom(page, '0');
  await expect.poll(width).toBeCloseTo(original, 0);
  await expectInk(page, 1);
  expect(Date.now() - start).toBeLessThan(5000);
});

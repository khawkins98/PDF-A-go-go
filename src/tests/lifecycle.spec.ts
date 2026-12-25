import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  await page.route('**/host', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
      <script defer src="/pdf-a-go-go.js"></script>
      <div id="report" data-pdf-url="/example.pdf"></div>`
  }));
  await page.goto('/host');
});

test('destroying a pending load releases its worker before the PDF arrives', async ({ page }) => {
  let resume!: () => void;
  const held = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/example.pdf', async route => {
    if (route.request().method() === 'GET') await held;
    await route.continue();
  });
  const requested = page.waitForRequest(r => r.url().endsWith('/example.pdf') && r.method() === 'GET');
  const outcome = page.evaluate(() => (window as any).pdfagogo.default
    .initializeContainer(document.getElementById('report'))
    .then(() => 'loaded', (err: Error) => err.name));
  await requested;
  try {
    await expect.poll(() => page.workers().length).toBe(1);
    await page.evaluate(() => (window as any).pdfagogo.default.registry.destroyInstance('report'));
    await expect.poll(() => page.workers().length).toBe(0);
    expect(await outcome).toBe('AbortError');
  } finally {
    resume();
  }
  await expect(page.locator('#report')).toBeEmpty();
});

test('reinitializing the same container replaces the viewer and releases both workers on teardown', async ({ page }) => {
  const count = page.locator('#report .pdfagogo-page-total');
  await page.evaluate(async () => {
    await (window as any).pdfagogo.default.initializeContainer(document.getElementById('report'));
  });
  await expect(count).toBeVisible();
  await page.evaluate(async () => {
    const api = (window as any).pdfagogo.default;
    const previous = api.registry.getInstance('report');
    await api.initializeContainer(document.getElementById('report'), { pdfUrl: '/example_large.pdf' });
    // A previous owner may release its handle after the replacement is ready.
    api.registry.destroyInstance(previous);
  });
  await expect(count).toHaveText('827');
  await expect.poll(() => page.workers().length).toBe(1);
  await page.evaluate(() => (window as any).pdfagogo.default.registry.destroyAll());
  await expect.poll(() => page.workers().length).toBe(0);
  await expect(page.locator('#report')).toBeEmpty();
});

test('destroying a viewer waiting for an HTML redirect removes its frames and settles the load', async ({ page }) => {
  await page.route('**/waiting', route => route.fulfill({ contentType: 'text/html', body: 'Waiting for report' }));
  const outcome = page.evaluate(() => (window as any).pdfagogo.default
    .initializeContainer(document.getElementById('report'), { pdfUrl: '/waiting' })
    .then(() => 'loaded', (err: Error) => err.name));
  await expect(page.frameLocator('#report iframe').locator('body')).toHaveText('Waiting for report');
  await page.evaluate(() => (window as any).pdfagogo.default.registry.destroyInstance('report'));
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(await outcome).toBe('AbortError');
});

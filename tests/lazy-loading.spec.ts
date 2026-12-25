import { test, expect, type Page } from '@playwright/test';

async function openHost(page: Page, hash = '') {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().endsWith('/example.pdf')) requests.push(request.method());
  });
  await page.route('**/host', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
      <script defer src="/pdf-a-go-go.js"></script>
      <div style="height:300vh"></div>
      <div class="pdfagogo-container" id="appendix" data-pdf-url="/example.pdf" data-loading="lazy"></div>
      <div class="pdfagogo-container" id="eager" data-pdf-url="/pdf-a-go-go-showcase.pdf"></div>`
  }));
  await page.goto('/host' + hash);
  // A second PDF farther down the page loads immediately by default.
  await expect(page.locator('#eager .pdfagogo-page-total')).toHaveText(/\d+/);
  return requests;
}

test('an offscreen PDF starts only when approached and stays loaded after scrolling away', async ({ page }) => {
  const requests = await openHost(page);
  expect(requests).toEqual([]);
  expect(page.workers()).toHaveLength(1);
  const viewer = page.locator('#appendix');
  await viewer.scrollIntoViewIfNeeded();
  await expect(viewer.locator('.pdfagogo-page-total')).toHaveText('15');
  expect(requests).toContain('GET');
  await page.evaluate(() => window.scrollTo(0, 0));
  await viewer.scrollIntoViewIfNeeded();
  await expect(viewer.locator('.pdfagogo-goto-page')).toHaveValue('1');
  expect(page.workers()).toHaveLength(2);
});

for (const timing of ['initial', 'later']) {
  test(`${timing} page link starts the deferred viewer without manual scrolling`, async ({ page }) => {
    const hash = '#pdf-viewer-appendix-page-3';
    await openHost(page, timing === 'initial' ? hash : '');
    if (timing === 'later') await page.evaluate(h => { location.hash = h; }, hash);
    await expect(page.locator('#appendix .pdfagogo-goto-page')).toHaveValue('3');
  });
}

test('destroying a waiting embed prevents its download even when scrolled into view', async ({ page }) => {
  const requests = await openHost(page);
  await page.evaluate(() => (window as any).pdfagogo.default.registry.destroyInstance('appendix'));
  await page.locator('#appendix').scrollIntoViewIfNeeded();
  await expect(page.locator('#appendix')).toBeInViewport();
  expect(requests).toEqual([]);
});

test('removing a pending embed releases its registration', async ({ page }) => {
  const requests = await openHost(page);
  await page.locator('#appendix').evaluate(el => el.remove());
  await expect.poll(() => page.evaluate(() =>
    !!(window as any).pdfagogo.default.registry.getInstance('appendix'))).toBe(false);
  expect(requests).toEqual([]);
});

test('explicit initialization starts a waiting viewer immediately', async ({ page }) => {
  await openHost(page);
  await page.evaluate(async () => {
    await (window as any).pdfagogo.default.initializeContainer(document.getElementById('appendix'));
  });
  await expect(page.locator('#appendix .pdfagogo-page-total')).toHaveText('15');
  await expect(page.locator('#appendix')).not.toBeInViewport();
});

test('a scoped link loads only the selected lazy embed', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().endsWith('/example.pdf')) requests.push(request.method());
  });
  await page.route('**/collection', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
      <script defer src="/pdf-a-go-go.js"></script>
      <div style="height:300vh"></div>
      <div class="pdfagogo-container" data-pdf-url="/example.pdf" data-loading="lazy"></div>
      <div style="height:300vh"></div>
      <div class="pdfagogo-container" data-pdf-url="/pdf-a-go-go-showcase.pdf" data-loading="lazy"></div>`
  }));
  await page.goto('/collection#pdf-viewer-pdfagogo-container-1-page-2');
  await expect(page.locator('.pdfagogo-goto-page')).toHaveValue('2');
  expect(requests).toEqual([]);
  await page.locator('.pdfagogo-container').first().scrollIntoViewIfNeeded();
  await expect(page.locator('.pdfagogo-page-total').first()).toHaveText('15');
});

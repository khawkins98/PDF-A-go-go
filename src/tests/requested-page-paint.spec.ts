import { expect, test } from '@playwright/test';

for (const requestedPage of [1, 600]) {
  test(`navigation to first visible PDF tile on page ${requestedPage} of 827`, async ({ page }) => {
    test.setTimeout(90_000);
    const hash = requestedPage === 1 ? '' : `#pdf-page-${requestedPage}`;
    await page.goto('/stress-test-large-pdf.html?debug' + hash);
    const host = page.locator('#pdfagogo-container');
    const metrics = () => host.evaluate(el => (el as any).pdfViewer?.getPerformanceMetrics());
    await expect.poll(async () => (await metrics())?.requestedPagePaintMs, { timeout: 80_000 }).toBeGreaterThan(0);
    const sample = await metrics();
    expect(sample.requestedPage).toBe(requestedPage);
    await expect(host.locator('.pdfagogo-page-total')).toHaveText('827');
    expect(sample.initialRenderTime).toBeGreaterThan(0);
    console.log(JSON.stringify({ requestedPage, navigationToPaintMs: sample.requestedPagePaintMs,
      placeholderSetupAndQueueMs: sample.initialRenderTime }));
  });
}

test('queued and composited offscreen pages do not complete the visible paint metric', async ({ page }) => {
  await page.route('**/offscreen-embed', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
      <script defer src="/pdf-a-go-go.js"></script><div style="height:200vh"></div>
      <div id="report" class="pdfagogo-container" data-pdf-url="/example.pdf" data-debug="true"></div>`,
  }));
  await page.goto('/offscreen-embed');
  const host = page.locator('#report');
  await expect.poll(() => host.evaluate(el => (el as any).pdfViewer?.tileRenderer.getStats().tilesRendered)).toBeGreaterThan(0);
  expect(await host.evaluate(el => (el as any).pdfViewer.getPerformanceMetrics().requestedPagePaintMs)).toBeNull();
  await host.scrollIntoViewIfNeeded();
  await expect.poll(() => host.evaluate(el => (el as any).pdfViewer.getPerformanceMetrics().requestedPagePaintMs)).toBeGreaterThan(0);
});

test('a scoped link measures its target while an offscreen sibling stays pending', async ({ page }) => {
  await page.route('**/scoped-embed', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
      <script defer src="/pdf-a-go-go.js"></script>
      <section style="position:absolute;top:300vh;width:100%">
        <div id="summary" class="pdfagogo-container" data-default-page="2"
          data-pdf-url="/example.pdf" data-debug="true"></div>
      </section>
      <section><div id="appendix" class="pdfagogo-container"
        data-pdf-url="/example.pdf" data-debug="true"></div></section>`,
  }));
  await page.goto('/scoped-embed#pdf-viewer-appendix-page-3');
  const metrics = (id: string) => page.locator(id).evaluate(el =>
    (el as any).pdfViewer?.getPerformanceMetrics());
  await expect.poll(async () => (await metrics('#appendix'))?.requestedPagePaintMs).toBeGreaterThan(0);
  expect((await metrics('#appendix')).requestedPage).toBe(3);
  await expect(page.locator('#summary .pdfagogo-goto-page')).toHaveValue('2');
  expect(await metrics('#summary')).toMatchObject({ requestedPage: 2, requestedPagePaintMs: null });
  await page.locator('#summary').scrollIntoViewIfNeeded();
  await expect.poll(async () => (await metrics('#summary')).requestedPagePaintMs).toBeGreaterThan(0);
});

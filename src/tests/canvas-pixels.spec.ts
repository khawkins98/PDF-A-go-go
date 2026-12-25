import { expect, test } from '@playwright/test';
import path from 'node:path';

test.use({ viewport: { width: 900, height: 720 }, deviceScaleFactor: 2 });

for (const limit of [undefined, 1_000_000]) {
  test(`high DPI zoom preserves both ends of a page under the ${limit ?? 'default'} pixel limit`, async ({ page }) => {
    await page.route('**/report.pdf', route => route.fulfill({
      path: path.join(__dirname, 'fixtures/occurrences.pdf'), contentType: 'application/pdf'
    }));
    await page.route('**/host', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
        <script defer src="/pdf-a-go-go.js"></script>
        <div id="report" class="pdfagogo-container" data-pdf-url="/report.pdf"
          style="width:${limit ? 220 : 540}px" data-debug="true" ${limit ? 'data-max-canvas-pixels="' + limit + '"' : ''}></div>`
    }));
    await page.goto('/host');
    const host = page.locator('#report');
    const canvas = host.locator('.pdfagogo-page-canvas');
    const snapshot = () => canvas.evaluate((el: HTMLCanvasElement) => {
      const sample = document.createElement('canvas');
      sample.width = 306;
      sample.height = 396;
      const ctx = sample.getContext('2d')!;
      ctx.drawImage(el, 0, 0, 306, 396);
      // The Courier fixture has text at the top and near the bottom of the page.
      const ink = (y: number) => {
        const pixels = ctx.getImageData(20, y, 80, 20).data;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < 160) return true;
        }
        return false;
      };
      return { pixels: el.width * el.height, width: el.getBoundingClientRect().width, painted: ink(14) && ink(328) };
    });
    await expect.poll(async () => (await snapshot()).painted).toBe(true);
    const start = await snapshot();
    const budget = limit ?? 8_388_608;
    expect(start.pixels).toBeLessThanOrEqual(budget);
    await host.evaluate((el: any) => el.pdfViewer.setZoom(2.5, false));
    await expect.poll(async () => (await snapshot()).width).toBeCloseTo(start.width * 2.5, 0);
    // Wait for the higher-resolution render after the immediate CSS zoom.
    await expect.poll(async () => (await snapshot()).pixels).toBeGreaterThan(start.pixels);
    const storage = () => host.evaluate((el: any) => el.pdfViewer.getPerformanceMetrics().canvasBytes);
    await expect.poll(async () => (await storage()).fullPages).toBeGreaterThan(start.pixels * 4);
    await expect.poll(async () => (await snapshot()).painted).toBe(true);
    const zoomed = await snapshot();
    expect(zoomed.pixels).toBeLessThanOrEqual(budget);
    expect(zoomed.pixels).toBeGreaterThan(budget * 0.99);
    const usage = await storage();
    expect(usage.fullPages).toBeLessThanOrEqual(2 * budget * 4);
    expect(usage.tiles).toBeLessThanOrEqual(2 * budget * 4);
  });
}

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

    const input = host.getByRole('textbox', { name: 'Search in document' });
    await input.fill('beacon across');
    await input.press('Enter');
    // Match begins at (48, 124) in the 612 × 792 Courier fixture.
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => {
      const ctx = el.getContext('2d')!;
      const y = Math.round(el.height * (1 - 130 / 792));
      const row = ctx.getImageData(0, y, el.width, 1).data;
      for (let i = 0; i < row.length; i += 4) {
        if (row[i] > 200 && row[i + 1] > 200 && row[i + 2] < 60) {
          return Math.abs(i / 4 / el.width - 48 / 612) < 0.005;
        }
      }
      return false;
    })).toBe(true);
  });
}

test.describe('maximum zoom', () => {
  test.use({ viewport: { width: 750, height: 950 }, deviceScaleFactor: 1 });

  test.beforeEach(async ({ page }) => {
    await page.route('**/host', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
        <script defer src="/pdf-a-go-go.js"></script>
        <div id="report" class="pdfagogo-container" data-pdf-url="/example_large.pdf"
          style="width:733px"></div>`
    }));
    await page.goto('/host');
    const host = page.locator('#report');
    await expect(host.locator('.pdfagogo-page-total')).toHaveText('827');
    await expect(host.locator('.pdfagogo-text-layer[data-page="1"]')).toHaveText(/\S/);
  });

  test('jumping immediately after zoom paints the requested page at 500%', async ({ page }) => {
    const host = page.locator('#report');
    await host.evaluate((el: any) => {
      el.pdfViewer.setZoom(5);
      el.pdfViewer.goToPage(101, undefined, 'instant');
    });
    const target = host.locator('canvas[data-page="101"]');
    await expect.poll(() => target.evaluate((el: HTMLCanvasElement) => el.width / el.clientWidth)).toBeGreaterThan(3);
    await expect(host.locator('.pdfagogo-text-layer[data-page="101"]')).toHaveText(/\S/);
    await expect(target).toBeInViewport();
    const scale = await target.evaluate((el: HTMLCanvasElement) => el.getBoundingClientRect().width / el.clientWidth);
    expect(scale).toBeCloseTo(5, 2);
  });

  test('a distant page paints its last row when first visited at 500%', async ({ page }) => {
    const host = page.locator('#report');
    const first = host.locator('canvas[data-page="1"]');
    await host.evaluate((el: any) => el.pdfViewer.setZoom(5, false));
    await expect.poll(() => first.evaluate((el: HTMLCanvasElement) => el.width / el.clientWidth)).toBeGreaterThan(3);
    await host.evaluate((el: any) => el.pdfViewer.goToPage(101, undefined, 'instant'));
    const target = host.locator('canvas[data-page="101"]');
    await expect(target).toBeInViewport();
    await expect.poll(() => target.evaluate((el: HTMLCanvasElement) => {
      const sample = document.createElement('canvas');
      sample.width = 512;
      sample.height = 128;
      const ctx = sample.getContext('2d')!;
      ctx.drawImage(el, 0, el.height * 0.8, el.width, el.height * 0.2, 0, 0, 512, 128);
      const pixels = ctx.getImageData(0, 0, 512, 128).data;
      return pixels.some((channel, i) => i % 4 === 0 && pixels[i + 3] && channel < 160);
    })).toBe(true);
  });
});

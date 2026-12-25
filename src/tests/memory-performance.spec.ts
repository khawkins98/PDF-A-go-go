import { expect, test, type Page } from '@playwright/test';

const MiB = 1024 * 1024;

// Compare the viewer's estimate with the actual backing sizes in the document.
async function snapshot(page: Page) {
  return page.locator('#pdfagogo-container').evaluate(host => {
    const { canvasBytes, requestedPagePaintMs } = (host as any).pdfViewer.getPerformanceMetrics();
    const canvases = Array.from(host.querySelectorAll<HTMLCanvasElement>('.pdfagogo-page-canvas'));
    const display = canvases.reduce((sum, c) => sum + c.width * c.height * 4, 0);
    return { ...canvasBytes, requestedPagePaintMs, measuredDisplay: display };
  });
}

// These fixture pages contain dark text. A placeholder or a blank white
// composite can be visible and have its final dimensions before the PDF paints.
async function expectInk(page: Page, number: number) {
  const canvas = page.locator(`canvas.pdfagogo-page-canvas[data-page="${number}"]`);
  await expect(canvas).toBeInViewport();
  await expect.poll(() => canvas.evaluate((source: HTMLCanvasElement) => {
    const sample = document.createElement('canvas');
    sample.width = sample.height = 192;
    const ctx = sample.getContext('2d')!;
    ctx.drawImage(source, 0, 0, 192, 192);
    const pixels = ctx.getImageData(0, 0, 192, 192).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < 160) return true;
    }
    return false;
  })).toBe(true);
}

test('retained canvas storage stays bounded and a distant page repaints on return', async ({ page }) => {
  await page.goto('/stress-test-large-pdf.html?debug');
  await expect(page.locator('.pdfagogo-page-total')).toHaveText('827');
  await expectInk(page, 1);
  await expect.poll(async () => (await snapshot(page)).requestedPagePaintMs).toBeGreaterThan(0);
  const initial = await snapshot(page);
  expect(initial.display).toBe(initial.measuredDisplay);
  expect(initial.tiles).toBeGreaterThan(0);
  expect(initial.fullPages).toBeGreaterThan(0);
  expect(initial.total).toBe(initial.display + initial.tiles + initial.fullPages);
  expect(initial.total).toBeLessThan(50 * MiB);

  const input = page.locator('.pdfagogo-goto-page');
  for (const number of [21, 41, 61, 81, 101, 1]) {
    await input.fill(String(number));
    await input.press('Enter');
    await expectInk(page, number);
    // Allow idle cleanup to run. The two rendered pages and nearby placeholders
    // use about 60 MiB on the default Chromium viewport at DPR 1.
    await expect.poll(async () => (await snapshot(page)).total).toBeLessThan(100 * MiB);
  }
  const final = await snapshot(page);
  expect(final.measuredDisplay).toBe(final.display);
  expect(final.requestedPagePaintMs).toBe(initial.requestedPagePaintMs);
  console.log({ initial, final });
});

test('zooming changes backing resolution without losing the visible page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/stress-test-large-pdf.html?debug');
  await expectInk(page, 1);
  const host = page.locator('#pdfagogo-container');
  const width = () => host.locator('.pdfagogo-page-canvas').first().evaluate((el: HTMLCanvasElement) => el.width);
  const displayedWidth = () => host.locator('.pdfagogo-page-canvas').first()
    .evaluate(el => el.getBoundingClientRect().width);
  const original = await width();
  const originalDisplay = await displayedWidth();
  for (const zoom of [0.5, 1, 1.5, 2, 1]) {
    await host.evaluate((el: any, level) => el.pdfViewer.setZoom(level, false), zoom);
    await expect.poll(async () => await displayedWidth() / originalDisplay).toBeCloseTo(zoom, 2);
    if (zoom < 1) await expect.poll(width).toBeLessThan(original);
    else if (zoom === 2) await expect.poll(width).toBeGreaterThan(original);
    else await expect.poll(width).toBe(original);
    await expectInk(page, 1);
    const sample = await snapshot(page);
    expect(sample.measuredDisplay).toBe(sample.display);
    expect(sample.total).toBeLessThan(100 * MiB);
    console.log({ zoom, sample });
  }
});

test('late PDF pages do not refill evicted buffers after a rapid jump', async ({ page }) => {
  await page.goto('/stress-test-large-pdf.html?debug');
  await expectInk(page, 1);
  // Hold real PDF.js responses until the reader has left these pages.
  const gate = await page.evaluateHandle(() => {
    const pdf = (window as any).pdfagogo.default.registry.getInstance('pdfagogo-container').pdf;
    const getPage = pdf.getPage.bind(pdf);
    let release!: () => void;
    const paused = new Promise<void>(resolve => { release = resolve; });
    const waiting = new Set<number>();
    pdf.getPage = async (n: number) => {
      const result = await getPage(n);
      if (n >= 18 && n < 100) {
        waiting.add(n);
        await paused;
      }
      return result;
    };
    return { waiting, release };
  });
  const input = page.locator('.pdfagogo-goto-page');
  for (const n of [21, 41, 61, 81, 101]) {
    await input.fill(String(n));
    await input.press('Enter');
    if (n < 100) await expect.poll(() => gate.evaluate((g, num) => g.waiting.has(num), n)).toBe(true);
  }
  await expectInk(page, 101);
  // The initial display buffer shrinking signals idle cleanup.
  await expect.poll(() => page.locator('.pdfagogo-page-canvas').first()
    .evaluate((c: HTMLCanvasElement) => c.width)).toBeLessThan(100);
  await gate.evaluate(async g => {
    g.release();
    // Flush page promise continuations and the next composite.
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  });
  await expectInk(page, 101);
  expect((await snapshot(page)).total).toBeLessThan(100 * MiB);
  await input.fill('21');
  await input.press('Enter');
  await expectInk(page, 21);
});

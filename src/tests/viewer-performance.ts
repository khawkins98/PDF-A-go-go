import { expect, type Page } from '@playwright/test';

// These fixture pages contain dark text. A placeholder or a blank white
// composite can be visible and have its final dimensions before the PDF paints.
export async function expectInk(page: Page, number: number) {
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

export async function renderMetrics(page: Page) {
  return page.locator('#pdfagogo-container').evaluate(host => {
    const { initialRenderTime, requestedPagePaintMs, averageHighResRenderTime, highResUpgradeTimes } =
      (host as any).pdfViewer.getPerformanceMetrics();
    return { initialRenderTime, requestedPagePaintMs, averageHighResRenderTime,
      samples: Object.values<number>(highResUpgradeTimes) };
  });
}

export async function openFixture(page: Page, path: string, firstPage: number) {
  await page.goto(path);
  // On narrow screens the demo's menu precedes the viewer.
  await page.locator('.pdfagogo-scroll-container').scrollIntoViewIfNeeded();
  await expectInk(page, firstPage);
  await expect.poll(async () => (await renderMetrics(page)).requestedPagePaintMs).toBeGreaterThan(0);
  return renderMetrics(page);
}

export async function scrollToLastPage(page: Page, lastPage: number) {
  const scroller = page.locator('.pdfagogo-scroll-container');
  const start = Date.now();
  await scroller.evaluate(el => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
  await expect.poll(() => scroller.evaluate(el =>
    el.scrollTop > 0 && el.scrollHeight - el.clientHeight - el.scrollTop <= 1
  ), { timeout: 20000, intervals: [100] }).toBe(true);
  await expect(page.locator(`canvas.pdfagogo-page-canvas[data-page="${lastPage}"]`)).toBeInViewport();
  return Date.now() - start;
}

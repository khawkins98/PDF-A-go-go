import { test, expect, type Page } from '@playwright/test';
import { expectInk } from './viewer-performance';

function width(page: Page, number = 1) {
  return page.locator(`canvas.pdfagogo-page-canvas[data-page="${number}"]`)
    .evaluate(canvas => canvas.getBoundingClientRect().width);
}

async function expectZoom(page: Page, original: number, level: number, number = 1) {
  await expect.poll(async () => await width(page, number) / original).toBeCloseTo(level, 2);
  await expect.poll(() => page.locator('#pdfagogo-container')
    .evaluate((host: any) => host.pdfViewer.getZoom())).toBeCloseTo(level, 2);
}

test.describe('PDF-A-go-go Zoom Functionality', () => {
  test.beforeEach(async ({ page }) => {
    // The local showcase has three equal-sized pages with visible content.
    await page.goto('/');
    await page.locator('.pdfagogo-scroll-container').scrollIntoViewIfNeeded();
    await expectInk(page, 1);
  });

  test('keyboard zoom changes the page width in 10% steps and resets to fit', async ({ page }) => {
    const original = await width(page);
    await page.locator('#pdfagogo-container').focus();
    await expectZoom(page, original, 1);
    for (const level of [1.1, 1.2, 1.3]) {
      await page.keyboard.press('Control+=');
      await expectZoom(page, original, level);
    }
    await page.keyboard.press('Control+-');
    await expectZoom(page, original, 1.2);
    await page.keyboard.press('Control+0');
    await expectZoom(page, original, 1);
  });

  test('wheel scrolls normally and zooms only with Ctrl held', async ({ page }) => {
    const original = await width(page);
    const scroller = page.locator('.pdfagogo-scroll-container');
    await page.locator('#pdfagogo-container').focus();
    await scroller.hover();
    const before = await scroller.evaluate(el => el.scrollTop);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(before);
    await expectZoom(page, original, 1);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    await expectZoom(page, original, 1.1);
  });

  test('zoom stops at 25% and 500%', async ({ page }) => {
    const original = await width(page);
    await page.locator('#pdfagogo-container').focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press('Control+-');
    await expectZoom(page, original, 0.25);
    for (let i = 0; i < 50; i++) await page.keyboard.press('Control+=');
    await expectZoom(page, original, 5);
  });

  test('readers can scroll horizontally when zoomed', async ({ page }) => {
    const original = await width(page);
    await page.locator('#pdfagogo-container').focus();
    for (let i = 0; i < 15; i++) await page.keyboard.press('Control+=');
    await expectZoom(page, original, 2.5);
    const scroller = page.locator('.pdfagogo-scroll-container');
    await scroller.hover();
    const before = await scroller.evaluate(el => el.scrollLeft);
    await page.mouse.wheel(150, 0);
    await expect.poll(() => scroller.evaluate(el => el.scrollLeft)).toBeGreaterThan(before);
  });

  test('one keyboard shortcut emits one zoom event with the displayed percentage', async ({ page }) => {
    const original = await width(page);
    const reader = page.locator('#pdfagogo-container');
    await reader.focus();
    await reader.evaluate((host: any) => {
      (window as any).zoomEvents = [];
      host.pdfViewer.on('zoom', (event: unknown) => (window as any).zoomEvents.push(event));
    });
    await page.keyboard.press('Control+=');
    await expectZoom(page, original, 1.1);
    const events = await page.evaluate(() => (window as any).zoomEvents);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ level: 1.1, percentage: 110 });
  });

  test.describe('touch input', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

    test('spreading two fingers enlarges the visible PDF page', async ({ page }) => {
      const original = await width(page);
      const viewportScale = () => page.evaluate(() => window.visualViewport!.scale);
      const initialScale = await viewportScale();
      const box = (await page.locator('.pdfagogo-scroll-container').boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const fingers = (offset: number) => [{ x: x - offset, y, id: 1 }, { x: x + offset, y, id: 2 }];
      const session = await page.context().newCDPSession(page);
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(30) });
      for (const offset of [40, 50, 60]) {
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(offset) });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(() => width(page)).toBeGreaterThan(original * 1.1);
      expect(await viewportScale()).toBe(initialScale);
      await expectInk(page, 1);
    });
  });

  test('zoom stays at 120% when moving from page one to page two', async ({ page }) => {
    const original = await width(page);
    const input = page.locator('.pdfagogo-goto-page');
    await expect(input).toHaveValue('1');
    await page.locator('#pdfagogo-container').focus();
    await page.keyboard.press('Control+=');
    await page.keyboard.press('Control+=');
    await expectZoom(page, original, 1.2);
    await page.keyboard.press('ArrowDown');
    await expect(input).toHaveValue('2');
    await expectInk(page, 2);
    await expectZoom(page, original, 1.2, 2);
  });

  test('only a focused reader responds to keyboard zoom', async ({ page }) => {
    const original = await width(page);
    await page.locator('header a').first().focus();
    await page.keyboard.press('Control+=');
    await expectZoom(page, original, 1);
    await page.locator('.pdfagogo-scroll-container').click();
    await page.keyboard.press('Control+=');
    await expectZoom(page, original, 1.1);
  });
});

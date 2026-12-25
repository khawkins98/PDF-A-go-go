import { test, expect } from '@playwright/test';

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`zoom recovery keeps a deep-linked page visible with motion ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/stress-test-large-pdf.html#pdf-page-600');
    const reader = page.locator('#pdfagogo-container');
    const target = reader.locator('canvas[data-page="600"]');
    await expect(target).toBeInViewport();
    await expect(reader.locator('.pdfagogo-text-layer[data-page="600"]')).toHaveText(/\S/);
    const original = (await target.boundingBox())!.width;
    await reader.focus();
    await page.keyboard.press('Control+Equal');
    await expect.poll(async () => (await target.boundingBox())!.width).toBeGreaterThan(original * 1.08);
    await expect(target).toBeInViewport();
    const reset = reader.getByRole('button', { name: /110%.*reset zoom/i });
    await reset.click();
    await expect(reset).toBeHidden();
    await expect(reader).toBeFocused();
    await expect(target).toBeInViewport();
    expect((await target.boundingBox())!.width).toBeCloseTo(original, 0);
  });
}

test('reduced motion navigates immediately and the host can fit page or width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/stress-test-large-pdf.html');
  const reader = page.locator('#pdfagogo-container');
  await expect(reader.locator('.pdfagogo-text-layer[data-page="1"]')).toHaveText(/\S/);
  const position = await reader.evaluate((host: any) => {
    const viewer = host.pdfViewer;
    const scroller = host.querySelector('.pdfagogo-scroll-container');
    const canvas = host.querySelector('canvas[data-page="20"]');
    const top = () => canvas.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    viewer.goToPage(20);
    const afterJump = top();
    const original = canvas.getBoundingClientRect().width;
    viewer.setZoom(1.2);
    return { afterJump, ratio: canvas.getBoundingClientRect().width / original };
  });
  expect(Math.abs(position.afterJump)).toBeLessThan(2);
  expect(position.ratio).toBeCloseTo(1.2, 2);
  await expect(reader.locator('.pdfagogo-text-layer[data-page="20"]')).toHaveText(/\S/);
  for (const mode of ['page', 'width']) {
    const rect = await reader.evaluate((host: any, mode) => {
      host.pdfViewer.fitPage(mode);
      const scroller = host.querySelector('.pdfagogo-scroll-container');
      // The visible area excludes native scrollbars.
      const clip = scroller.getBoundingClientRect();
      const page = host.querySelector('canvas[data-page="20"]').getBoundingClientRect();
      return { top: page.top - clip.top, bottom: clip.top + scroller.clientHeight - page.bottom,
        left: page.left - clip.left, right: clip.left + scroller.clientWidth - page.right };
    }, mode);
    expect(rect.left).toBeGreaterThan(-2);
    expect(rect.right).toBeGreaterThan(-2);
    expect(rect.top).toBeGreaterThan(-2);
    if (mode === 'page') expect(rect.bottom).toBeGreaterThan(-2);
    else expect(rect.left + rect.right).toBeLessThan(3);
  }
});

test('replacing a viewer keeps one working set of keyboard and wheel controls', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const reader = page.locator('#pdfagogo-container');
  await expect(reader.locator('.pdfagogo-page-total')).toHaveText('3');
  await reader.evaluate(async host => {
    await (window as any).pdfagogo.default.initializeContainer(host);
  });
  const canvas = reader.locator('canvas[data-page="1"]');
  await expect(canvas).toBeVisible();
  await reader.scrollIntoViewIfNeeded();
  await reader.focus();
  await page.keyboard.press('Control+Equal');
  await expect(reader.getByRole('button', { name: /110%.*reset zoom/i })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(reader.locator('canvas[data-page="2"]')).toBeInViewport();
  expect(errors).toEqual([]);

  await reader.locator('.pdfagogo-scroll-container').hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect(reader.getByRole('button', { name: /120%.*reset zoom/i })).toBeVisible();
  expect(errors).toEqual([]);
});

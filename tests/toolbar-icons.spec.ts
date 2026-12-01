import { expect, test } from '@playwright/test';

for (const width of [360, 1280]) {
  test(`toolbar icons have visible SVG graphics at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/tests/accessibility-test.html#pdf-page-2');
    const toolbar = page.locator('.pdfagogo-toolbar');
    for (const name of ['outline', 'prev-page', 'next-page', 'download', 'fullscreen', 'share']) {
      const icon = toolbar.locator(`.pdfagogo-${name} svg`);
      await expect(icon).toBeVisible();
      const hasDrawing = await icon.evaluate(svg =>
        svg instanceof SVGSVGElement && svg.getBBox().width > 0 && svg.getBBox().height > 0
      );
      expect(hasDrawing, name).toBe(true);
    }
  });
}

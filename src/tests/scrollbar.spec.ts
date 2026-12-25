import { test, expect } from '@playwright/test';

test('scrollbar input reaches the PDF and edge wheels scroll the host', async ({ page }) => {
  await page.route('**/scrollbar-test.html', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
      <script defer src="/pdf-a-go-go.js"></script>
      <div class="pdfagogo-container" data-pdf-url="/example.pdf"
        style="width:640px;height:400px"></div><div style="height:200vh"></div>`,
  }));
  await page.goto('/scrollbar-test.html');
  await page.locator('.pdfagogo-page-canvas').first().waitFor();
  const scroller = page.locator('.pdfagogo-scroll-container');
  const top = () => scroller.evaluate(el => el.scrollTop);
  const metrics = await scroller.evaluate(el => {
    if (!(el instanceof HTMLElement)) throw new Error('Expected an HTML scroll container');
    const rect = el.getBoundingClientRect();
    return { left: rect.left, right: rect.right, y: rect.top + rect.height / 2,
      gutter: el.offsetWidth - el.clientWidth };
  });

  // Real wheel input reveals auto-hiding scrollbars and verifies center scrolling.
  const initial = await top();
  await page.mouse.move((metrics.left + metrics.right) / 2, metrics.y);
  await page.mouse.wheel(0, 80);
  await expect.poll(top).toBeGreaterThan(initial);
  const x = metrics.right - Math.max(3, metrics.gutter / 2);
  if (metrics.gutter > 0) {
    const before = await top();
    await page.mouse.click(x, metrics.y);
    await expect.poll(top).toBeGreaterThan(before);
  } else {
    // Overlay scrollbars have no DOM track. Verify the input path beneath it.
    expect(await scroller.evaluate((el, point) =>
      el.contains(document.elementFromPoint(point.x, point.y)), { x, y: metrics.y })).toBe(true);
  }

  for (const edge of ['left', 'right']) {
    await page.evaluate(() => window.scrollTo(0, 0));
    const box = await scroller.boundingBox();
    if (!box) throw new Error('Missing PDF scroll container');
    const inset = metrics.gutter + box.width * 0.025;
    await page.mouse.move(edge === 'left' ? box.x + inset : box.x + box.width - inset,
      box.y + box.height / 2);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  }
});

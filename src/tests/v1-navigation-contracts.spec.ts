import { expect, test } from '@playwright/test';

const fixture = '/tests/accessibility-test.html';

test('the public initializer returns the registered instance and accepts one-based pages', async ({ page }) => {
  // A host can load the bundle first and add its embed later.
  await page.route('**/manual-embed.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css"><script defer src="/pdf-a-go-go.js"></script><main></main>',
  }));
  await page.goto('/manual-embed.html');
  const initialized = await page.evaluate(async () => {
    const api = (window as any).pdfagogo.default;
    const host = document.createElement('div');
    host.id = 'manual-viewer';
    host.className = 'pdfagogo-container';
    document.querySelector('main')!.append(host);
    const viewer = await api.initializeContainer(host, { pdfUrl: '/example.pdf' });
    return {
      registered: viewer === api.registry.getInstance(host.id),
      pages: viewer.getPageCount(),
      current: viewer.getCurrentPage(),
    };
  });
  expect(initialized.registered).toBe(true);
  expect(initialized.pages).toBeGreaterThan(1);
  expect(initialized.current).toBe(1);

  await expect(page.locator('.pdfagogo-page-canvas').first()).toBeVisible();
  for (const target of [2, 1]) {
    await page.evaluate(n => (window as any).pdfagogo.default.registry.getInstance('manual-viewer').goToPage(n), target);
    await expect.poll(() => page.evaluate(() =>
      (window as any).pdfagogo.default.registry.getInstance('manual-viewer').getCurrentPage()
    )).toBe(target);
    await expect(page.locator('.pdfagogo-goto-page')).toHaveValue(String(target));
  }
});

test('opening a copied legacy share link restores page two in a fresh embed', async ({ page, context }) => {
  await page.goto(fixture);
  const input = page.locator('.pdfagogo-goto-page');
  await expect(input).toHaveValue('1');
  await input.fill('2');
  await input.press('Enter');
  await expect(page).toHaveURL(/#pdf-page-2$/);

  let copied = '';
  await page.exposeFunction('captureShare', (url: string) => { copied = url; });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (window as any).captureShare } });
  });
  await page.locator('.pdfagogo-share').click();
  await expect.poll(() => copied).toBe(page.url());

  const recipient = await context.newPage();
  await recipient.goto(copied);
  await expect(recipient.locator('.pdfagogo-goto-page')).toHaveValue('2');
  expect(await recipient.evaluate(() =>
    (window as any).pdfagogo.default.registry.getInstance('pdfagogo-container').getCurrentPage()
  )).toBe(2);
});

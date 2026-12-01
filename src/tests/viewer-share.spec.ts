import { expect, test } from '@playwright/test';

test('a shared link restores the second viewer on a query-dependent host', async ({ context, page }) => {
  const host = '/report?edition=2026&lang=en';
  await context.route('**/report?edition=2026&lang=en', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/pdf-a-go-go.css">
      <script defer src="/pdf-a-go-go.js"></script>
      <div class="pdfagogo-container" id="overview" data-default-page="2" data-pdf-url="/example.pdf"></div>
      <div class="pdfagogo-container" id="annex:β" data-pdf-url="/example.pdf"></div>`,
  }));
  await page.goto(host);
  const target = page.locator('[id="annex:β"]');
  const input = target.locator('.pdfagogo-goto-page');
  await expect(page.locator('#overview .pdfagogo-goto-page')).toHaveValue('2');
  await expect(target.locator('.pdfagogo-page-canvas').first()).toBeVisible();
  await input.fill('3');
  await input.press('Enter');
  const expected = new URL(host, page.url());
  expected.hash = encodeURIComponent('pdf-viewer-annex:β-page-3');
  await expect(page).toHaveURL(expected.href);

  let copied = '';
  await page.exposeFunction('capture', (url: string) => { copied = url; });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (window as any).capture } });
  });
  await target.locator('.pdfagogo-share').click();
  await expect.poll(() => copied).toBe(expected.href);

  const recipient = await context.newPage();
  await recipient.goto(copied);
  await expect(recipient.locator('[id="annex:β"] .pdfagogo-goto-page')).toHaveValue('3');
  await expect(recipient.locator('#overview .pdfagogo-goto-page')).toHaveValue('2');
  await expect(recipient.locator('[id="pdf-viewer-annex:β-page-3"]')).toHaveCount(1);
  await expect(recipient.locator('[id="annex:β"]')).toBeInViewport();
  await expect(recipient).toHaveURL(copied);
});

test('clipboard denial selects the link for manual copying without announcing success', async ({ page }) => {
  await page.goto('/tests/accessibility-test.html?lang=en');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: () => new Promise((_, reject) => {
        (window as any).denyCopy = () => reject(new Error('Permission denied'));
      }),
    } });
  });
  const button = page.locator('.pdfagogo-share');
  await button.click();
  await expect(button).toBeDisabled();
  await expect(page.locator('.pdfagogo-status-message')).toBeEmpty();
  await page.evaluate(() => (window as any).denyCopy());
  const fallback = page.getByRole('textbox', { name: 'Copy the selected link manually.' });
  await expect(fallback).toBeFocused();
  await expect(fallback).toHaveValue(page.url().split('#')[0] + '#pdf-page-1');
  await expect(page.locator('.pdfagogo-status-message')).toHaveText('Copy the selected link manually.');
  await expect(button).toBeEnabled();
});

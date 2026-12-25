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

test.describe('Passage sharing on a narrow phone', () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true });

  for (const [locale, action, instruction, dismiss] of [
    ['en', 'Copy passage link', 'Copy the selected link manually.', 'Close'],
    ['de', 'Link zur Textstelle kopieren', 'Kopieren Sie den ausgewählten Link manuell.', 'Schließen'],
  ]) {
    test(`keep the passage action readable and explain manual copying (${locale})`, async ({ page }) => {
      await page.route('**/phone', route => route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><meta name="viewport" content="width=device-width">
          <link rel="stylesheet" href="/pdf-a-go-go.css"><script defer src="/pdf-a-go-go.js"></script>
          <div style="padding:0 16px"><div class="pdfagogo-container" data-locale="${locale}"
            data-pdf-url="/pdf-a-go-go-showcase.pdf"></div></div>`,
      }));
      await page.goto('/phone');
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
      const input = page.locator('.pdfagogo-search-input');
      await input.fill('PDF');
      await input.press('Enter');
      const button = page.getByRole('button', { name: action });
      await expect(button).toBeInViewport({ ratio: 1 });
      const size = await button.evaluate(el => ({
        width: el.clientWidth, height: el.clientHeight, textWidth: el.scrollWidth, textHeight: el.scrollHeight,
      }));
      expect(size.height).toBeGreaterThanOrEqual(28);
      expect(size.textHeight).toBeLessThanOrEqual(size.height);
      expect(size.textWidth).toBeLessThanOrEqual(size.width);
      await button.tap();
      await expect(page.locator('label').filter({ hasText: instruction })).toBeInViewport({ ratio: 1 });
      const link = page.getByRole('textbox', { name: instruction });
      await expect(link).toBeFocused();
      await expect(link).toHaveValue(/#.*\?quote=/);
      expect(await link.evaluate((el: HTMLInputElement) => el.selectionStart === 0 &&
        el.selectionEnd === el.value.length)).toBe(true);
      await page.getByRole('button', { name: dismiss }).tap();
      await expect(link).toBeHidden();
      await expect(button).toBeFocused();
      await expect(input).toHaveValue('PDF');
      await button.tap();
      await expect(link).toBeFocused();
      await link.press('Escape');
      await expect(link).toBeHidden();
      await expect(button).toBeFocused();
    });
  }
});

test('changing the selected passage retires the previous manual link', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  const search = page.getByRole('textbox', { name: 'Search in document' });
  await search.fill('PDF');
  await search.press('Enter');
  const copy = page.getByRole('button', { name: 'Copy passage link' });
  const link = page.getByRole('textbox', { name: 'Copy the selected link manually.' });
  await copy.click();
  const first = await link.inputValue();
  const next = page.getByRole('button', { name: 'Next match' });
  await next.press('Enter');
  await expect(link).toBeHidden();
  await expect(next).toBeFocused();
  await copy.click();
  await expect(link).toBeVisible();
  expect(await link.inputValue()).not.toBe(first);
  await search.fill('no-such-result');
  await expect(link).toBeHidden();
  await expect(search).toBeFocused();
  await expect(page.getByText('No matches', { exact: true })).toBeVisible();
});

test('late clipboard denial never overrides a newer selection', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: {
    writeText: () => new Promise((_, reject) => {
      (window as any).denyCopy = () => reject(new Error('Permission denied'));
    }),
  } }));
  const search = page.getByRole('textbox', { name: 'Search in document' });
  await search.fill('PDF');
  await search.press('Enter');
  await page.getByRole('button', { name: 'Copy passage link' }).click();
  const next = page.getByRole('button', { name: 'Next match' });
  await next.press('Enter');
  await page.evaluate(() => (window as any).denyCopy());
  await expect(next).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Copy the selected link manually.' })).toBeHidden();
});

test('a phone recipient sees the selected passage without scrolling past the host introduction', async ({ browser }) => {
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const sender = await browser.newPage(phone);
  const recipient = await browser.newPage(phone);
  try {
    await sender.goto('/');
    await sender.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await sender.getByRole('textbox', { name: 'Search in document' }).fill('PDF');
    await sender.getByRole('button', { name: 'Next match' }).tap();
    await sender.getByRole('button', { name: 'Copy passage link' }).tap();
    const url = await sender.getByRole('textbox', { name: 'Copy the selected link manually.' }).inputValue();
    await recipient.goto(url);
    await expect(recipient.locator('.pdfagogo-search-result')).toHaveText(/^2 \/ /);
    await expect(recipient.locator('.pdfagogo-text-layer').getByText('An embeddable PDF viewer for the web')).toBeInViewport();
  } finally {
    await Promise.all([sender.close(), recipient.close()]);
  }
});

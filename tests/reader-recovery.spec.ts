import { test, expect } from '@playwright/test';

test('a failed search can be retried without reloading the document', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const input = page.getByRole('textbox', { name: 'Search in document' });
  await expect(input).toBeVisible();
  // Fail one extraction at the PDF.js boundary, then let the real PDF answer retries.
  await page.evaluate(() => {
    const pdf = (window as any).pdfagogo.default.registry.getInstance('pdfagogo-container').pdf;
    const getPage = pdf.getPage.bind(pdf);
    pdf.getPage = (n: number) => {
      if (n !== 3) return getPage(n);
      pdf.getPage = getPage;
      return Promise.reject(new Error("Page temporarily unavailable"));
    };
  });
  await input.fill('pdf');
  await input.press('Enter');
  const status = page.locator('.pdfagogo-search-result');
  await expect(status).toHaveText('Search failed');
  await expect(input).toHaveValue('pdf');
  await input.press('Enter');
  await expect(status).toHaveText(/1 \/ \d+/);
  expect(errors).toEqual([]);
});

test('small screens keep at most five text layers and restore text on return', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/stress-test-large-pdf.html');
  const layer = (n: number) => page.locator(`.pdfagogo-text-layer[data-page="${n}"]`);
  await expect(layer(1)).toHaveText(/\S/);
  const original = await layer(1).textContent();
  for (const n of [10, 20, 30, 40, 50, 60, 1]) {
    await page.evaluate(n => (window as any).pdfagogo.default.registry
      .getInstance('pdfagogo-container').viewer.goToPage(n, undefined, 'instant'), n);
    await expect(layer(n)).toHaveText(/\S/);
    await expect(layer(n)).toBeInViewport();
    expect(await page.locator('.pdfagogo-text-layer:has(span)').count()).toBeLessThanOrEqual(5);
  }
  expect(await layer(1).textContent()).toEqual(original);
});

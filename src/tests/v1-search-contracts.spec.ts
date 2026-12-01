import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/multi-instance.html');
  for (const id of ['viewer-a', 'viewer-b']) {
    await expect(page.locator(`#${id} .pdfagogo-page-canvas`).first()).toBeVisible();
  }
});

test('Enter and Shift+Enter visit the pages containing the search term', async ({ page }) => {
  const reader = page.locator('#viewer-a');
  const input = reader.locator('.pdfagogo-search-input');
  const result = reader.locator('.pdfagogo-search-result');
  const currentPage = reader.locator('.pdfagogo-goto-page');

  // The contents list and the section heading are on different pages of example.pdf.
  await input.fill('Pitfalls');
  await expect(result).toHaveText('1 / 2');
  await expect(currentPage).toHaveValue('1');
  await input.press('Enter');
  await expect(result).toHaveText('2 / 2');
  await expect(currentPage).toHaveValue('14');
  await input.press('Shift+Enter');
  await expect(result).toHaveText('1 / 2');
  await expect(currentPage).toHaveValue('1');
});

test('clearing one reader preserves the other reader’s active search', async ({ page }) => {
  const first = page.locator('#viewer-a');
  const second = page.locator('#viewer-b');
  const firstInput = first.locator('.pdfagogo-search-input');
  const secondInput = second.locator('.pdfagogo-search-input');
  const secondResult = second.locator('.pdfagogo-search-result');

  await firstInput.fill('Pitfalls');
  await expect(first.locator('.pdfagogo-search-result')).toHaveText('1 / 2');
  await firstInput.press('Enter');
  await expect(first.locator('.pdfagogo-search-result')).toHaveText('2 / 2');
  await secondInput.fill('disaster');
  await expect(secondResult).toHaveText(/^1 \/ \d+$/);
  await secondInput.press('Escape');
  await expect(secondInput).toHaveValue('');
  await expect(secondResult).toHaveText('');
  await expect(firstInput).toHaveValue('Pitfalls');
  await expect(first.locator('.pdfagogo-search-result')).toHaveText('2 / 2');
  await expect(first.locator('.pdfagogo-goto-page')).toHaveValue('14');
});

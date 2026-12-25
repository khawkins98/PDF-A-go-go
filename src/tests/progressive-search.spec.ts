import { test, expect, Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/report', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
      <script defer src="/pdf-a-go-go.js"></script>
      <div id="report" class="pdfagogo-container" data-show-share="true" data-pdf-url="/example.pdf"></div>`
  }));
  await page.goto('/report');
  await expect(page.getByRole('textbox', { name: 'Search in document' })).toBeVisible();

  // Hold a late page once, without changing any of the document's text.
  await page.evaluate(() => {
    const pdf = (window as any).pdfagogo.default.registry.getInstance('report').pdf;
    const getPage = pdf.getPage.bind(pdf);
    const gate = new Promise<void>((resolve, reject) => {
      (window as any).release = (fail: boolean) => fail ? reject(new Error('Read failed')) : resolve();
    });
    pdf.getPage = async (n: number) => {
      if (n === pdf.numPages) {
        pdf.getPage = getPage;
        await gate;
      }
      return getPage(n);
    };
  });
});

async function release(page: Page, fail = false) {
  await page.evaluate(fail => (window as any).release(fail), fail);
}

test('read and navigate early matches without wrapping or losing the selection', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'Search in document' });
  const result = page.locator('.pdfagogo-search-result');
  const copy = page.getByRole('button', { name: 'Copy passage link' });
  await input.fill('pdf');
  await input.press('Enter');
  await expect(result).toHaveText(/^1 \/ \d+\+$/);
  const partial = Number((await result.innerText()).split('/')[1].replace('+', ''));
  await expect(copy).toBeHidden();
  await expect(page.getByRole('button', { name: 'Previous match' })).toBeDisabled();
  await input.press('Shift+Enter');
  await expect(result).toHaveText(/^1 \/ /);
  await input.press('Enter');
  await expect(result).toHaveText(/^2 \/ \d+\+$/);
  await page.getByRole('button', { name: 'Previous match' }).press('Enter');
  await expect(input).toBeFocused();
  await expect(result).toHaveText(/^1 \/ /);
  await page.keyboard.press('Enter');
  await expect(result).toHaveText(/^2 \/ /);
  await release(page);
  await expect(result).toHaveText(/^2 \/ \d+$/);
  expect(Number((await result.innerText()).split('/')[1])).toBeGreaterThan(partial);
  await expect(copy).toBeVisible();
  await input.press('Shift+Enter');
  await input.press('Shift+Enter');
  const [current, total] = (await result.innerText()).split('/').map(Number);
  expect(current).toBe(total);
});

test('retry a scan that failed after displaying matches', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'Search in document' });
  const result = page.locator('.pdfagogo-search-result');
  await input.fill('pdf');
  await input.press('Enter');
  await expect(result).toHaveText(/^1 \/ \d+\+$/);
  await release(page, true);
  await expect(result).toHaveText('Search failed');
  await expect(page.getByRole('button', { name: 'Next match' })).toBeHidden();
  await input.press('Enter');
  await expect(result).toHaveText(/^1 \/ \d+$/);
});

test('a late result cannot overwrite a replacement search', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'Search in document' });
  const result = page.locator('.pdfagogo-search-result');
  await input.fill('notindocument');
  await input.press('Enter');
  await expect(result).toHaveText(/% searched/);
  await input.fill('pdf');
  await input.press('Enter');
  await expect(result).toHaveText(/^1 \/ \d+$/);
  await release(page);
  await input.press('Enter');
  await expect(result).toHaveText(/^2 \/ \d+$/);
});

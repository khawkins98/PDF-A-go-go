import { test, expect, type Page } from '@playwright/test';

async function open(page: Page, { id = 'guide', remember = true, pdf = 'example.pdf', hash = '' } = {}) {
  await page.route('**/reading', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css">
      <script defer src="/pdf-a-go-go.js"></script>
      <div id="${id}" class="pdfagogo-container" data-default-page="2"
        ${remember ? 'data-remember-page="true"' : ''} data-pdf-url="/${pdf}"></div>`
  }), { times: 1 });
  await page.goto('/reading' + hash);
  return page.locator('.pdfagogo-goto-page');
}

async function leaveOnPageSeven(page: Page, remember = true) {
  const input = await open(page, { remember });
  await expect(input).toHaveValue('2');
  await input.fill('7');
  await input.press('Enter');
  await expect(page.locator('canvas[data-page="7"]')).toBeInViewport();
  await page.goto('about:blank');
}

test('returning to the same report resumes reading unless a link selects another page', async ({ page }) => {
  await leaveOnPageSeven(page);
  await expect(await open(page)).toHaveValue('7');
  await expect(page.locator('canvas[data-page="7"]')).toBeInViewport();
  await page.goto('about:blank');
  await expect(await open(page, { hash: '#pdf-page-4' })).toHaveValue('4');
});

test('the default stays private and another viewer or PDF has its own position', async ({ page }) => {
  await leaveOnPageSeven(page, false);
  const state = await page.context().storageState();
  expect(state.origins.flatMap(origin => origin.localStorage)).toEqual([]);
  await expect(await open(page)).toHaveValue('2');
  await page.goto('about:blank');
  await leaveOnPageSeven(page);
  await expect(await open(page, { id: 'other' })).toHaveValue('2');
  await page.goto('about:blank');
  await expect(await open(page, { pdf: 'example_large.pdf' })).toHaveValue('2');
  await page.goto('about:blank');
  await expect(await open(page, { remember: false })).toHaveValue('2');
});

test('blocked storage does not prevent reading or following a page link', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Storage blocked', 'SecurityError'); }
  }));
  await expect(await open(page, { hash: '#pdf-page-5' })).toHaveValue('5');
  await expect(page.locator('canvas[data-page="5"]')).toBeInViewport();
});

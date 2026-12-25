import { expect, test } from '@playwright/test';
import path from 'node:path';

test.beforeEach(async ({ page }) => {
  await page.route('**/pdf-a-go-go-showcase.pdf', route => route.fulfill({
    path: path.join(__dirname, 'fixtures/occurrences.pdf'), contentType: 'application/pdf'
  }));
  await page.goto('/');
  await expect(page.locator('.pdfagogo-search-input').first()).toBeVisible();
});

test('Next and Previous select distinct regions, including two hits within one text item', async ({ page }) => {
  const reader = page.locator('#pdfagogo-container');
  const input = reader.locator('.pdfagogo-search-input');
  const result = reader.locator('.pdfagogo-search-result');
  const canvas = reader.locator('.pdfagogo-page-canvas').first();

  await reader.evaluate((el: any) => el.pdfViewer.setZoom(2, false));

  // Measure painted ink in normalized page coordinates, independent of resolution.
  const painted = () => canvas.evaluate((el: HTMLCanvasElement) => {
    const { width, height } = el;
    const pixels = el.getContext('2d')!.getImageData(0, 0, width, height).data;
    let left = width, top = height, bottom = -1, ink = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < 80 && pixels[i+1] < 80 && pixels[i+2] < 80) ink++;
      if (pixels[i] > 220 && pixels[i+1] > 220 && pixels[i+2] < 40) {
        const y = Math.floor(i / 4 / width);
        left = Math.min(left, (i / 4) % width);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    return { ink, left: left / width, top: top / height, bottom: bottom / height };
  });
  await input.fill('beacon');
  await expect(result).toHaveText('1 / 3');
  await expect.poll(async () => (await painted()).left).toBeCloseTo(48 / 612, 2);
  // Moving between hits on an already painted page should reuse the PDF pixels.
  const draws = await page.evaluateHandle(async () => {
    const pdf = (window as any).pdfagogo.default.registry.getInstance('pdfagogo-container').pdf;
    const first = await pdf.getPage(1);
    const render = first.render.bind(first);
    const count = { value: 0 };
    first.render = (options: unknown) => {
      count.value++;
      return render(options);
    };
    return count;
  });
  await reader.getByRole('button', { name: 'Next match' }).click();
  await expect(result).toHaveText('2 / 3');
  await expect.poll(async () => (await painted()).left).toBeCloseTo(115 / 612, 2);
  await reader.getByRole('button', { name: 'Next match' }).click();
  await expect(result).toHaveText('3 / 3');
  await expect.poll(async () => (await painted()).bottom).toBeGreaterThan(0.8);
  await expect.poll(() => reader.evaluate((el: HTMLElement) => {
    const page = el.querySelector('canvas')!.getBoundingClientRect();
    const clip = el.querySelector('.pdfagogo-scroll-container')!.getBoundingClientRect();
    const x = page.left + page.width * 72 / 612;
    const y = page.top + page.height * (1 - 124 / 792);
    return x >= clip.left && x < clip.right && y >= clip.top && y < clip.bottom;
  })).toBe(true);
  await reader.getByRole('button', { name: 'Previous match' }).click();
  await expect(result).toHaveText('2 / 3');
  await expect.poll(async () => (await painted()).left).toBeCloseTo(115 / 612, 2);

  await input.fill('across two');
  await expect(result).toHaveText('1 / 1');
  await expect.poll(async () => {
    const { top, bottom } = await painted();
    return bottom - top;
  }).toBeGreaterThan(0.035);

  await input.press('Escape');
  await expect.poll(async () => (await painted()).bottom).toBeLessThan(0);
  expect((await painted()).ink).toBeGreaterThan(0);
  expect(await draws.evaluate(count => count.value)).toBe(0);

  await input.fill('beacon');
  await input.press('Enter');
  await expect(result).toHaveText('1 / 3');
  const before = await canvas.evaluate((el: HTMLCanvasElement) => el.width);
  await reader.evaluate((el: any) => el.pdfViewer.setZoom(1, false));
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width)).toBeLessThan(before);
  await expect.poll(async () => (await painted()).left).toBeCloseTo(48 / 612, 2);
});

test('Escape during PDF text extraction leaves the search cleared', async ({ page }) => {
  const reader = page.locator('#pdfagogo-container');
  const input = reader.locator('.pdfagogo-search-input');
  const result = reader.locator('.pdfagogo-search-result');
  await reader.evaluate((el: any) => {
    const controller = el._pdfagogoInstance.searchController;
    const pdf = controller.pdf;
    const getPage = pdf.getPage.bind(pdf);
    const gate = new Promise<void>(resolve => { el.resumeExtraction = resolve; });
    pdf.getPage = async (n: number) => {
      await gate;
      return getPage(n);
    };
    const search = controller.search.bind(controller);
    controller.search = (query: string) => el.pendingSearch = search(query);
  });
  await input.fill('beacon');
  await input.press('Enter');
  await expect(result).toHaveText('...');
  await input.press('Escape');
  await reader.evaluate(async (el: any) => {
    el.resumeExtraction();
    await el.pendingSearch;
  });
  await expect(result).toBeEmpty();
  await expect(input).toHaveValue('');
  await expect(reader.locator('.pdfagogo-next-match-btn')).toBeHidden();
  expect(await reader.evaluate((el: any) => el._pdfagogoInstance.searchController.getMatchCount())).toBe(0);
});

test('warm searches skip known misses and forget them when the PDF changes', async ({ page }) => {
  const observations = await page.locator('#pdfagogo-container').evaluate(async (el: any) => {
    const controller = el._pdfagogoInstance.searchController;
    let extractions = 0;
    const documentWith = (str: string) => ({
      numPages: 1,
      getPage: async () => ({
        getTextContent: async () => {
          extractions++;
          return {
            items: [{ str, dir: 'rtl', transform: [1, 0, 0, 1, 0, 0], width: 100 }],
            styles: {}
          };
        },
        getViewport: () => ({})
      })
    });
    controller.setPdf(documentWith('אבגד'));
    await controller.search('אב');
    const rtlBox = controller.occurrences[0].highlights[0];
    await controller.search('new');
    const afterMiss = extractions;
    controller.setPdf(documentWith('new'));
    await controller.search('new');
    return { afterMiss, extractions, hits: controller.getMatchCount(), rtlBox };
  });
  expect(observations.afterMiss).toBe(1);
  expect(observations.extractions).toBe(2);
  expect(observations.hits).toBe(1);
  expect(observations.rtlBox.x).toBeGreaterThan(0);
  expect(observations.rtlBox.x + observations.rtlBox.width).toBeCloseTo(100);
});

test('destroy releases retained search state and cancels pending extraction', async ({ page }) => {
  const state = await page.locator('#pdfagogo-container').evaluate(async (el: any) => {
    const instance = el._pdfagogoInstance;
    const controller = instance.searchController;
    await controller.search('beacon');
    let reject!: (error: Error) => void;
    controller.pdf.getPage = () => new Promise((_, fail) => { reject = fail; });
    const search = controller.search('beacon');
    instance.destroy();
    reject(new Error('document destroyed'));
    await search;
    return [controller.pdf, controller.viewer, controller.tileManager,
      controller.getMatchCount(), controller._textCache.pages.size];
  });
  expect(state).toEqual([null, null, null, 0, 0]);
});

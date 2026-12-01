import { expect, test } from '@playwright/test';

// Small real PDFs, with survey paragraphs on separate lines. Reordering or editing
// paragraphs produces a new revision at the same host URL.
function surveyPdf(paragraphs: string[]) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${paragraphs.length} /Kids [${paragraphs.map((_, i) => (4 + 2 * i) + ' 0 R').join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'
  ];
  for (const paragraph of paragraphs) {
    const lines = paragraph.split('\n').map(line => `(${line}) Tj`);
    const content = `BT /F1 14 Tf 40 600 Td ${lines.join(' 0 -200 Td ')} ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length + 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  }
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const [i, object] of objects.entries()) {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n ');
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }
  const start = pdf.length;
  return Buffer.from(pdf + `xref\n0 ${offsets.length}\n${offsets.join('\n')}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
}

const north = 'North station: River level above warning threshold.';
const south = 'South station: River level within seasonal range.';
const measurements = north + '\n' + south;
const introduction = 'Annual survey of two monitoring stations.';

for (const revision of ['original', 'moved', 'replaced', 'ambiguous', 'shortened']) {
  test(`reopens a shared occurrence in the ${revision} survey`, async ({ page, context }) => {
    let paragraphs = [introduction, measurements];
    await context.route('**/survey.pdf', route => route.fulfill({
      contentType: 'application/pdf', body: surveyPdf(paragraphs)
    }));
    await context.route('**/survey?edition=annual', route => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><link rel="stylesheet" href="/pdf-a-go-go.css"><script defer src="/pdf-a-go-go.js"></script>
        <div id="summary" class="pdfagogo-container" data-pdf-url="/survey.pdf"></div>
        <div id="annex" class="pdfagogo-container" data-locale="de" data-pdf-url="/survey.pdf"></div>`
    }));
    await page.goto('/survey?edition=annual');
    const target = page.locator('#annex');
    await target.locator('.pdfagogo-search-input').fill('river level');
    await expect(target.locator('.pdfagogo-search-result')).toHaveText('1 / 2');
    await target.locator('.pdfagogo-next-match-btn').click();
    await expect(target.locator('.pdfagogo-search-result')).toHaveText('2 / 2');
    let copied = '';
    await page.exposeFunction('capture', (url: string) => { copied = url; });
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (window as any).capture }, configurable: true
    }));
    await target.locator('.pdfagogo-share').click();
    await expect.poll(() => copied).toBe(new URL('/survey?edition=annual#pdf-viewer-annex-page-2', page.url()).href);
    await target.getByRole('button', { name: 'Link zur Textstelle kopieren' }).click();
    await expect.poll(() => new URL(copied).hash).toContain('?quote=');

    if (revision === 'moved') paragraphs = ['Last season: River level stable.', introduction, measurements];
    if (revision === 'replaced') paragraphs = [introduction, north + '\nSouth station: River level exceeded the historical maximum.'];
    if (revision === 'ambiguous') paragraphs = [introduction, measurements, measurements];
    if (revision === 'shortened') paragraphs = [introduction];
    const recipient = await context.newPage();
    await recipient.goto(copied);
    const annex = recipient.locator('#annex');
    const counter = annex.locator('.pdfagogo-search-result');
    const pageNumber = annex.locator('.pdfagogo-goto-page');
    if (revision === 'original' || revision === 'moved') {
      const expected = paragraphs.length;
      await expect(counter).toHaveText(`${expected} / ${expected}`);
      await expect(pageNumber).toHaveValue(String(expected));
      await expect(annex.locator('.pdfagogo-text-layer').nth(expected - 1)).toContainText('within seasonal range.');
      await expect(annex.locator('.pdfagogo-search-input')).toHaveValue('River level');
      const canvas = annex.locator('.pdfagogo-page-canvas').nth(expected - 1);
      await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => {
        // River level begins after "South station: " in the Courier fixture.
        const x = Math.round(el.width * 170 / 612);
        const y = Math.round(el.height * (1 - 407 / 792));
        const [red, green, blue] = el.getContext('2d')!.getImageData(x, y, 1, 1).data;
        const bounds = el.getBoundingClientRect();
        const clip = el.closest('.pdfagogo-scroll-container')!.getBoundingClientRect();
        const center = bounds.top + y / el.height * bounds.height;
        return red > 180 && green > 180 && blue < 60 && center > clip.top && center < clip.bottom;
      })).toBe(true);
      await annex.locator('.pdfagogo-search-input').press('Shift+Enter');
      await expect(counter).toHaveText(`${expected - 1} / ${expected}`);
    } else {
      const fallbackPage = revision === 'shortened' ? 1 : 2;
      await expect(annex.getByText(`Die genaue Textstelle wurde nicht gefunden. Seite ${fallbackPage} wird angezeigt.`)).toBeVisible();
      await expect(pageNumber).toHaveValue(String(fallbackPage));
      await expect(counter).toBeEmpty();
    }
    await expect(recipient.locator('#summary .pdfagogo-goto-page')).toHaveValue('1');
    await expect(recipient.locator('#summary .pdfagogo-search-input')).toBeEmpty();
  });
}

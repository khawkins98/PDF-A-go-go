import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';

test('a standalone host can serve the viewer folder and its own PDF', async ({ page }) => {
  const files = readdirSync('dist/viewer');
  expect(files.sort()).toEqual([
    'NOTICES.txt', 'pdf-a-go-go.css', 'pdf-a-go-go.js', 'pdf-a-go-go.js.LICENSE.txt',
    'pdf-a-go-go.worker.js', 'pdf-a-go-go.worker.js.LICENSE.txt'
  ]);
  const notices = readFileSync('dist/viewer/NOTICES.txt', 'utf8');
  for (const file of ['LICENSE', 'licenses/Lucide.txt', 'node_modules/pdfjs-dist/LICENSE', 'node_modules/events/LICENSE', 'node_modules/webpack/LICENSE']) {
    expect(notices).toContain(readFileSync(file, 'utf8'));
  }

  // Serve only the integration example, one document and the packaged files.
  const server = createServer((req, res) => {
    const url = req.url || '';
    if (url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html>
        <link rel="stylesheet" href="/assets/viewer/pdf-a-go-go.css">
        <script defer src="/assets/viewer/pdf-a-go-go.js"></script>
        <div class="pdfagogo-container" data-pdf-url="/report.pdf"></div>`);
    } else if (url === '/report.pdf') {
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      res.end(readFileSync('src/examples/pdf-a-go-go-showcase.pdf'));
    } else if (files.some(file => url === '/assets/viewer/' + file)) {
      const type = url.endsWith('.js') ? 'text/javascript' : url.endsWith('.css') ? 'text/css' : 'text/plain';
      res.writeHead(200, { 'Content-Type': type });
      res.end(readFileSync('dist/viewer/' + url.split('/').pop()));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing local server port');
    const origin = 'http://127.0.0.1:' + address.port;
    await page.goto(origin);
    await expect(page.locator('.pdfagogo-page-total')).toHaveText('3');
    await expect(page.locator(".pdfagogo-scroll-container")).toHaveCSS("overflow-y", "auto");
    await expect(page.locator('.pdfagogo-text-layer').first()).toContainText('PDF-A-go-go');
    expect(page.workers().map(worker => worker.url())).toContain(origin + '/assets/viewer/pdf-a-go-go.worker.js');
    await page.getByRole('textbox', { name: 'Search in document' }).fill('PDF');
    await expect(page.locator('.pdfagogo-search-result')).toHaveText(/^1 \/ \d+$/);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

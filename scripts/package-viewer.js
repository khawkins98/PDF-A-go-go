// Webpack cleans dist/ before every production build. Keep the existing public
// paths and give self-hosters a matching set without the demos or test PDFs.
const { copyFileSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');

const notices = [
  ['PDF-A-go-go', 'LICENSE'],
  ['Lucide and Feather icons (https://github.com/lucide-icons/lucide/blob/main/LICENSE)', 'licenses/Lucide.txt'],
  ['PDF.js (Mozilla Foundation), bundled and minified', 'node_modules/pdfjs-dist/LICENSE'],
  ['EventEmitter', 'node_modules/events/LICENSE'],
  ['Webpack runtime', 'node_modules/webpack/LICENSE']
];
const contents = notices.map(([label, file]) => label + '\n\n' + readFileSync(file, 'utf8'));
writeFileSync('dist/NOTICES.txt', contents.join('\n\n'));

mkdirSync('dist/viewer', { recursive: true });
for (const name of [
  'pdf-a-go-go.css',
  'pdf-a-go-go.js',
  'pdf-a-go-go.js.LICENSE.txt',
  'pdf-a-go-go.worker.js',
  'pdf-a-go-go.worker.js.LICENSE.txt',
  'NOTICES.txt'
]) {
  copyFileSync('dist/' + name, 'dist/viewer/' + name);
}

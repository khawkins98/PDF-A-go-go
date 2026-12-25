// Check the inline links and ATX headings used in this repository's Markdown.
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path/posix');

function checkLinks(files, read) {
  const targets = new Set(files);
  for (const file of files) {
    for (let dir = dirname(file); !targets.has(dir); dir = dirname(dir)) {
      targets.add(dir);
    }
  }
  const anchors = new Map();
  const links = [];
  const errors = [];
  for (const file of files) {
    if (!/\.md$/i.test(file)) continue;
    const ids = new Set();
    anchors.set(file, ids);
    let fence;
    for (const [index, line] of read(file).split(/\r?\n/).entries()) {
      if (fence) {
        if (line.trim().startsWith(fence)) fence = undefined;
        continue;
      }
      fence = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
      if (fence) continue;
      const heading = line.match(/^ {0,3}#{1,6}\s+(.+)/);
      if (heading) {
        const label = heading[1].trim().replace(/\s+#+$/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
        const base = label.toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-');
        let id = base;
        for (let n = 1; ids.has(id); n++) id = base + '-' + n;
        ids.add(id);
      }
      const text = line.replace(/`[^`]*`/g, '');
      for (const [, href] of text.matchAll(/\]\(([^\s)]+)/g)) {
        if (!/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) links.push({ file, line: index + 1, href });
      }
    }
  }

  for (const { file, line, href } of links) {
    const [path, fragment] = href.split('#');
    const location = file + ':' + line + ' ' + href;
    try {
      const name = decodeURIComponent(path.split('?')[0]);
      const base = name.startsWith('/') ? '.' : dirname(file);
      const target = name ? join(base, name).replace(/\/$/, '') : file;
      if (!targets.has(target)) errors.push(location + ' (missing file)');
      else if (fragment && anchors.has(target) && !anchors.get(target).has(decodeURIComponent(fragment))) {
        errors.push(location + ' (missing heading)');
      }
    } catch (error) {
      if (!(error instanceof URIError)) throw error;
      errors.push(location + ' (invalid URL encoding)');
    }
  }
  return errors;
}

if (require.main === module) {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const errors = checkLinks(new Set(files), file => readFileSync(file, 'utf8'));
  errors.forEach(error => console.error(error));
  if (errors.length) process.exitCode = 1;
}

module.exports = { checkLinks };

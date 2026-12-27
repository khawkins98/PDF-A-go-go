# Contributing

Thanks for your interest. PDF-A-go-go is a lightweight embeddable PDF viewer built on PDF.js — a single script-tag + `<div>` deploy story is the goal, so contributions that preserve that experience are most welcome.

## Filing issues

Open an issue at https://github.com/khawkins98/PDF-A-go-go/issues. Useful detail:

- Browser + OS, with a console log if there's an error.
- A small repro PDF if possible (or a public URL of one).
- Whether you're embedding via the script tag, importing the UMD, or running the dev server.
- For visual issues, before/after screenshots and the viewer URL.

## Proposing changes

Branch from `main` for current v2 work. Open a draft PR while you iterate.

### Local setup

Use Node.js 26 and Yarn Classic 1.22.22 to match CI. The locked dependencies
allow Node.js 22.x starting at 22.18, 24.x, and 26 or later.
From the repository root, run

```sh
yarn install --frozen-lockfile
yarn playwright install --with-deps chromium firefox webkit
```

Run `yarn dev` to preview the viewer at <http://localhost:9000>. Stop the dev
server before running `yarn test`, which builds the viewer and starts its own
server on the same port. Run `yarn size` after the build to check bundle limits.

Commit the updated `yarn.lock` with intentional dependency changes.

### Git hooks

`yarn install` sets `core.hooksPath` to `.githooks` for this repository. This
replaces the default hook lookup, so personal hooks in `.git/hooks` and Husky
hooks will no longer run here. To enable the tracked hooks manually, run
`git config core.hooksPath .githooks`.

- [pre-commit](.githooks/pre-commit) runs `git diff --cached --check`. Fix any
  reported whitespace errors or conflict markers and stage your changes again.
- [commit-msg](.githooks/commit-msg) checks the subject and flags automated
  attribution footers. Keep human co-author credits.

Neither hook edits your files. CI checks the PR title and whitespace, runs
`yarn tsc` and checks inline links to local files, directories and Markdown headings. To check links
locally, run `node scripts/check-links.js` after staging new files.

## Documentation homes

Keep README focused on a working first embed, material adoption limits and useful
next steps. `EMBEDDING.md` owns integration recipes and hosting/CSP instructions;
`DOCUMENTATION.md` owns API/configuration defaults and architecture. Update the
relevant home and link to it rather than repeating the full account. Preserve
credits and historical entries in CHANGELOG/IMPROVEMENTS. Check changed examples
against source and the built bundle; a shorter README alone is not validation.

## What to watch when editing

The CLAUDE.md file is the canonical list. The most important ones:

- **Source is vanilla JS; tests are TypeScript.** Don't convert source files in `src/assets/js/` to TypeScript or introduce framework patterns.
- **PDF.js is v6.x.** Check examples against the v6 API before using them.
- **0-based vs 1-based pages.** Internal `currentPage` and `go_to_page()` are 0-based. Public `goToPage()` (on both `ScrollablePdfViewer` and `ViewerInstance`) is 1-based. Don't conflate them.
- **CSS is plain CSS** — no preprocessor, no modules. It's copied through by CopyPlugin.
- **Scope hoisting stays disabled** in the webpack production build — re-enabling causes `pdfjs-dist` module-registry collisions.
- **HTML partials** use `<!-- @@NAV@@ -->` / `<!-- @@HEAD@@ -->` placeholders injected at build time via CopyPlugin transforms (not a template engine).

## Branch and commit style

Choose a descriptive branch name such as `fix/double-spread-mode`. Use
Conventional Commits for commit subjects and PR titles, for example
`fix(search): highlight the selected match`. The scope is optional. Add
`!` before the colon for a breaking change.

The [subject check](scripts/check-message.js) accepts `build`, `chore`, `ci`,
`docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style` and `test`.
Git-generated merge, revert and autosquash subjects are allowed locally.
The PR title becomes the default squash commit subject. In the description,
explain what changes for readers or contributors and how you checked it.

## Review

Best-effort, no SLA — this is a personal project. PDF-rendering bug reports with a repro PDF are usually fast to triage.

## License

MIT. See [LICENSE](LICENSE).

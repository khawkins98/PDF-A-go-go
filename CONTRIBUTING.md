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

Use Node.js 22.18 or later in the 22.x series, or Node.js 24 or newer, with
Yarn Classic 1.22.22. From the repository root, run

```sh
yarn install --frozen-lockfile
yarn playwright install --with-deps chromium firefox
```

Run `yarn dev` to preview the viewer at <http://localhost:9000>. Stop the dev
server before running `yarn test`, which builds the viewer and starts its own
server on the same port. Run `yarn size` after the build to check bundle limits.

Commit the updated `yarn.lock` with intentional dependency changes.

### Git hooks

`yarn install` sets `core.hooksPath` to `.githooks`, enabling the tracked commit
message check. It rejects AI/agent co-author trailers and generated-attribution
footers while allowing human co-authors. To enable it manually:

```sh
git config core.hooksPath .githooks
```

This replaces Git's normal `.git/hooks` lookup; existing personal hooks or Husky
will not run while that path is configured. Read [the hook](.githooks/commit-msg)
for its exact matching rules.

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

- Branches: descriptive, e.g. `chore/cleanup-and-yarn-migration`, `fix/double-spread-mode`.
- Commits: Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`) — match recent history.

## Review

Best-effort, no SLA — this is a personal project. PDF-rendering bug reports with a repro PDF are usually fast to triage.

## License

MIT. See [LICENSE](LICENSE).

# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project aims to follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Releases are tagged in git (`v1.5`, `v1.6`, …); the `package.json` version is
realigned with the tag as of 1.6.0.

## [2.1.0] - 2026-12-25

### Reading and sharing

- Search starts showing matches while the rest of the document loads. A
  trailing `+` means the count can grow. Readers can retry a failed search.
- Passage links bring the match into view on phones. If clipboard access
  fails, the viewer explains how to copy the selected link.
- Zoom in on a long report and select the zoom percentage to reset without
  losing your page. Navigation respects reduced motion.
- Distant pages release canvas memory and restore selectable text on return.
  At high zoom, a page canvas uses up to 8,388,608 pixels by default.
  Fine details can look softer beyond that limit.

### Upgrading an embed

- Existing embeds still load immediately and leave reading history off.
  Use [the embedding guide](EMBEDDING.md) to enable `data-loading="lazy"`
  or `data-remember-page="true"` for individual viewers.
- Self-hosters should deploy the whole [viewer folder](EMBEDDING.md#hosting-and-content-security-policy)
  to keep the PDF.js 6.5.438 worker, script and stylesheet together.
  The original top-level files remain available.
- Hosts can call `viewer.fitPage()` or `viewer.fitPage('width')` after
  initialization. If your app replaces or destroys a viewer while
  `initializeContainer()` is pending, handle the rejected `AbortError`.
- Contributors should follow [local setup](CONTRIBUTING.md#local-setup)
  for the updated Node.js requirements, Git hooks and WebKit tests.

## [2.0.1] - 2026-12-01

- Restore missing page navigation, outline, download and share icons in the
  viewer toolbar on mobile and desktop. [#51](https://github.com/khawkins98/PDF-A-go-go/pull/51)

## [2.0.0] - 2026-12-01

Existing script-tag embeds and single-viewer `#pdf-page-N` links continue to
work. Self-hosted sites should upgrade the JavaScript, stylesheet and PDF.js
worker together. [Upgrade an existing v1 embed](EMBEDDING.md#upgrading-an-existing-v1-embed)

### Reading and sharing

- Page sharing preserves the host query string and targets the intended viewer
  on multi-PDF pages. If clipboard access fails, readers can copy the link
  manually. [#43](https://github.com/khawkins98/PDF-A-go-go/pull/43)
- Readers can copy a link to the selected search occurrence. On a revised
  PDF, the viewer uses the quote and its surrounding text to locate the passage
  or opens the saved page with an explanation.
  [#47](https://github.com/khawkins98/PDF-A-go-go/pull/47)
- Search counts individual occurrences, including repeated hits on a page. Next
  and Previous highlight the selected occurrence and scroll it into view. API
  consumers can still use `matchPages` for the distinct pages containing a hit.
  [#42](https://github.com/khawkins98/PDF-A-go-go/pull/42)
- Screen readers can navigate numbered headings and paragraphs on rendered PDF
  pages with fully mapped structure tags. Untagged pages retain selectable text
  in extraction order. [#45](https://github.com/khawkins98/PDF-A-go-go/pull/45)
- Desktop Firefox users can operate the native PDF scrollbar. Scrolling the
  wheel at either viewer edge still scrolls the host page.
  [#41](https://github.com/khawkins98/PDF-A-go-go/pull/41)

### Performance and builds

- On the 827-page fixture, repeat searches for “liquefaction” fell from 1.76 s
  to 29 ms and returned the same 71 occurrences. Cached page text added about
  4 MiB to the retained renderer JavaScript heap on this fixture.
  [#50](https://github.com/khawkins98/PDF-A-go-go/pull/50)

- Deep links jump directly to the requested page. On the 827-page demo, the
  median time to the first visible tile on page 600 fell from 9.38 s in v1.9.0
  to 0.62 s in the v2 candidate across five fresh Chrome sessions per version.
  Debug metrics expose this estimate as `requestedPagePaintMs`.
  [Release comparison](https://github.com/khawkins98/PDF-A-go-go/issues/37#issuecomment-7321331890)
  · [Metric definition](DOCUMENTATION.md#first-visible-pdf-content-on-the-requested-page)
- Builds install the versions recorded in `yarn.lock`. Pull requests to the
  integration branch run the production build, browser tests and bundle budgets.
  [#40](https://github.com/khawkins98/PDF-A-go-go/pull/40)

## [1.9.0] - 2026-08-31

### Added

- Bundled German (`de`) locale pack, plus a `data-locale` attribute / `locale`
  option to apply a language pack in one step. The first shipped translation,
  validated by a fluent German speaker. Overrides layer as English defaults →
  locale pack → `data-strings` → `strings` option, so a bundled locale can be
  adjusted per key. Unknown locale codes warn and stay English. Add more locales
  in `src/assets/js/locales.js`.
- Multilingual demo page (`multilingual.html`) with a language switcher
  (English, bundled German, and a custom French string set) that re-renders the
  viewer live.

## [1.8.0] - 2026-08-31

### Added

- Internationalization (i18n) of the interface. Every user-facing label —
  toolbar tooltips/aria-labels, page and zoom announcements, search UI, loading
  and error text, the keyboard-shortcuts panel, and the outline panel — is now
  translatable. Supply overrides via a `data-strings` JSON attribute or the
  `strings` option to `initializeContainer()`; omitted keys fall back to the
  English defaults, and invalid `data-strings` JSON degrades gracefully (with a
  console warning). Interpolated strings use `{token}` placeholders. The full
  key list lives in `src/assets/js/strings.js`. No bundled locale packs — you
  supply the translations.

### Security

- The loading and error UIs are now built with DOM APIs instead of `innerHTML`,
  so a translated `loading`/error string cannot inject markup. The error
  screen's "open directly" link sanitizes `data-pdf-url` (http/https only),
  preventing a `javascript:`-scheme or attribute-breakout link. `resolveStrings`
  ignores inherited and non-string override values.

## [1.7.0] - 2026-08-31

### Added

- Outline / table-of-contents panel. A toolbar toggle opens an overlay panel
  listing the PDF's bookmarks (nested sub-entries included); clicking an entry
  navigates to that page. The toggle only appears when the document actually
  has an outline, so PDFs without bookmarks are unaffected. Opt out with
  `data-show-outline="false"`. Keyboard-operable (Escape closes and restores
  focus to the toggle) and built with DOM APIs (no `innerHTML`).

## [1.6.0] - 2026-08-31

### Fixed

- Share ("copy link") button now produces the correct `#pdf-page-N` fragment
  for the current page (was off by one).
- Multi-instance search isolation: highlights are scoped per viewer instead of
  a shared global, so searching in one viewer no longer highlights another.
- PDF loader probes the content type with a `HEAD` request instead of a second
  full `GET`, so a direct PDF is no longer downloaded twice. Ambiguous HEAD
  responses fall back to `GET`, preserving HTML-redirect detection.
- No longer rasterizes and discards a full-page canvas for every page on the
  tile-rendering path (memory/CPU win, largest on big documents).
- Window/document event listeners are removed on `destroy()` (no leaks in
  single-page-app / multi-instance teardown).
- `data-momentum="0"` is now respected instead of being coerced to the default.
- Overlapping searches (e.g. a debounced live search firing while an
  Enter-triggered search is still running) no longer corrupt the shared result
  arrays, which previously duplicated pages and inflated the match count.
- Match navigation reflects the current match counter even when the page scroll
  side-effect is slow or fails, fixing an intermittent test failure.

### Added — accessibility (WCAG 2.1 AA)

- Keyboard focus is never invisible; removed hundreds of nameless per-page
  canvas tab stops on large documents.
- Search results and "Link copied" are announced to screen readers via
  `role="status"`.
- Implemented the advertised `Ctrl+F` shortcut, made the resize grip
  keyboard-operable, and added fullscreen focus management.
- `prefers-reduced-motion` support, larger touch targets, improved hint-text
  contrast, and `prefers-color-scheme` auto-dark theming.

### Changed

- Consolidated the two search implementations onto `SearchController`;
  `search.js` is now a thin UI layer.
- Removed the unreachable legacy render/cleanup path and the unused `init()`
  export. Programmatic embedders should use `initializeContainer()` / the
  auto-init path.

### Removed

- Dead code: legacy offscreen-page cleanup branch, `_renderAllPages` /
  `_updateVisiblePages` guards, and an empty webpack `afterEmit` hook.

### Tooling

- Added a `commit-msg` git hook (in `.githooks/`, auto-wired via the `prepare`
  script) that blocks AI/agent co-author trailers and machine-generated
  attribution lines while leaving genuine human commits untouched.
- Dev-dependency bumps: `@playwright/test`, `webpack`, `webpack-cli`,
  `webpack-dev-server`, `start-server-and-test`.
- CI now runs build + test on pull requests (not just pushes to `main`), so
  failures are caught before merge; deploy still runs only on `main`.
- CI enforces a gzipped bundle-size budget (`yarn size`, a dependency-free
  check) to catch size regressions.

### Security

- The toolbar and the accessibility-instructions panel are built with DOM APIs
  instead of HTML-string concatenation / `innerHTML`, minimizing the XSS
  surface (icon SVGs are static, trusted markup parsed without `innerHTML`).

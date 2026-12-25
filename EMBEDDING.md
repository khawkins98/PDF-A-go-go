# Embed and configure a PDF

Start with the [complete embed snippet](README.md#embed-a-pdf). Add the following
attributes to that container; load the CSS and script once per page. The
[configuration reference](DOCUMENTATION.md#configuration-options) owns the full
option/default list, and [API reference](DOCUMENTATION.md#api-reference) covers
JavaScript methods.

## Open to a specific page with a toolbar

```html
<div class="pdfagogo-container"
  data-pdf-url="./handbook.pdf"
  data-default-page="5"
  data-show-search="true"
  data-show-page-selector="true"
  data-show-download="true"
  data-show-fullscreen="true"
  data-show-share="true"></div>
```

## Defer an offscreen PDF

For a report lower down the page, reserve the usual viewer space and delay
the PDF request and worker startup until the reader approaches it.

```html
<div class="pdfagogo-container" id="appendix"
  data-pdf-url="./appendix.pdf" data-loading="lazy"></div>
```

Page and passage links targeting this viewer start it immediately. So does
an explicit call to `pdfagogo.default.initializeContainer`. The registry can
cancel a waiting viewer with `destroyInstance('appendix')`. Removing its
container before loading also cancels it. Omit `data-loading` to keep the
default eager behavior. The viewer requires `IntersectionObserver` for page
rendering in either mode.

## Dark theme for a dashboard

```html
<div class="pdfagogo-container"
  data-pdf-url="./analytics.pdf"
  data-theme="dark"
  data-show-toolbar="true"></div>
```

## Translating the interface

German is bundled. Set `data-locale="de"`:

```html
<div class="pdfagogo-container" data-pdf-url="./document.pdf" data-locale="de"></div>
```

To supply another language or override individual labels, pass JSON in
`data-strings`; omitted keys retain the locale pack or English defaults:

```html
<div class="pdfagogo-container" data-pdf-url="./document.pdf"
  data-strings='{"nextPage":"Page suivante","pageAnnouncement":"Page {current} sur {total}"}'></div>
```

Keep `{token}` placeholders in translations. In a single-quoted HTML attribute,
escape apostrophes as `&#39;`; otherwise the browser closes the attribute early.
For JavaScript overrides, precedence and the full string list, see
[the internationalization reference](DOCUMENTATION.md#internationalization-i18n).
The [multilingual demo](https://www.allaboutken.com/PDF-A-go-go/multilingual.html)
shows language switching.

## Multiple PDFs on the same page

Each viewer gets its own state, so zoom and search in one don't affect the other:

```html
<div id="chapter-one" class="pdfagogo-container" data-pdf-url="./chapter-1.pdf"></div>
<div id="chapter-two" class="pdfagogo-container" data-pdf-url="./chapter-2.pdf"></div>
```

## Resume reading on this device

For a long report, choose a stable, non-sensitive viewer ID and opt in to
saving the last page. A shared page or passage link takes priority over the
saved page, which takes priority over `data-default-page`.

```html
<div class="pdfagogo-container" id="annual-report"
  data-pdf-url="./report.pdf" data-remember-page="true"></div>
```

By default the viewer saves nothing. When enabled, it stores the page number
in the host origin’s `localStorage`, keyed by viewer ID and PDF fingerprint.
This persists across visits until site data is cleared. Leave the option off
on shared devices or when reading history is sensitive. If storage is blocked,
the viewer follows links and otherwise opens at its configured starting page.

## Link directly to a page

For a single viewer, append a one-based page number, such as
`docs.html?edition=2026#pdf-page-42`. Share preserves the host query string.

On a page with several viewers, give each container a unique, stable HTML
`id`. For example, the Share button for page 3 of a container with
`id="appendix"` copies `docs.html?edition=2026#pdf-viewer-appendix-page-3`.
Other viewers keep their configured starting pages. Automatically initialized
containers without explicit IDs use their position in document order, so
reordering them can change the destination of an old link.

If the browser blocks clipboard access, Share selects the link in a text
field for manual copying. The `copyLinkManually` string localizes its label
and screen-reader announcement.

### Share a passage

Search the PDF, use Next or Previous to select the occurrence, then choose
**Copy passage link** in the search controls. The toolbar’s **Share link**
button still copies the current page. Both actions preserve the host query
string and use the same clipboard fallback.

A passage link includes the selected quote, short excerpts of surrounding text on
either side, a PDF fingerprint and its original page and offset in the URL
fragment. Anyone receiving the link can read the quote and context. Opening
it brings the viewer into view and highlights the passage. If a revised PDF has one
exact match for the quote and its context, the viewer follows it to its new
page. If the context changed or matches several passages, the viewer opens
the saved page and displays a localized explanation. If that page was removed,
it opens the last available page. Customize the labels with `sharePassage`
and `passageUnavailable` (which accepts `{page}`).

## Upgrading an existing v1 embed

Keep your stylesheet, deferred script and `.pdfagogo-container` markup. For
self-hosted installations, replace the JS, CSS and worker together from the same
build. Existing single-viewer links such as `report.html#pdf-page-3` continue
to open page 3. Preserve the host URL, its fragment and the PDF's page numbering
when migrating. To share with a recipient still running v1, use a single-viewer
host and its page link. Passage links and viewer-specific links require v2.
Public `goToPage(3)` also uses one-based page numbers.

Search counters now refer to individual occurrences. Integrations that need
the distinct matching pages can continue to read `matchPages` on the search controller.

## Hosting and content security policy

After [local setup](CONTRIBUTING.md#local-setup), run `yarn build` and copy
the whole `dist/viewer/` folder to your site. It contains the viewer,
stylesheet, matching PDF.js worker and license notices. Replace the folder
as a unit on upgrades. The existing top-level build paths still work.

If you publish the folder at `/assets/viewer/` and your PDF at `/report.pdf`,
add the following to your page.

```html
<link rel="stylesheet" href="/assets/viewer/pdf-a-go-go.css">
<script defer src="/assets/viewer/pdf-a-go-go.js"></script>
<div class="pdfagogo-container" data-pdf-url="/report.pdf"></div>
```

Serve the page over HTTP(S). Keep the worker beside the bundle or configure
`data-worker-url` explicitly. PDFs on another origin need CORS permission
from that host.

For a same-origin bundle, worker and PDF, start with the directives below and
merge them with your site's policy:

```text
script-src 'self' blob:;
worker-src 'self' blob:;
connect-src 'self';
img-src 'self' blob: data:;
style-src 'self' 'unsafe-inline';
```

Allow each external origin you use: the bundle host in `script-src`, the
stylesheet host in `style-src`, and PDF hosts in `connect-src`. If
`data-worker-url` points to a separate origin, allow that worker/module origin
in `script-src` too and serve the worker with CORS headers that permit your page.
A `connect-src` allowance alone does not authorize the worker's module import.
These directives are a recipe, not a policy tested for every host or embedding
environment.

PDF.js uses a Blob worker for a cross-origin worker script, so `worker-src` and
`script-src` permit `blob:`. Rendered tiles and icon inlining need `blob:`/`data:`
images. Toolbar layout currently needs inline styles; if your site cannot allow
`'unsafe-inline'`, use a separately hosted iframe with a policy that allows the
viewer. See [the worker/download reference](DOCUMENTATION.md#worker--downloads)
for configuration.

## Keyboard and browser checks

Focus the viewer before using `Ctrl/Cmd` plus `+`, `-` or `0` to zoom/reset.
Arrow keys change pages. See [accessibility](DOCUMENTATION.md#accessibility) for
focus and screen-reader behavior. Touch devices also support pinch zoom.

The automated suite uses Chromium. Test your intended Firefox/Safari versions,
mobile devices, CSP and cross-origin PDF host before shipping an integration;
this guide does not establish exact minimum browser versions.

# Browser validation in minimal Linux sandboxes

The `@sparticuz/chromium` npm package includes `al2023.tar.br` with NSS libraries. When its Chromium
executable reports missing `libnspr4.so`/`libnss3.so`, inflate that archive with the package's `inflate`
function and run Playwright with `LD_LIBRARY_PATH=/tmp/al2023/lib` and `CHROMIUM_PATH=/tmp/chromium`.
The package is only a local test aid; do not add it to runtime dependencies.

## Headless glyph fonts

Minimal containers ship almost no fonts, so unicode icon codepoints (⌖ ⇄ ↻ ◫ ✳) render as tofu
squares in headless screenshots while real desktops fall back to symbol fonts. Do not replace UI
glyphs because a sandbox screenshot shows squares — verify via aria-label/title assertions or a
font with coverage. In-page canvas drawing is unaffected.

## Per-gear ink sums saturate at the receiver

With the empty-gear rule, a painted gear that overlaps an empty one keeps its own buffer sum near
zero while a Living source feeds it: the drain forwards everything the step after it lands. Any
check that "ink is growing" must sum across all surfaces (or watch the feeding source's output),
never the painted gear alone.

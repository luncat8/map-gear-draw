# Browser validation in minimal Linux sandboxes

The `@sparticuz/chromium` npm package includes `al2023.tar.br` with NSS libraries. When its Chromium
executable reports missing `libnspr4.so`/`libnss3.so`, inflate that archive with the package's `inflate`
function and run Playwright with `LD_LIBRARY_PATH=/tmp/al2023/lib` and `CHROMIUM_PATH=/tmp/chromium`.
The package is only a local test aid; do not add it to runtime dependencies.

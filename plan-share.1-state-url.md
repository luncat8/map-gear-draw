# share.1 state url

copy the full scene state (minus ink arrays) as a URL; paste a URL to rebuild it.

## copy

- payload: {v: 1, settings (gears/render/ink/tool namespaces), gears: [{x, y, r, omega, parent}...], camera: {x, y, scale}}
- numbers rounded to 2 decimals; ink buffers are never included — a shared scene starts unpainted.
- json -> base64url -> location.hash = 's=...' -> full URL to clipboard.
- no clipboard API on file:// -> fall back to a readonly input with the URL selected for manual copy.
- button lives in the gui.1 panel header.

## paste

- on boot: if location.hash holds s=..., rebuild from it instead of generating — settings applied, gears placed,
	camera restored, ink empty.
- panel input: paste a URL any time -> apply immediately, same path as boot.
- unknown v: ignore the hash, generate normally, one console line.

## files

- share.js — serialize/parse/apply. edit for the payload.
- gears.js — expose buildFrom(data), the same path regenerate uses internally.
- gui.js — copy button + paste input.

## validation

manual pass:
- copy -> reload -> paste the same URL: identical layout, ratios and speeds (0.1 notch check), camera restored, no ink.
- copy -> tweak counts -> paste: settings revert to the copied ones.
- round-trips on file:// and on served http.

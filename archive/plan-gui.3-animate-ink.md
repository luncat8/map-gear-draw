# plan gui.3 — animate mode swaps the envelope editor and the ink picker

## intent

The Animate checkbox is the brush's shape-mode switch: animated brushes paint their envelope
(palette colors, sampled sizes), static brushes paint their own ink color at a fixed size. The
panel shows only the editor that matches the mode, and the palette circles serve both modes.

## behavior

- `#brush-animate` reflects the edited brush (slot or selected Living source). The envelope editor
  (`#envelope-panel`) is visible exactly when that brush is animated; the Ink color row
  (`#brush-color-row`) exactly when it is static.
- The palette circles (`#brush-swatches`) live outside the envelope panel so both modes reach them:
  animated they color the selected envelope element (Off circle included); static they set the
  brush's ink color and the Off circle hides (nothing to switch off).
- One `guiAnimateStatus()` syncs checkbox and visibility; it runs from the animate change handler
  and from `guiToolStatus` (slot, tool and selection switches), so the panel always matches the
  edited brush.

## details

- style.css gains one global `[hidden] { display: none !important; }`. Author display rules
  (`.color-row` flex, button grids) outrank the UA hidden sheet per element, which forced
  per-selector patches (`.preset-load-row [hidden]`, `.panel section[hidden]` — both removed).
- `brushEditorTick` skips preview and playhead work while the envelope is hidden; the preview
  snaps forward after a tick gap over 1 s instead of replaying every missed 33 ms step.
- Fill keeps using the edited brush's static color in both modes; in animate mode that is the
  slot's own color, shown by its slot chip.

## manual pass

- Toggle Animate: envelope editor and ink picker swap, circles row stays put.
- Static mode: click circles — ink color follows, pressed ring moves, Off circle gone.
- Animated mode: circles color the selected element, Off circle returns.
- Slot and Living-source switches re-sync checkbox, panel and pressed states.

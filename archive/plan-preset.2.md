# preset.2 — non-destructive export and parameter differences

## Export isolation

Reference-layout generation uses its own items, edges, groups and count containers. Preserve and restore live container identities, generation settings, pending profile state and ink texture resolution, including when reference generation throws. Copying presets, downloading files and generating links must not replace gear objects or invalidate material maps, selected gears or Living targets.

## Parameter differences

Save & share provides two actions: **Skip previous** remembers the current parameters as an in-memory baseline; **Copy difference** compares against that baseline without advancing it. The latter is disabled until a baseline exists.

Differences are JSON objects mapping explicit paths, including zero-based array indices, to new values. Equal-length arrays compare individual parameters; resized arrays are reported whole so insertions and deletions are unambiguous. If an optional object field disappears, report its containing object. The output is intended for chat, not preset import.

Comparison captures scene settings, geometry, camera and Living configuration. Exclude gear angles, elapsed time, rendered material and active tool/slot selection. Clipboard denial falls back to selected text in the existing share field. Empty differences show feedback without overwriting the clipboard.

## Blue brush envelope

Both tool defaults and preset defaults use two segments: 806 ms at size 40 in palette color 1, followed by 1474 ms from size 40 to 44 with color null (skip). Other brush parameters and explicitly configured Living envelopes remain unchanged.

## Manual pass list

- Paint a gear, select it and place Living sources; Copy JS, Save .js and Copy link must leave the drawing and selection intact.
- Set a baseline while running, edit one envelope duration and copy; only that path and new value should appear.
- Copy again, then reset the baseline; repeated copies retain the changes, while the reset yields no changes.
- Deny clipboard permission and verify the fallback text can be selected and copied.
- Check button fit and brush envelope timing on desktop and mobile.

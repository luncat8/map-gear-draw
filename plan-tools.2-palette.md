# tools.2 — Universal brushes, palette and rhythm editor

## Surface

A standalone, file-friendly workspace lives at `prototypes/brush-lab/index.html`. It has three interchangeable layouts with a shared in-memory session:

- **Atelier**: brush library on the left, playground in the center, dedicated editor on the right.
- **Console**: dark workspace, left library and full-width editor/timeline dock beneath the playground.
- **Folio**: horizontal preset shelf and palette, left editor and right playground. On narrow screens the editor precedes the playground.

The original application's runtime and settings remain independent. Layout choice is addressable over HTTP with `?design=atelier`, `?design=console` or `?design=folio`. Switching layouts preserves edits, marks, sources, selection and playback time. Reloading creates a fresh library; Export brushes downloads the library as JSON. Export is not an import/persistence feature.

## Universal brush object

The library starts with six independent brush objects, six distinct editable palette colors, random size/flow/edge properties, and a 400 ms color / 800 ms off loop per brush.

```
Brush {
  id, name,
  size: 4..100,
  flow: 5..100,
  edge: soft | firm,
  color: palette index,
  timeline: {
    enabled,
    segments: [{duration: milliseconds, color: palette index | null}]
  }
}
LivingSource {gear, x, y, brushId}
```

The active manual tool and all Living sources resolve a library object, not copied settings. Editing that object changes every linked source. A palette edit changes every zone or base color referencing that palette index. Base color is used for continuous painting when rhythm is bypassed; animated zones retain their explicit color assignments.

## Rhythm interaction

- A single proportional bar contains color and hatched off zones. A playhead shows the global simulation phase.
- Select a zone to set its duration or palette color, including Off / no paint.
- Drag a divider to change the two adjacent durations without changing the loop length.
- Focus a divider and use arrow keys for 10 ms steps, Shift for 100 ms, Home/End to clamp to a limit.
- Split the selected zone into two, alternating color/off. Maximum eight zones.
- Remove a zone by merging its duration into a neighbor; retain at least one zone.
- Zone minimum: 50 ms; duration quantization: 10 ms; loop maximum: 30,000 ms.
- Loop length rescales durations, retaining minimums and the requested total.
- Bypass rhythm for continuous base color. Pause freezes rotation, Living output and animation time; manual clicks still sample that frozen time.

All tools share a global simulation clock. New sources join the existing phase; changing a brush does not restart its rhythm. Ink already painted retains its original colors. Clear ink retains sources; Remove sources retains marks and presets. Reduced-motion preference starts playback paused.

## Playground boundary

Five illustrative rotating circles demonstrate manual and Living stamping; three linked Living sources start in the scene. Static introductory marks illustrate the composition. This isolated playground does not implement the main simulation's mechanical groups, overlap transfer, selection, pan/zoom or state URL encoding.

## Validation

Automated: model invariants and exact boundary samples, shared brush identity, pointer/keyboard timeline changes, zone/color edits, manual off gating, Living placement, JSON download, file/HTTP boot, mobile touch, reduced motion, and layout-switch state retention. Check widths 340–1920 px for horizontal overflow.

Manual pass: compare all three layouts; drag dividers on desktop/touch; verify the rhythm reads clearly with several zones; test very small/large/soft/firm strokes; check shared edits on multiple Living sources; evaluate phone panel order, text contrast and keyboard focus.

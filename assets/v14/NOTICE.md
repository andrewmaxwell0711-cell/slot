# Crystal Casino V14 — 3D gem showcase
Decorative Three.js preview (3 drums, faceted gems) from the V14 pack. Presentation only: it is never a result display
and is aria-hidden. The real reels, meters and message strip remain the accessible, authoritative UI.

Adaptations from the pack (see renderer.mjs and crystalPreview.js):
- Three.js is imported from our shared jsDelivr +esm three@0.170.0 URL, not `build/three.module.js`.
- Unknown symbol names do **not** default to diamond (that would show a pale gem for wilds, scatters, or a typo and
  could be read as a result). Unmapped / idle gems use a neutral charcoal.
- setSymbols is only called after the server result has been rendered, and only on a net win (payout > total bet),
  with an explicit server-id → colour map. Losses, pushes and pre-result states stay idle.
- Skipped on reduced motion, Save-Data, the Low preset, no WebGL, themed slots, or when the V9 lobby / 3D roulette
  canvas is already live. Disposed on navigation. Quality is capped at Medium on phones.

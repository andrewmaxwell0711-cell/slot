// V19 (adapted). Presentation only: would recolour SVG gradient stops if the live
// wheel used the pack's 2–3-stop palettes. The live SVG (and the V6 3D wheel texture)
// uses richer 4–9-stop gradients (rlWood 7, rlBrass 9, rlTrack 6, rlRed/Black/Green 4,
// rlTurret/rlBall 6). Applying the pack palettes would flatten them, so we leave
// unmatched gradients untouched. We never touch the rotor, ball pose, bets or payouts.
const palettes = {
  rlWood: ['#9b592d', '#57260f', '#210d06'],
  rlBrass: ['#fff1b8', '#c9963c', '#69400e'],
  rlTrack: ['#17120c', '#58402a', '#100c08'],
  rlRed: ['#e34b50', '#75131d'],
  rlBlack: ['#454950', '#090b0e'],
  rlGreen: ['#28a46c', '#08492c'],
  rlTurret: ['#fff0b5', '#c18a32', '#4c2c0a'],
  rlBall: ['#fffdf4', '#e5ddca', '#77746c'],
};
const seen = new WeakSet();
function refresh() {
  const svg = document.querySelector('#stage-body .rl-table .rl-wheel-svg');
  if (!svg || seen.has(svg)) return;
  seen.add(svg);
  for (const [id, colors] of Object.entries(palettes)) {
    const stops = svg.querySelectorAll(`[id="${id}"] stop`);
    if (stops.length !== colors.length) continue; // keep the live multi-stop ramps
    stops.forEach((stop, i) => stop.setAttribute('stop-color', colors[i]));
  }
}
const root = document.querySelector('#stage-body');
if (root) {
  refresh();
  const observer = new MutationObserver(refresh);
  observer.observe(root, { childList: true, subtree: true });
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) observer.disconnect();
  });
}

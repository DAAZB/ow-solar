// Offline layout regression (pure Node, no browser).
// Adapted from the original offline clearance check: validate the mesh envelopes
// against the layout radii and exercise every moon location, including the
// absent sixth location, across landscape/portrait and several tilt/yaw poses.
// The site scripts are evaluated in one shared scope so the layout functions
// run against the real proxy meshes in site/js/proxies.js.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const document = { getElementById: () => ({ getContext: () => ({}) }) };
const matchMedia = () => ({ matches: false });

const source = ['sky', 'astronomy', 'geometry', 'proxies', 'mesh', 'cycle', 'map']
  .map(file => fs.readFileSync(path.join(root, 'site', 'js', file + '.js'), 'utf8'))
  .join('\n');

eval(source + `
for (const [key, mesh] of Object.entries(meshLibrary)) {
  if (['stranger', 'interior', 'tracker', 'scout'].includes(key)) continue;
  for (const v of [mesh.vertices, models[key]]) {
    const radius = key === 'stream' ? 1.01 : key === 'sea' ? 1 : key === 'islands' ? outline.giant :
      key === 'ash' ? 1.19 : key === 'ember' ? 1.27 : outline[key];
    assert(radius !== undefined, 'missing outline radius for ' + key);
    let far = 0;
    for (let i = 0; i < v.length; i += 8) {
      const final = v[i + 7] === -3 ? 1.315 : v[i + 7] === -10 ? 2.85 : 1;
      const y = key === 'islands' ? v[i + 1] + 1.129 : v[i + 1];
      far = max(far, hypot(v[i] - (key === 'comet' ? .8 : 0), y, v[i + 2]) * final);
    }
    assert(far <= radius + .0001, key + ' exceeds radius ' + far + ' / ' + radius);
  }
}
options.realScale = false; // Exercise the diagram's overlap avoidance.

let frames = 0, closest = Infinity;
const jumps = {}, maxOffset = {};
function validate() {
  const before = byId;
  layout();
  const discs = [];
  for (const b of bodies) {
    if (b.id === 'stranger') continue; // The cloaking field eclipses the sun by design.
    const shape = footprint(b);
    const beacon = b.id === 'deep' && shape.r === 0;
    assert(Number.isFinite(shape.x + shape.y + shape.r) && (shape.r > 0 || beacon));
    if (b.id === 'deep') {
      // Polar transits keep their phase. Only the display size may change.
      const free = min(...discs.map(o => hypot(shape.x - o.x, shape.y - o.y) - o.r - clearance));
      assert(abs(shape.r - clamp(free, 0, 17 * outline.deep)) < 1e-6);
      assert(abs(hypot(b.x, b.y, b.depth) - .43 * min(W, H) / unit) < .002);
    }
    if (b.id === 'twins') assert(hypot(b.ash.x - b.ember.x, b.ash.y - b.ember.y) > (1.19 + 1.27 * .955) * b.r + 1);
    for (const o of discs) {
      if (beacon) continue; // No projected mesh, only the subpixel locator.
      if (o.id === 'sun' && (b.id === 'sunstation' && sim.t >= 672 || b.id === 'comet' && sim.t >= 1183)) continue;
      const gap = hypot(shape.x - o.x, shape.y - o.y) - o.r - shape.r;
      closest = min(closest, gap);
      assert(gap > 1.2, [sim.t, b.id, o.id, gap].join(' '));
    }
    if (!beacon) discs.push({ ...shape, id: b.id });
    const prev = before[b.id];
    if (prev && sim.t) {
      const jump = hypot(b.x - prev.x, b.y - prev.y);
      if (jump > (jumps[b.id]?.[0] || 0)) jumps[b.id] = [jump, sim.t, base, view.yaw, sim.moon];
      maxOffset[b.id] = max(maxOffset[b.id] || 0, hypot(b.shiftX || 0, b.shiftY || 0));
    }
  }
  frames++;
}

for (const [pitch, yaw, portrait] of [[.512, 0, false], [.423, 0, false], [.82, 0, false], [.61, .94, true], [.4, 2.45, false], [.99, -2.24, false]]) {
  base = pitch; view.yaw = yaw; vertical = portrait;
  W = portrait ? 390 : 1440; H = portrait ? 844 : Math.round(W * base / .91);
  unit = portrait ? min(H * .87 / 1450, W / 655) : min(W / 1450, H / 655);
  for (sim.moon = 0; sim.moon <= 5; sim.moon++) {
    for (sim.t = 0; sim.t < LOOP; sim.t += .25) validate();
  }
}
assert(Object.values(jumps).every(([distance]) => distance < 20), 'teleport jump: ' + JSON.stringify(jumps));
for (const distance of Object.values(maxOffset)) assert(Number.isFinite(distance), 'non-finite offset');
console.log('PASS: full loops', { frames, closest, jumps, maxOffset });
`);

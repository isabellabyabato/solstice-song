// AUTUMN (Sharon)
// Takes: Summer's fruit. Each fruit becomes a cluster of leaves that turn
//        from green to yellow, orange and red, then let go and fall.
// Gives Winter: fallen leaves. Where each leaf lands on the ground is what
//        Winter receives.
// Hero: one big tree whose round canopy changes color and thins out as its
//        leaves fall.
// Next season arriving: a cold blue sweeps down from the top.

SEASONS.autumn = (() => {
  // The extra swirl + mirror leaves. Set to true to bring them back.
  const CRAZY_LEAVES = false;

  const TURN = [{ green: 1 }, { yellow: 1, green: 0.3 }, { orange: 1, yellow: 0.3 }, { orange: 0.8, pink: 0.7 }];

  // Leaf color through the season: green -> yellow -> orange -> red.
  function turnInks(k) {
    const s = clamp(k) * (TURN.length - 1);
    const i = Math.min(TURN.length - 2, Math.floor(s));
    return mixInks(TURN[i], TURN[i + 1], s - i);
  }

  function makeLeaf(r, x, y, I) {
    return {
      x, y,
      size: 26 + 48 * r() * r(),
      turn: r() * 0.35,
      drop: 0.2 + r() * 0.65,
      fall: 0.12 + r() * 0.12,
      flips: 2 + Math.floor(r() * 4),
      sway: 40 + r() * 90,
      drift: (0.05 + r() * 0.2) * W * (0.8 + 0.4 * I),
      land: H * (0.88 + r() * 0.1),
      rot: r() * TAU,
      ph: r() * TAU,
    };
  }

  function build(seed, I, input) {
    const r = rng(seed + 4000);
    const spots = [[0.32, 0.3], [0.68, 0.3], [0.36, 0.32], [0.64, 0.3]];
    const hs = spots[(seed + 3) % spots.length];
    const tree = { x: hs[0] * W, y: hs[1] * H, R: 0.66 * H }; // the main focus: huge, cropped by the top edge

    const leaves = [];
    // The hero tree's canopy.
    for (let i = 0; i < 70; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * tree.R * 0.85;
      leaves.push({ ...makeLeaf(r, tree.x + Math.cos(a) * d, tree.y + Math.sin(a) * d * 0.8, I), canopy: true });
    }
    // Summer's fruit become leaf clusters.
    const fruit = input && input.length ? input : Array.from({ length: 24 }, () => ({ x: r(), y: 0.15 + r() * 0.5 }));
    for (const p of fruit.slice(0, 40)) {
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) leaves.push(makeLeaf(r, p.x * W + (r() - 0.5) * 60, p.y * H + (r() - 0.5) * 50, I));
    }

    const pumpkins = [];
    const nP = 4;
    for (let i = 0; i < nP; i++) {
      pumpkins.push({ x: ((i + 0.2 + r() * 0.6) / nP) * W, size: H * (0.07 + 0.14 * r() * r()), ph: r() * TAU });
    }
    const ground = [];
    const bigPumpkin = pumpkins.reduce((a, b) => (b.size > a.size ? b : a));
    for (let i = 0; i < 16; i++) ground.push({ x: (i / 15) * W, hv: 0.6 + 0.8 * r(), ph: r() * TAU });
    const gusts = [];
    for (let i = 0; i < 6; i++) gusts.push({ y: r() * H * 0.8, r: 300 + r() * 360, ink: pick(r, ['orange', 'yellow', 'pink', 'blue', 'pink']), sp: 0.05 + r() * 0.08, ph: r() });

    // Smaller background trees in other autumn colors.
    const bgTrees = [];
    for (const side of [-1, 1]) {
      // Much smaller trees off to the sides: one medium, one small.
      const big = side < 0 ? 0.15 : 0.08;
      const x = clamp(tree.x + side * W * (0.42 + 0.08 * r()), W * 0.07, W * 0.93);
      bgTrees.push({ x, y: H * (0.78 - big * 1.6), R: H * big, ink: side < 0 ? { yellow: 1, orange: 0.3 } : { pink: 1, orange: 0.6 }, ph: r() * TAU });
    }
    // Mushrooms on the ground.
    const mushrooms = [];
    for (let i = 0; i < 5; i++) mushrooms.push({ x: (0.05 + 0.9 * r()) * W, size: H * (0.045 + 0.08 * r() * r()), ph: r() * TAU });
    // Apples in the tree that drop and roll.
    const apples = [];
    for (let i = 0; i < 9; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * tree.R * 0.7;
      apples.push({ x: tree.x + Math.cos(a) * d, y: tree.y + Math.sin(a) * d * 0.7, R: 22 + r() * 18, drop: 0.25 + r() * 0.55, roll: (r() - 0.5) * 300, ph: r() * TAU });
    }
    // Birds flying south.
    const birds = [];
    for (let i = 0; i < 9; i++) birds.push({ y: H * (0.08 + 0.25 * r()), start: r() * 0.7, sp: 0.18 + r() * 0.12, size: 14 + 18 * r(), ph: r() * TAU, off: i });
    // Autumn rain.
    const rain = [];
    for (let i = 0; i < 70; i++) rain.push({ x: r() * W, y0: r() * (H + 300), sp: 300 + r() * 200, len: 30 + r() * 50 });

    // A swirl of leaves around the middle of the frame. The mirror copies
    // from the center, so these fill every mirrored slice.
    const swirl = [];
    const nSwirl = Math.round(90 * (0.8 + 0.2 * I));
    for (let i = 0; i < nSwirl; i++) {
      swirl.push({
        r: H * (0.04 + 0.5 * Math.sqrt(r())),
        a: r() * TAU,
        sp: (0.08 + 0.18 * r()) * (r() < 0.5 ? 1 : -1),
        size: 18 + 40 * r() * r(),
        ink: pick(r, [{ pink: 1 }, { yellow: 1 }, { green: 1, yellow: 0.3 }, { pink: 0.9, yellow: 0.4 }, { green: 0.8, blue: 0.4 }, { yellow: 1, pink: 0.25 }]),
        turn: r() * 0.5,
        spin: (r() - 0.5) * 2,
        ph: r() * TAU,
      });
    }

    // Mirror leaves: only drawn when the mirror is on. They drift through the
    // slice of the frame the mirror copies, so every mirrored slice gets them.
    const wedge = [];
    for (let i = 0; i < 45; i++) {
      wedge.push({
        u: r(),            // position across the slice (0..1)
        d0: r(),           // starting distance from the center (0..1)
        sp: 0.03 + 0.06 * r(),
        size: 45 + 75 * r() * r(),
        ink: pick(r, [{ pink: 1 }, { yellow: 1 }, { green: 1, yellow: 0.3 }, { orange: 1, pink: 0.4 }, { yellow: 1, pink: 0.25 }, { green: 0.8, blue: 0.4 }, { pink: 0.9, yellow: 0.4 }]),
        spin: (r() - 0.5) * 3,
        ph: r() * TAU,
      });
    }

    return { wedge, swirl, tree, leaves, pumpkins, bigPumpkin, ground, gusts, bgTrees, mushrooms, apples, birds, rain };
  }

  function scene(st, c, t, I) {
    const S = smooth(0.82, 1.12, c); // Winter arriving
    const wind = (Math.sin(t * 0.4) * 0.5 + 0.5) * I;

    // Gusts of wind: washes blowing across.
    for (const g of st.gusts) {
      const x = (((g.ph + t * g.sp * I * 0.2 + c * 0.6) % 1.4) - 0.2) * W;
      add(x, g.y, g.r, g.r * 0.45, 0.2, 0.45 * (1 - 0.5 * S), { [g.ink]: 1 });
    }

    // Color space: a purple-pink dusk sky, and a thick carpet of fallen leaves.
    for (let i = 0; i <= 6; i++) {
      const x = (i / 6) * W + Math.sin(t * 0.1 + i) * 40;
      const y = H * (0.12 + 0.07 * Math.sin(i * 2.1));
      add(x, y, W / 5, H * 0.36, 0, 1.0 * (1 - 0.3 * S), i % 2 ? { blue: 0.55, pink: 0.75 } : { pink: 0.9, orange: 0.25 });
    }
    const carpet = 0.6 + 0.4 * smooth(0.2, 0.9, c);
    for (let i = 0; i <= 13; i++) {
      const inks = [{ orange: 1, yellow: 0.4 }, { yellow: 1, orange: 0.2 }, { pink: 0.8, orange: 0.6 }][i % 3];
      add((i / 13) * W + Math.sin(t * 0.3 + i) * 20, H * 1.0, W / 12, H * 0.24 * carpet * (0.8 + 0.4 * Math.abs(Math.sin(i * 1.7))), 0, 1.0, mixInks(inks, { blue: 0.7 }, 0.5 * S));
    }

    // Middle band of warm color clouds.
    colorBand(t, [{ orange: 1 }, { yellow: 1, orange: 0.2 }, { pink: 0.8, orange: 0.5 }, { green: 0.6, yellow: 0.5 }, { pink: 0.6, blue: 0.45 }], 0.52, 1 - 0.4 * S, 7, 2);

    // Ground: soil and drying grass.
    for (const gr of st.ground) {
      add(gr.x + Math.sin(t * 0.3 + gr.ph) * 30, H * 1.05, W / 11, H * (0.1 + 0.06 * gr.hv), 0, 1, mixInks({ yellow: 0.8, green: 0.5 }, { blue: 0.6 }, S));
    }

    // Background trees.
    for (const b of st.bgTrees) {
      const sw = Math.sin(t * 0.4 + b.ph) * 8 * I;
      add(b.x, (b.y + H) / 2 + b.R * 0.3, b.R * 0.12, (H - b.y) / 2 + 20, 0, 1.0, { orange: 0.7, blue: 0.5 });
      add(b.x + sw, b.y, b.R, b.R * 0.95, 0, 1.05 * (1 - 0.25 * smooth(0.5, 1, c)), mixInks(b.ink, { blue: 0.6, pink: 0.3 }, 0.5 * S));
      add(b.x + sw - b.R * 0.4, b.y + b.R * 0.2, b.R * 0.6, b.R * 0.55, 0, 0.9 * (1 - 0.5 * smooth(0.5, 1, c)), b.ink);
    }

    // Rain showers in the middle of autumn.
    const rainAmt = I * Math.exp(-Math.pow((c - 0.55) / 0.15, 2));
    const nRain = Math.round(st.rain.length * clamp(rainAmt * 0.8));
    for (let i = 0; i < nRain; i++) {
      const d = st.rain[i];
      const y = ((d.y0 + t * d.sp) % (H + 300)) - 150;
      add(d.x + y * 0.25, y, 8, d.len, -0.25, 0.95 * clamp(rainAmt), { blue: 1 });
    }

    // Birds flying south in a loose V, flapping.
    for (const b of st.birds) {
      const k = (c - b.start) / b.sp;
      if (k < 0 || k > 1) continue;
      const x = W * (1.1 - 1.2 * k) + b.off * 40;
      const y = b.y + Math.abs(b.off - 4) * 25 + Math.sin(k * 8 + b.ph) * 20;
      const flap = 0.35 + 0.35 * Math.sin(t * 8 + b.ph);
      for (const sd of [-1, 1]) add(x + sd * b.size * 0.5, y, b.size * 0.6, b.size * 0.12, sd * flap, 1.05, { blue: 0.8, pink: 0.6 });
    }

    // Hero tree: trunk and branches, canopy glow.
    const tr = st.tree;
    const trunkInk = { orange: 0.8, blue: 0.55 };
    add(tr.x, (tr.y + H) / 2 + tr.R * 0.2, tr.R * 0.11, (H - tr.y) / 2 + 20, 0, 1.05, trunkInk);
    // Branches spreading up into the canopy.
    for (const [s, len, ang, up] of [[-1, 0.4, -0.6, 0.15], [1, 0.4, 0.6, 0.15], [-1, 0.26, -1.0, -0.12], [1, 0.3, 0.95, -0.1], [-1, 0.2, -0.25, 0.32]]) {
      add(tr.x + s * tr.R * len * 0.7, tr.y + tr.R * up, tr.R * len, tr.R * 0.045, ang, 1.0, trunkInk);
    }
    const bare = smooth(0.3, 1, c);
    add(tr.x, tr.y, tr.R * 1.05, tr.R * 0.9, 0, 1.15 * (1 - 0.35 * bare), turnInks(c * 1.3));

    // Pumpkins: ribbed round shapes on the ground. Very different sizes.
    for (const p of st.pumpkins) {
      const R = p.size * Math.pow(I, 0.2);
      const y = H * 0.97 - R * 0.6;
      for (let k = -2; k <= 2; k++) {
        add(p.x + k * R * 0.24, y + Math.abs(k) * R * 0.05, R * (0.4 - Math.abs(k) * 0.06), R * (0.6 - Math.abs(k) * 0.08), 0, 1.05, { orange: 1, yellow: 0.15 * (k % 2 ? 1 : 0) });
      }
      add(p.x + R * 0.05, y - R * 0.65, R * 0.08, R * 0.2, 0.3, 1.0, { green: 1, orange: 0.3 });
      // The biggest pumpkin is a jack-o'-lantern with a glowing face.
      if (p === st.bigPumpkin) {
        const glow = 0.85 + 0.25 * Math.sin(t * 4 + p.ph);
        for (const sd of [-1, 1]) add(p.x + sd * R * 0.28, y - R * 0.15, R * 0.13, R * 0.11, sd * 0.4, 1.1 * glow, { yellow: 1 });
        add(p.x, y + R * 0.22, R * 0.34, R * 0.1, 0, 1.1 * glow, { yellow: 1 });
      }
    }

    // Mushrooms: red caps with yellow spots on pale stems.
    for (const m of st.mushrooms) {
      const R = m.size * Math.pow(I, 0.2);
      const y = H * 0.96;
      add(m.x, y - R * 0.6, R * 0.25, R * 0.7, 0, 1.0, { yellow: 0.4, orange: 0.15 });
      add(m.x, y - R * 1.2, R, R * 0.5, 0, 1.1, { pink: 1, orange: 0.7 });
      for (const sd of [-0.45, 0, 0.45]) add(m.x + sd * R, y - R * 1.35, R * 0.12, R * 0.1, 0, 1.0, { yellow: 1 });
    }

    // Apples: hang in the tree, drop, roll a little.
    for (const ap of st.apples) {
      const k = clamp((c - ap.drop) / 0.08);
      const x = ap.x + ap.roll * smooth(0.6, 1, k);
      const y = ap.y + (H * 0.95 - ap.R - ap.y) * easeIn(k);
      add(x, y, ap.R, ap.R, 0, 1.1, { pink: 0.9, orange: 0.7 });
      add(x + ap.R * 0.35, y - ap.R * 1.0, ap.R * 0.45, ap.R * 0.18, -0.6, 1.0, { green: 1 });
    }

    // Leaves: turn color, let go, flutter down in the wind, pile up.
    let landed = 0;
    for (const lf of st.leaves) {
      const turnK = smooth(lf.turn, lf.turn + 0.45, c);
      const inks = mixInks(turnInks(turnK), { blue: 0.8 }, 0.6 * S);
      const k = (c - lf.drop) / lf.fall;
      let x, y, rot;
      if (k < 0) {
        x = lf.x + Math.sin(t * 0.9 + lf.ph) * 6 * I;
        y = lf.y + Math.cos(t * 0.7 + lf.ph) * 4;
        rot = lf.rot + Math.sin(t * 0.8 + lf.ph) * 0.2;
      } else if (k < 1) {
        x = lf.x + Math.sin(k * lf.flips * Math.PI + lf.ph) * lf.sway * (0.7 + 0.3 * wind) + lf.drift * k;
        y = lf.y + (lf.land - lf.y) * easeIn(k * 0.6 + 0.4 * k * k);
        rot = lf.rot + Math.sin(k * lf.flips * Math.PI + lf.ph) * 1.2;
      } else {
        landed++;
        x = lf.x + lf.drift;
        y = lf.land;
        rot = lf.rot * 0.2;
      }
      const sz = lf.size * Math.pow(I, 0.2);
      // Leaf: a pointed oval with a little stem.
      add(x, y, sz, sz * 0.42, rot, 1.05, inks);
      add(x + Math.cos(rot) * sz * 0.95, y + Math.sin(rot) * sz * 0.95, sz * 0.3, sz * 0.06 + 1, rot, 0.9, { orange: 0.6, blue: 0.4 });
    }

    // Swirling leaves around the center: switched off for now (CRAZY_LEAVES).
    for (const sl of CRAZY_LEAVES ? st.swirl : []) {
      const a = sl.a + t * sl.sp * (0.6 + 0.4 * wind) + c * 1.5 * Math.sign(sl.sp);
      const rr = sl.r * (1 + 0.08 * Math.sin(t * 0.7 + sl.ph));
      const x = W / 2 + Math.cos(a) * rr * 1.5;
      const y = H / 2 + Math.sin(a) * rr;
      const rot = a + Math.PI / 2 + Math.sin(t * sl.spin + sl.ph) * 0.8;
      // Each swirl leaf keeps its own bright color so it stands out from the canopy.
      const inks = mixInks(sl.ink, { blue: 0.8 }, 0.6 * S);
      const sz = sl.size * Math.pow(I, 0.2) * 1.15;
      add(x, y, sz, sz * 0.42, rot, 1.4, inks);
      add(x + Math.cos(rot) * sz * 0.95, y + Math.sin(rot) * sz * 0.95, sz * 0.3, sz * 0.06 + 1, rot, 0.9, { orange: 0.6, blue: 0.4 });
    }

    // Mirror leaves, drifting outward through the mirrored slice.
    const mOn = CRAZY_LEAVES ? clamp(mirror - 1) : 0; // mirror leaves: switched off for now
    if (mOn > 0) {
      const N = 2 * (Math.max(2, Math.ceil(mirror)) - 1);
      const w = TAU / N;
      const reach = Math.hypot(W, H) * 0.5;
      for (const lf of st.wedge) {
        const d = ((lf.d0 + t * lf.sp * (0.6 + 0.4 * wind) + c * 0.8) % 1);
        const a = Math.PI / 2 + w * (0.08 + 0.84 * lf.u) + Math.sin(t * 0.6 + lf.ph) * w * 0.08;
        const rr = H * 0.04 + d * reach;
        const x = W / 2 + Math.cos(a) * rr;
        const y = H / 2 + Math.sin(a) * rr;
        const rot = a + Math.sin(t * lf.spin + lf.ph) * 1.2;
        const sz = lf.size * (0.5 + 0.6 * d) * Math.pow(I, 0.2);
        const fade = smooth(0, 0.08, d) * (1 - smooth(0.9, 1, d)) * mOn;
        add(x, y, sz, sz * 0.42, rot, 1.4 * fade, mixInks(lf.ink, { blue: 0.8 }, 0.6 * S));
        add(x + Math.cos(rot) * sz * 0.95, y + Math.sin(rot) * sz * 0.95, sz * 0.3, sz * 0.06 + 1, rot, 0.9 * fade, { orange: 0.6, blue: 0.4 });
      }
    }

    // Winter arriving: cold blue sweeps down from the top.
    if (S > 0) {
      add(W * 0.5, -H * 0.15, W * (0.35 + 0.55 * S), H * (0.4 + 0.6 * S), 0, 1.15 * S, { blue: 1 });
      add(W * 0.15, H * 0.1, W * 0.25 * S, H * 0.35 * S, 0, 0.9 * S, { blue: 0.6, pink: 0.4 });
    }

    return { clock: +c.toFixed(4), next: +S.toFixed(4), landed };
  }

  // Fallen leaves: where each one lands.
  function handoff(st) {
    return st.leaves.map((lf) => {
      const inks = turnInks(1);
      return { x: +(clamp((lf.x + lf.drift) / W)).toFixed(4), y: +(lf.land / H).toFixed(4), ink: Object.keys(inks).sort((a, b) => inks[b] - inks[a])[0] };
    });
  }

  // Used once, to start the very first Winter before any Autumn has run.
  function standIn(r) {
    return Array.from({ length: 45 }, () => ({ x: r(), y: 0.88 + r() * 0.1, ink: pick(r, ['orange', 'yellow', 'pink']) }));
  }

  return { label: 'Autumn', takes: "Summer's fruit", gives: 'fallen leaves (where each one lands)', build, scene, handoff, standIn };
})();

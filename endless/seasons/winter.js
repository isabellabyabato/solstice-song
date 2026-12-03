// WINTER (Sadie)
// Takes: Autumn's fallen leaves. They lie on the ground warm and orange,
//        then frost creeps over them and turns them into blue ice crystals.
// Gives Spring: frozen points. Snowflakes fall, slow down and freeze still
//        in mid-air; where they stop is what Spring receives.
// Hero: one giant snowflake that grows arm by arm and slowly turns.
// Next season arriving (thaw): green and pink rise from the bottom and the
//        snowflake melts.

SEASONS.winter = (() => {
  function build(seed, I, input) {
    const r = rng(seed + 2000);
    const spots = [[0.68, 0.38], [0.32, 0.36], [0.62, 0.42], [0.36, 0.4]];
    const hs = spots[(seed + 1) % spots.length];
    const hero = { x: hs[0] * W, y: hs[1] * H, R: 0.58 * H, rot: r() * TAU };

    // Autumn's leaves on the ground, frosting over.
    const leaves = (input || []).slice(0, 60).map((p) => ({
      x: p.x * W,
      y: Math.max(p.y, 0.86) * H,
      size: 18 + r() * 26,
      rot: r() * TAU,
      ink: p.ink || pick(r, ['orange', 'yellow', 'pink']),
      frost: 0.05 + r() * 0.45,
      ph: r() * TAU,
    }));

    // Snowflakes that fall and freeze still in the air. Varied sizes.
    const nFreeze = Math.round(48 + 14 * (I - 1));
    const freezers = [];
    for (let i = 0; i < nFreeze; i++) {
      freezers.push({
        x: (0.03 + 0.94 * r()) * W,
        y: (0.06 + 0.72 * r()) * H,
        size: 10 + 34 * r() * r(),
        start: r() * 0.55,
        fall: 0.15 + r() * 0.2,
        ph: r() * TAU,
        pink: r() < 0.3, // some snowflakes print purple, most stay blue
      });
    }

    // Background snowfall that never stops moving.
    const snow = [];
    for (let i = 0; i < 140; i++) snow.push({ x: r() * W, y0: r() * (H + 200), sp: 40 + r() * 80, size: 6 + r() * 12, ph: r() * TAU });

    // Evergreen trees, very different sizes.
    const trees = [];
    const nTrees = 5;
    for (let i = 0; i < nTrees; i++) {
      trees.push({ x: ((i + 0.3 + r() * 0.4) / nTrees) * W, h: H * (0.22 + 0.4 * r() * r()), ph: r() * TAU });
    }

    const drift = [];
    for (let i = 0; i < 16; i++) drift.push({ x: (i / 15) * W, hv: 0.6 + 0.8 * r(), ph: r() * TAU, pink: r() < 0.25 });

    const washes = [];
    for (let i = 0; i < 6; i++) washes.push({ x: r() * W, y: r() * H * 0.7, r: 320 + r() * 360, ink: 'blue', ph: r() * TAU });

    // Aurora ribbons across the sky.
    const aurora = [
      { y: 0.12 * H, amp: 50, fq: 0.0032, ink: { green: 1, blue: 0.3 }, ph: r() * TAU },
      { y: 0.2 * H, amp: 65, fq: 0.0026, ink: { pink: 1, blue: 0.5 }, ph: r() * TAU },
      { y: 0.28 * H, amp: 45, fq: 0.004, ink: { yellow: 0.8, green: 0.5 }, ph: r() * TAU },
    ];
    // Moon on the opposite side from the hero snowflake.
    const moon = { x: (hs[0] > 0.5 ? 0.14 : 0.86) * W, y: 0.18 * H, R: 0.1 * H };
    // Strings of holiday lights.
    const BULBS = ['yellow', 'pink', 'orange', 'green', 'blue'];
    const lights = [];
    for (let s = 0; s < 2; s++) {
      const n = 16 + Math.floor(r() * 6);
      lights.push({ y0: (0.32 + 0.22 * s + 0.06 * r()) * H, sag: 70 + r() * 90, n, off: Math.floor(r() * 5), ph: r() * TAU, BULBS });
    }
    // Holly clusters near the trees.
    const holly = trees.map((tr) => ({ x: tr.x + (r() - 0.5) * 140, y: H * (0.8 + 0.08 * r()), size: 22 + 26 * r(), ph: r() * TAU }));

    return { hero, leaves, freezers, snow, trees, drift, washes, aurora, moon, lights, holly };
  }

  // A six-armed snowflake: center, arms, and side branches. g = how grown.
  function snowflake(x, y, R, g, rot, inks, melt) {
    if (g <= 0) return;
    const RR = R * (1 - 0.6 * melt);
    add(x, y, RR * 0.2 * (0.4 + 0.6 * g), RR * 0.2 * (0.4 + 0.6 * g), rot, 1.1, inks);
    for (let a = 0; a < 6; a++) {
      const ang = rot + (a / 6) * TAU;
      const len = RR * 0.5 * g;
      add(x + Math.cos(ang) * len * 0.55, y + Math.sin(ang) * len * 0.55, len * 0.62 + 1, RR * 0.055 + 2, ang, 1.05, inks);
      for (const along of [0.45, 0.75]) {
        const bg = smooth(along * 0.6, along * 0.6 + 0.35, g);
        if (bg <= 0) continue;
        const bx = x + Math.cos(ang) * len * along * 1.05;
        const by = y + Math.sin(ang) * len * along * 1.05;
        const bl = RR * 0.16 * (1.1 - along) * bg;
        for (const side of [-1, 1]) {
          const ba = ang + side * 1.0;
          add(bx + Math.cos(ba) * bl * 0.6, by + Math.sin(ba) * bl * 0.6, bl * 0.7 + 1, RR * 0.035 + 1.5, ba, 1.0, inks);
        }
      }
    }
  }

  function scene(st, c, t, I) {
    const S = smooth(0.82, 1.12, c); // thaw: Spring arriving

    for (const w of st.washes) {
      add(w.x + Math.sin(t * 0.1 + w.ph) * 160 - c * 120, w.y, w.r, w.r * 0.6, 0, 0.45 * (1 - 0.4 * S), { [w.ink]: 1 });
    }

    // Color space: a pink-purple night sky and a dark teal treeline fill the
    // background, so there's color everywhere instead of empty paper.
    for (let i = 0; i <= 6; i++) {
      const x = (i / 6) * W + Math.sin(t * 0.1 + i) * 40;
      const y = H * (0.14 + 0.07 * Math.sin(i * 1.3));
      if (i % 2) add(x, y, W / 7, H * 0.24, 0, 0.9 * (1 - 0.6 * S), { blue: 0.8 }); // blue clouds with white between
    }
    for (let i = 0; i <= 13; i++) {
      const x = (i / 13) * W;
      const peak = 0.5 + 0.5 * Math.sin(i * 2.7);
      void x; void peak; // (dark teal treeline removed: it made Winter muddy)
    }

    // Middle band of icy color clouds.
    colorBand(t, [{ blue: 0.75 }, { blue: 0.6 }, { blue: 0.55, pink: 0.3 }, { blue: 0.5 }], 0.47, 0.45 * (1 - 0.5 * S), 5);

    // Aurora: ribbons of green, pink and yellow wave across the sky.
    const auroraA = smooth(0.05, 0.35, c) * (1 - S);
    for (const a of st.aurora) {
      for (let j = 0; j <= 22; j++) {
        const x = (j / 22) * W;
        const y = a.y + Math.sin(x * a.fq + t * 0.35 + a.ph) * a.amp * (0.8 + 0.2 * I);
        const th = 40 + 28 * Math.sin(x * 0.006 + t * 0.5 + a.ph);
        add(x, y, W / 20, th, Math.cos(x * a.fq + t * 0.35 + a.ph) * 0.4, 0.95 * auroraA, a.ink);
      }
    }

    // Moon.
    add(st.moon.x, st.moon.y, st.moon.R * 2, st.moon.R * 2, 0, 0.45, { yellow: 0.5, pink: 0.3 });
    add(st.moon.x, st.moon.y, st.moon.R, st.moon.R, 0, 1.1, { yellow: 1 });
    add(st.moon.x + st.moon.R * 0.3, st.moon.y - st.moon.R * 0.2, st.moon.R * 0.25, st.moon.R * 0.2, 0, 0.7, { orange: 0.6 });

    // Strings of holiday lights, gently swinging and twinkling.
    for (const L of st.lights) {
      const swing = Math.sin(t * 0.6 + L.ph) * 18 * I;
      for (let b = 0; b < L.n; b++) {
        const u = b / (L.n - 1);
        const x = u * W;
        const y = L.y0 + L.sag * 4 * u * (1 - u) + swing * Math.sin(Math.PI * u);
        if (b < L.n - 1) {
          const u2 = (b + 0.5) / (L.n - 1);
          add(u2 * W, L.y0 + L.sag * 4 * u2 * (1 - u2) + swing * Math.sin(Math.PI * u2), W / L.n / 1.7, 3.5, 0, 0.9, { blue: 0.6, green: 0.3 });
        }
        const blink = 0.7 + 0.45 * Math.sin(t * 3 + b * 1.7 + L.ph);
        const ink = L.BULBS[(b + L.off) % L.BULBS.length];
        add(x, y + 14, 11, 17, 0, 1.1, { [ink]: 1 });
        add(x, y + 14, 36, 36, 0, 0.45 * blink, { [ink]: 0.8 });
      }
    }

    // Holly: two spiky leaves and a cluster of red berries.
    for (const h of st.holly) {
      const sw = Math.sin(t * 0.7 + h.ph) * 4;
      add(h.x - h.size * 0.7 + sw, h.y, h.size, h.size * 0.38, -0.4, 1.05, { green: 1, blue: 0.2 });
      add(h.x + h.size * 0.7 + sw, h.y, h.size, h.size * 0.38, 0.4, 1.05, { green: 1, blue: 0.2 });
      for (let b = 0; b < 3; b++) {
        add(h.x + (b - 1) * h.size * 0.32 + sw, h.y - h.size * 0.15 - (b === 1 ? h.size * 0.22 : 0), h.size * 0.24, h.size * 0.24, 0, 1.15, { pink: 1, orange: 0.6 });
      }
    }

    // Wind: storms get stronger with intensity.
    const wind = Math.sin(t * 0.3) * 40 * I + 30 * (I - 1);

    // Background snowfall.
    const nSnow = Math.round(st.snow.length * clamp(0.45 + 0.35 * I) * (1 - 0.7 * S));
    for (let i = 0; i < nSnow; i++) {
      const s = st.snow[i];
      const y = ((s.y0 + t * s.sp * (0.8 + 0.4 * I)) % (H + 200)) - 100;
      const x = ((s.x + Math.sin(t * 0.8 + s.ph) * 30 + (wind * y) / H) % W + W) % W;
      add(x, y, s.size, s.size, 0, 1, { blue: 1 });
    }

    // Snowdrift along the bottom, piling up through the season.
    const pile = easeOut(c / 0.8 + 0.15);
    for (const d of st.drift) {
      add(d.x + Math.sin(t * 0.2 + d.ph) * 20, H * 1.05, W / 10, H * (0.09 + 0.13 * pile) * d.hv * (1 - 0.5 * S), 0, 1,
        d.pink ? { blue: 0.85, pink: 0.3 } : { blue: 0.9 });
    }

    // Evergreens: stacked tiers, with snow settling on them.
    for (const tr of st.trees) {
      const sway = Math.sin(t * 0.5 + tr.ph) * 6 * I;
      const base = H * 1.0;
      add(tr.x, base - tr.h * 0.12, tr.h * 0.05, tr.h * 0.14, 0, 1, { orange: 0.7, blue: 0.5 });
      for (let k = 0; k < 4; k++) {
        const ty = base - tr.h * (0.25 + k * 0.22);
        const tw = tr.h * (0.42 - k * 0.09);
        add(tr.x + sway * (k / 3), ty, tw, tr.h * 0.13, 0, 1.05, { green: 1, blue: 0.35 * (1 - S) });
        add(tr.x + sway * (k / 3), ty - tr.h * 0.07, tw * 0.75 * pile, tr.h * 0.035, 0, 0.9 * (1 - S), { blue: 0.9 });
      }
    }

    // Autumn's leaves frosting over: orange turns to blue ice crystals.
    for (const lf of st.leaves) {
      const f = smooth(lf.frost, lf.frost + 0.3, c);
      const x = lf.x + Math.sin(t * 0.4 + lf.ph) * 3;
      add(x, lf.y, lf.size, lf.size * 0.45, lf.rot, 1.05 * (1 - 0.7 * f), { [lf.ink]: 1 });
      if (f > 0) snowflake(x, lf.y - lf.size * 0.2, lf.size * 1.4, f, lf.rot, { blue: 1 }, S);
    }

    // Freezing snowflakes: fall, slow down, stop in mid-air and grow crystals.
    let frozen = 0;
    for (const fz of st.freezers) {
      const k = (c - fz.start) / fz.fall;
      if (k < 0) continue;
      const still = smooth(0.7, 1, k);
      const drop = (1 - easeOut(clamp(k))) * H * 0.7;
      const x = fz.x + Math.sin(t * 0.9 + fz.ph) * 25 * (1 - still) + (wind * (1 - still) * drop) / H;
      const y = fz.y - drop;
      const inks = fz.pink ? { blue: 0.85, pink: 0.4 } : { blue: 1 };
      if (still < 1) add(x, y, fz.size * 0.5, fz.size * 0.5, 0, 1, inks);
      if (still > 0) {
        frozen++;
        snowflake(x, y, fz.size * 2.2, still, fz.ph, inks, S);
      }
    }

    // Hero snowflake.
    const hg = easeOut(c / 0.5);
    const hx = st.hero.x + Math.sin(t * 0.15) * 20 * I;
    const hy = st.hero.y + Math.cos(t * 0.12) * 14 * I;
    snowflake(hx, hy, st.hero.R * Math.pow(I, 0.12), hg, st.hero.rot + c * 0.5 + t * 0.01, { blue: 1, pink: 0.25 }, S);
    add(hx, hy, st.hero.R * 0.9, st.hero.R * 0.9, 0, 0.4 * hg, { blue: 0.5, pink: 0.08 }); // icy blue glow

    // Thaw: Spring's pink and pale yellow rise from the bottom (no green, it went muddy).
    if (S > 0) {
      add(W * 0.5, H * 1.15, W * (0.3 + 0.4 * S), H * (0.3 + 0.45 * S), 0, 1.0 * S, { pink: 0.7, yellow: 0.35 });
      add(W * 0.9, H * 0.95, W * 0.25 * S, H * 0.4 * S, 0, 0.9 * S, { pink: 0.8 });
    }

    return { clock: +c.toFixed(4), next: +S.toFixed(4), frozen };
  }

  // Frozen points: where the snowflakes stopped.
  function handoff(st) {
    return st.freezers.map((fz) => ({ x: +(fz.x / W).toFixed(4), y: +(fz.y / H).toFixed(4) }));
  }

  // Winter prints its green ink as a dark pine green instead of spring green.
  const inkColors = { green: [34, 96, 76] };

  return { inkColors, label: 'Winter', takes: "Autumn's fallen leaves", gives: 'frozen points (snowflakes stopped in mid-air)', build, scene, handoff };
})();

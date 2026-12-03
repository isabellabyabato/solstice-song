// SUMMER (Antonio)
// Takes: Spring's hatchlings. They become fireflies that rise, glow, and
//        burst like fireworks.
// Gives Autumn: fruit. Each burst ripens into a round hanging fruit; where
//        the fruit hangs is what Autumn receives.
// Hero: one giant sun with rays, slowly turning.
// Next season arriving: the sun sets pink and orange, the sea calms, and
//        red-orange sweeps in from the side.

SEASONS.summer = (() => {
  const FIRE_INKS = ['yellow', 'orange', 'pink', 'yellow', 'blue'];

  function build(seed, I, input) {
    const r = rng(seed + 3000);
    const spots = [[0.72, 0.3], [0.28, 0.3], [0.66, 0.26], [0.34, 0.28]];
    const hs = spots[(seed + 2) % spots.length];
    const hero = { x: hs[0] * W, y: hs[1] * H, R: 0.5 * H, rot: r() * TAU };

    // Spring's hatchlings become fireflies / fireworks.
    let src = input && input.length ? input : Array.from({ length: 30 }, () => ({ x: r(), y: 0.5 + r() * 0.4, ink: pick(r, FIRE_INKS) }));
    src = src.slice();
    while (src.length < 30) src.push({ x: r(), y: 0.55 + r() * 0.35, ink: pick(r, FIRE_INKS) });
    src = shuffle(r, src).slice(0, Math.round(34 + 10 * (I - 1)));
    const flies = src.map((p) => {
      const burstY = (0.1 + 0.5 * r()) * H;
      return {
        x: p.x * W,
        y0: Math.max(p.y, 0.55) * H,
        burstY,
        start: r() * 0.5,
        rise: 0.08 + r() * 0.1,
        size: 40 + 110 * r() * r(),
        rays: 7 + Math.floor(r() * 7),
        ink: p.ink || pick(r, FIRE_INKS),
        fruit: pick(r, [{ orange: 1, pink: 0.3 }, { pink: 1 }, { yellow: 1, orange: 0.4 }]),
        rot: r() * TAU,
        ph: r() * TAU,
      };
    });

    const waves = [];
    for (let i = 0; i < 18; i++) waves.push({ x: (i / 17) * W, hv: 0.6 + 0.8 * r(), ph: r() * TAU });
    const grass = [];
    for (let i = 0; i < 12; i++) grass.push({ x: r() * W, h: 120 + r() * 220, w: 20 + r() * 20, ph: r() * TAU });
    const washes = [];
    for (let i = 0; i < 6; i++) washes.push({ x: r() * W, y: r() * H * 0.7, r: 320 + r() * 380, ink: pick(r, ['yellow', 'pink', 'pink', 'orange', 'blue', 'green']), ph: r() * TAU });

    // Beach things, very different sizes.
    const side = hs[0] > 0.5 ? -1 : 1; // put the palm on the side away from the sun
    const palm = { x: (side < 0 ? 0.08 : 0.92) * W, h: 0.62 * H, lean: side * 0.25, ph: r() * TAU };
    const umbrella = { x: (0.42 + 0.16 * r()) * W, R: 0.17 * H, h: 0.34 * H, ph: r() * TAU };
    const melons = [];
    for (let i = 0; i < 3; i++) melons.push({ x: (0.15 + 0.7 * r()) * W, R: H * (0.04 + 0.07 * r()), rot: (r() - 0.5) * 0.5 });
    const balls = [];
    for (let i = 0; i < 3; i++) balls.push({ x: (0.1 + 0.8 * r()) * W, R: H * (0.035 + 0.05 * r()), ph: r() * TAU, sp: 1 + r() });
    const sunflowers = [];
    for (let i = 0; i < 3; i++) sunflowers.push({ x: (0.1 + 0.8 * r()) * W, h: H * (0.25 + 0.3 * r()), R: H * (0.05 + 0.07 * r()), ph: r() * TAU });

    return { hero, flies, waves, grass, washes, palm, umbrella, melons, balls, sunflowers };
  }

  function sun(x, y, R, rot, S, I, t) {
    const core = mixInks({ yellow: 1 }, { orange: 1, pink: 0.4 }, S);
    add(x, y, R * 1.5, R * 1.5, 0, 0.45, mixInks({ yellow: 0.6, pink: 0.25 }, { pink: 0.6, orange: 0.4 }, S));
    add(x, y, R * 0.7, R * 0.7, 0, 0.75, { orange: 1 });
    add(x, y, R * 0.5, R * 0.5, 0, 1.25, core);
    const nRays = 14;
    for (let i = 0; i < nRays; i++) {
      const a = rot + (i / nRays) * TAU;
      const pulse = 1 + 0.12 * Math.sin(t * 1.3 + i) * I;
      const len = R * (i % 2 ? 0.32 : 0.48) * pulse;
      const d = R * 0.62 + len * 0.6;
      add(x + Math.cos(a) * d, y + Math.sin(a) * d, len, R * 0.05 + 2, a, 1.05, mixInks({ yellow: 1, orange: 0.3 }, { orange: 1, pink: 0.5 }, S));
    }
  }

  function scene(st, c, t, I) {
    const S = smooth(0.82, 1.12, c); // Autumn arriving

    for (const w of st.washes) {
      add(w.x + Math.sin(t * 0.12 + w.ph) * 160 + c * 140, w.y, w.r, w.r * 0.6, 0, 0.45, { [w.ink]: 1 });
    }

    // Color space: a sunset sky across the top, sand above the sea.
    for (let i = 0; i <= 6; i++) {
      const x = (i / 6) * W + Math.sin(t * 0.12 + i) * 50;
      const y = H * (0.12 + 0.08 * Math.sin(i * 1.9));
      add(x, y, W / 5, H * 0.38, 0, 1.0, mixInks(i % 2 ? { pink: 1, yellow: 0.25 } : { orange: 0.55, pink: 0.6 }, { orange: 0.8, pink: 0.8 }, S));
    }
    for (let i = 0; i <= 12; i++) {
      add((i / 12) * W, H * 0.8, W / 11, H * 0.12, 0, 1.0, i % 3 ? { yellow: 1, orange: 0.3 } : { yellow: 0.9, orange: 0.55 });
    }

    // Middle band of hot color clouds.
    colorBand(t, [{ yellow: 1, pink: 0.2 }, { orange: 0.8, yellow: 0.3 }, { pink: 0.85 }, { blue: 0.55, green: 0.45 }, { yellow: 0.8, green: 0.4 }], 0.5, 1, 7, 1);

    // Leftover spring grass, drying out to yellow.
    for (const g of st.grass) {
      const dry = smooth(0, 0.6, c);
      const h = g.h * (1 - 0.6 * dry);
      add(g.x + Math.sin(t * 0.6 + g.ph) * 18 * I, H - h * 0.45, g.w, h * 0.55, Math.sin(t * 0.5 + g.ph) * 0.07, 1, mixInks({ green: 1 }, { yellow: 1, orange: 0.2 }, dry));
    }

    // Sea: rolling waves along the bottom. Bigger with heat.
    for (const wv of st.waves) {
      const swell = Math.sin(t * 0.9 + wv.ph + wv.x * 0.004) * 0.5 + 0.5;
      add(wv.x + Math.sin(t * 0.5 + wv.ph) * 50, H * 1.05, W / 12, H * (0.2 + 0.12 * swell * I) * wv.hv * (1 - 0.3 * S), 0, 1, { blue: 1, green: 0.45 });
      add(wv.x + 40, H * (0.92 - 0.06 * swell * I), W / 22, H * 0.03, 0, 0.8 * (1 - S), { blue: 0.5 });
    }

    // Palm tree: a curved trunk and drooping fronds.
    const pm = st.palm;
    const pSway = Math.sin(t * 0.5 + pm.ph) * 0.05 * I;
    let px = pm.x, py = H * 1.02;
    for (let i = 0; i < 9; i++) {
      const u = i / 8;
      px = pm.x + Math.sin(u * 1.4) * pm.lean * pm.h * 0.8 + pSway * u * 200;
      py = H * 1.02 - u * pm.h;
      add(px, py, 26 - u * 8, pm.h / 14, 0, 1.05, { orange: 0.7, yellow: 0.6 });
    }
    for (let f = 0; f < 8; f++) {
      const a = -Math.PI / 2 + (f - 3.5) * 0.42 + pSway * 3;
      const droop = Math.abs(f - 3.5) * 0.12;
      const L = pm.h * 0.32;
      add(px + Math.cos(a) * L * 0.6, py + Math.sin(a) * L * 0.6 + droop * L, L * 0.62, L * 0.11, a + droop * Math.sign(Math.cos(a)), 1.05, { green: 1, yellow: 0.35 });
    }

    // Sunflowers: tall stems, a ring of yellow petals, a dark center.
    for (const sf of st.sunflowers) {
      const sw = Math.sin(t * 0.6 + sf.ph) * 12 * I;
      const y = H - sf.h;
      add(sf.x + sw * 0.5, y + sf.h / 2, 9, sf.h / 2 + 20, 0, 1.0, { green: 1 });
      for (let p = 0; p < 12; p++) {
        const a = (p / 12) * TAU + t * 0.05;
        add(sf.x + sw + Math.cos(a) * sf.R * 0.75, y + Math.sin(a) * sf.R * 0.75, sf.R * 0.42, sf.R * 0.16, a, 1.05, mixInks({ yellow: 1 }, { orange: 1 }, S));
      }
      add(sf.x + sw, y, sf.R * 0.45, sf.R * 0.45, 0, 1.15, { orange: 0.9, blue: 0.5 });
    }

    // Beach umbrella: striped dome on a pole.
    const um = st.umbrella;
    const uSway = Math.sin(t * 0.7 + um.ph) * 0.04 * I;
    const top = H - um.h;
    add(um.x, top + um.h / 2, 6, um.h / 2, uSway, 1.0, { blue: 0.6, orange: 0.4 });
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + 0.22 + (i / 6) * (Math.PI - 0.44) + uSway;
      add(um.x + Math.cos(a) * um.R * 0.5, top + Math.sin(a) * um.R * 0.5 + um.R * 0.15, um.R * 0.52, um.R * 0.15, a, 1.05, i % 2 ? { yellow: 1 } : { pink: 1 });
    }

    // Watermelon slices: pink half-moons with a green rind and seeds.
    for (const m of st.melons) {
      const y = H * 0.93;
      add(m.x, y, m.R * 1.05, m.R * 0.35, m.rot, 1.05, { green: 1 });
      add(m.x, y - m.R * 0.3, m.R, m.R * 0.6, m.rot, 1.1, { pink: 1 });
      for (let k = -1; k <= 1; k++) add(m.x + k * m.R * 0.4, y - m.R * 0.4, m.R * 0.07, m.R * 0.11, m.rot, 1.0, { blue: 1 });
    }

    // Beach balls bouncing, three colored segments each.
    for (const b of st.balls) {
      const y = H * 0.9 - b.R - Math.abs(Math.sin(t * b.sp + b.ph)) * H * 0.18 * I;
      const spin = t * b.sp;
      const segs = [{ pink: 1 }, { yellow: 1 }, { blue: 1 }];
      for (let k = 0; k < 3; k++) {
        const a = spin + (k / 3) * TAU;
        add(b.x + Math.cos(a) * b.R * 0.45, y + Math.sin(a) * b.R * 0.45, b.R * 0.62, b.R * 0.42, a, 1.05, segs[k]);
      }
    }

    // Hero sun, setting as autumn comes.
    const hx = st.hero.x + Math.sin(t * 0.15) * 20 * I;
    const hy = st.hero.y + H * 0.25 * S;
    sun(hx, hy, st.hero.R * Math.pow(I, 0.2) * (0.6 + 0.4 * easeOut(c / 0.3 + 0.2)), st.hero.rot + c * 0.6 + t * 0.02, S, I, t);

    // Fireflies rise, burst like fireworks, and ripen into fruit.
    let fruits = 0;
    for (const fl of st.flies) {
      const u = c - fl.start;
      if (u < 0) continue;
      const k = u / fl.rise;
      const x = fl.x + Math.sin(t * 1.1 + fl.ph) * 20 * (1 - smooth(1, 1.2, k));
      if (k < 1) {
        // Rising firefly with a soft glow.
        const y = fl.y0 + (fl.burstY - fl.y0) * easeOut(k);
        add(x, y, 16, 16, 0, 1.1, { [fl.ink]: 1 });
        add(x, y, 50, 50, 0, 0.4, { yellow: 0.8 });
        continue;
      }
      const b = k - 1; // after the burst
      const R = fl.size * Math.pow(I, 0.3);
      // Firework burst: rays shoot out, then fade.
      const fade = 1 - smooth(0.2, 1.4, b);
      if (fade > 0) {
        const open = easeOut(b * 2.5);
        for (let i = 0; i < fl.rays; i++) {
          const a = fl.rot + (i / fl.rays) * TAU;
          const d = R * 0.6 * open;
          add(x + Math.cos(a) * d, fl.burstY + Math.sin(a) * d, R * 0.35 * open + 2, R * 0.06 + 2, a, 1.05 * fade, { [fl.ink]: 1 });
          add(x + Math.cos(a) * d * 1.7, fl.burstY + Math.sin(a) * d * 1.7, R * 0.07, R * 0.07, 0, 1.0 * fade, { [fl.ink]: 1 });
        }
      }
      // Fruit ripening where it burst.
      const ripe = smooth(0.4, 1.6, b);
      if (ripe > 0) {
        fruits++;
        const fr = R * 0.32 * ripe;
        const sway = Math.sin(t * 0.8 + fl.ph) * 6;
        add(x + sway, fl.burstY, fr, fr * 1.05, 0, 1.1, fl.fruit);
        add(x + sway + fr * 0.3, fl.burstY - fr * 1.05, fr * 0.35, fr * 0.14, -0.6, 1.0 * ripe, { green: 1 });
      }
    }

    // Autumn arriving: red-orange sweeps in from the side.
    if (S > 0) {
      add(W * 1.1, H * 0.5, W * (0.3 + 0.5 * S), H * (0.6 + 0.4 * S), 0, 1.2 * S, { orange: 1, pink: 0.4 });
      add(W * 0.1, H * 1.1, W * 0.35 * S, H * 0.4 * S, 0, 1.0 * S, { orange: 0.7, yellow: 0.6 });
    }

    return { clock: +c.toFixed(4), next: +S.toFixed(4), fruits };
  }

  // Fruit: where each burst ripened.
  function handoff(st) {
    return st.flies.map((fl) => ({ x: +(fl.x / W).toFixed(4), y: +(fl.burstY / H).toFixed(4), ink: Object.keys(fl.fruit)[0] }));
  }

  return { label: 'Summer', takes: "Spring's hatchlings", gives: 'fruit (where each firework ripened)', build, scene, handoff };
})();

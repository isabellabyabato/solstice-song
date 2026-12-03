// SPRING (Isabella)
// Takes: Winter's frozen points. Some become flowers that bloom out of eggs;
//        the rest melt into rain that soaks into the meadow and makes it grow.
// Gives Summer: hatchlings, small ink blobs that hop out of the flowers.
// Next season arriving: yellow and orange swell up from the bottom.

SEASONS.spring = (() => {
  const PETAL_INKS = [{ pink: 1 }, { pink: 1 }, { orange: 1 }, { blue: 0.85, pink: 0.55 }, { yellow: 1, pink: 0.4 }];
  const KID_INKS = ['pink', 'blue', 'yellow', 'orange', 'green'];

  function standInPoints(r) {
    const pts = [];
    for (let i = 0; i < 14; i++) {
      for (let j = 0; j < 8; j++) if (r() < 0.5) pts.push({ x: (i + 0.5) / 14, y: (j + 0.35) / 8 });
    }
    return pts;
  }

  function build(seed, I, input) {
    const r = rng(seed);
    const pts = shuffle(r, (input && input.length ? input : standInPoints(r)).map((p) => ({ x: p.x, y: p.y })));

    const spots = [[0.7, 0.36], [0.3, 0.34], [0.64, 0.42], [0.33, 0.4]];
    const hs = spots[seed % spots.length];
    const hero = { x: hs[0] * W, y: hs[1] * H, R: 0.6 * H, petals: 8, rot: r() * TAU, inks: { pink: 1 } };

    const nMid = Math.min(pts.length, Math.round(8 + 5 * (I - 1)));
    const mids = [];
    for (let i = 0; i < nMid; i++) {
      const p = pts[i];
      const kids = [];
      for (let k = 0; k < 5; k++) kids.push({ a: r() * TAU, rise: 0.4 + r() * 0.6, hops: 2 + Math.floor(r() * 3), ink: pick(r, KID_INKS), ph: r() * TAU });
      mids.push({
        x: p.x * W, y: p.y * H,
        size: H * (0.06 + 0.17 * r() * r()),
        start: 0.02 + r() * 0.4,
        petals: 5 + Math.floor(r() * 3),
        rot: r() * TAU,
        inks: pick(r, PETAL_INKS),
        nKids: 2 + Math.floor(r() * 2) + Math.round(2 * (I - 1)),
        kids,
        ph: r() * TAU,
      });
    }
    const smalls = pts.slice(nMid).map((p) => ({ x: p.x * W, y: p.y * H, start: r() * 0.4, ph: r() * TAU }));

    const r2 = rng(seed + 303);
    const meadow = [];
    for (let i = 0; i < 16; i++) {
      const inks = { green: 1 };
      if (r2() < 0.4) inks.yellow = 0.6;
      if (r2() < 0.25) inks.blue = 0.45;
      meadow.push({ x: (i / 15) * W, hv: 0.6 + 0.8 * r2(), inks, ph: r2() * TAU });
    }
    const blades = [];
    const nBlades = Math.round(26 * (0.8 + 0.2 * I));
    for (let i = 0; i < nBlades; i++) {
      const inks = { green: 1 };
      if (r2() < 0.35) inks.yellow = 0.7;
      blades.push({ x: r2() * W, h: 160 + r2() * 360, w: 22 + r2() * 26, lean: (r2() - 0.5) * 0.35, start: -0.1 + r2() * 0.35, inks, ph: r2() * TAU });
    }
    const rain = [];
    for (let i = 0; i < 90; i++) rain.push({ x: r2() * W, y0: r2() * (H + 300), sp: 260 + r2() * 240, len: 40 + r2() * 80 });
    const washes = [];
    for (let i = 0; i < 6; i++) washes.push({ x: r2() * W, y: r2() * H * 0.7, r: 300 + r2() * 360, ink: pick(r2, ['pink', 'yellow', 'blue', 'green']), ph: r2() * TAU });

    return { hero, mids, smalls, meadow, blades, rain, washes };
  }

  // A flower that starts as an egg: blue shell, yellow yolk, then petals open.
  function flower(x, y, R, u, petals, rot, inks, S, I, t) {
    const eg = smooth(0, 0.15, u);
    const bloom = smooth(0.22, 0.55, u);
    add(x, y, R * 0.55 * (0.4 + 0.6 * eg), R * 0.7 * (0.4 + 0.6 * eg), 0, 1.0 * (1 - 0.85 * bloom) * eg, { blue: 0.9 });
    add(x, y, R * 1.35, R * 1.35, 0, 0.42 * eg, { pink: 0.5, yellow: 0.35 });
    if (bloom > 0) {
      const pin = {};
      for (const k in inks) pin[k] = inks[k] * (1 - S);
      pin.orange = (pin.orange || 0) + S;
      const spin = rot + Math.sin(t * 0.25) * 0.06 + u * 0.4;
      for (let p = 0; p < petals; p++) {
        const a = spin + (p / petals) * TAU;
        const d = R * (0.3 + 0.42 * bloom);
        add(x + Math.cos(a) * d, y + Math.sin(a) * d, R * 0.52 * bloom + 2, R * 0.27 * (0.5 + 0.5 * bloom), a, 1.05, pin);
      }
      add(x, y, R * 0.62, R * 0.62, 0, 0.6 * bloom, { orange: 1 });
    }
    add(x, y, R * 0.42 * (0.3 + 0.7 * eg), R * 0.42 * (0.3 + 0.7 * eg), 0, 1.15 * smooth(0.04, 0.3, u), { yellow: 1, orange: 0.25 * (I - 1) + 0.3 * S });
  }

  function scene(st, c, t, I) {
    const S = smooth(0.82, 1.12, c);

    for (const w of st.washes) {
      add(w.x + Math.sin(t * 0.12 + w.ph) * 140 + c * 160, w.y, w.r, w.r * 0.6, 0, 0.45 * (1 - 0.5 * S), { [w.ink]: 1 });
    }
    if (S > 0) {
      add(W * 0.5, H * 1.15, W * (0.35 + 0.55 * S), H * (0.45 + 0.75 * S), 0, 1.3 * S, { orange: 0.55, yellow: 1 });
      add(W * 0.08, H * 0.9, W * 0.32 * S, H * 0.55 * S, 0, 1.1 * S, { pink: 0.6, orange: 0.5 });
    }

    let soaked = 0;
    for (const s of st.smalls) {
      const u = c - s.start;
      const x = s.x + Math.sin(t * 0.7 + s.ph) * 6 * I;
      if (u < 0) {
        add(x, s.y, 22, 22, 0, 1, { blue: 1 });
      } else if (u < 0.06) {
        const k = u / 0.06;
        add(x, s.y, 22 + 6 * k, 22 + 10 * k, 0, 1, { blue: 1, green: 0.3 * k });
      } else if (u < 0.17) {
        const k = (u - 0.06) / 0.11;
        const y = s.y + (H * 0.97 - s.y) * easeIn(k);
        const stt = 1 + 3 * Math.sin(Math.PI * k) * (0.7 + 0.3 * I);
        add(x, y, 16, 16 * stt, 0, 1, { blue: 1 });
      } else {
        soaked++;
      }
    }
    const soakedFrac = st.smalls.length ? soaked / st.smalls.length : 0;

    const rainAmt = I * Math.exp(-Math.pow((c - 0.3) / 0.16, 2));
    const nRain = Math.round(st.rain.length * clamp(rainAmt * 0.7));
    for (let i = 0; i < nRain; i++) {
      const d = st.rain[i];
      const y = ((d.y0 + t * d.sp) % (H + 300)) - 150;
      add(d.x, y, 9, d.len, 0, 0.95 * clamp(rainAmt), { blue: 1 });
    }

    const g = easeOut(c / 0.6 + 0.25);
    for (const m of st.meadow) {
      const sway = Math.sin(t * 0.35 + m.ph) * 50 * I;
      const mi = { ...m.inks, green: 1 - 0.45 * S, yellow: (m.inks.yellow || 0) + 0.6 * S };
      add(m.x + sway, H * 1.04, W / 11, H * (0.1 + 0.22 * g + 0.15 * soakedFrac) * m.hv * (0.9 + 0.1 * I), 0, 1, mi);
    }
    for (const b of st.blades) {
      const gb = easeOut((c - b.start) / 0.4);
      if (gb <= 0) continue;
      const h = b.h * gb * (0.85 + 0.15 * I);
      const bi = { ...b.inks, green: 1 - 0.45 * S, yellow: (b.inks.yellow || 0) + 0.6 * S };
      add(b.x + Math.sin(t * 0.6 + b.ph) * 22 * I, H - h * 0.45, b.w, h * 0.55, b.lean + Math.sin(t * 0.5 + b.ph) * 0.06, 1, bi);
    }

    const hx = st.hero.x + Math.sin(t * 0.2) * 30 * I;
    const hy = st.hero.y + Math.cos(t * 0.17) * 20 * I;
    for (const m of st.mids) {
      const u = c - m.start;
      const pull = 0.32 * smooth(0.15, 1.0, c);
      const x = m.x + (hx - m.x) * pull + Math.sin(m.y * 0.004 + t * 0.35 * I + m.ph) * 50 * I;
      const y = m.y + (hy - m.y) * pull + Math.cos(m.x * 0.0035 + t * 0.3 * I + m.ph) * 35 * I;
      if (u < 0) {
        add(x, y, 26, 26, 0, 1, { blue: 1 });
        continue;
      }
      const fu = u * 1.5;
      const R = m.size * Math.pow(I, 0.25);
      add(x, (y + H) / 2, R * 0.14 + 8, (H - y) / 2 + 30, Math.sin(t * 0.4 + m.ph) * 0.03, 0.95 * smooth(0.12, 0.4, fu), { green: 1 });
      flower(x, y, R, fu, m.petals, m.rot, m.inks, S, I, t);
      if (fu > 0.6) {
        const k = clamp((fu - 0.6) / 0.6);
        for (let i = 0; i < Math.min(5, m.nKids); i++) {
          const kd = m.kids[i];
          const kx = x + Math.cos(kd.a) * R * (0.9 + 0.8 * k) + Math.sin(k * 3 + kd.ph) * 40;
          const ky = y + Math.sin(kd.a) * R * 0.5 - k * k * H * 0.8 * kd.rise - Math.abs(Math.sin(k * kd.hops * Math.PI + t * 2.5)) * 22 * I * (1 - k);
          const kr = Math.max(14, R * 0.22) * (1 - 0.4 * k);
          add(kx, ky, kr, kr * 1.1, 0, 1.1 * (1 - smooth(0.75, 1, k)), { [kd.ink]: 1 });
        }
      }
    }

    flower(hx, hy, st.hero.R * Math.pow(I, 0.15), c * 0.9, st.hero.petals, st.hero.rot, st.hero.inks, S, I, t);
    return { clock: +c.toFixed(4), next: +S.toFixed(4), rain: +clamp(rainAmt).toFixed(4), soaked: +soakedFrac.toFixed(4) };
  }

  // Hatchlings, where they leave their flowers.
  function handoff(st) {
    const outPts = [];
    for (const m of st.mids) {
      for (let i = 0; i < Math.min(5, m.nKids); i++) {
        outPts.push({ x: +(m.x / W).toFixed(4), y: +(m.y / H).toFixed(4), ink: m.kids[i].ink });
      }
    }
    return outPts;
  }

  return { label: 'Spring', takes: "Winter's frozen points", gives: 'hatchlings (small ink blobs that float away)', build, scene, handoff };
})();

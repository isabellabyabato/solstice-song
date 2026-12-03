// Shared team config for NMDE 401 "Endless" (Earth System).
// Every season system (Winter, Spring, Summer, Autumn) loads this file.
//
// Earth System rules:
// 1. Use 1 thing from the previous season in your season, and change it.
// 2. The climate-change slider changes how fast the season turns into the
//    next one, and how intense it is.
// 3. Only gradients, on a white background.

const SHARED = {
  FRAMES: 220,
  W: 1920,
  H: 1080,

  // Season order: each season receives one thing from the one before it.
  ORDER: ['winter', 'spring', 'summer', 'autumn'],

  // Rule 2a, speed. Returns the season clock for a frame.
  // 0 = season starts, 1 = season is over and the next one takes over.
  // At 0% warming the season ends exactly on frame 220.
  // At 100% warming it ends around frame 119, and the rest belongs to the next season.
  seasonClock(frame, warming) {
    return ((frame - 1) / (SHARED.FRAMES - 1)) * (1 + 0.85 * warming);
  },

  // Rule 2b, intensity. 1 = normal, 2 = maximum warming.
  // Use it to scale size, count, saturation and motion.
  intensity(warming) {
    return 1 + warming;
  },
};

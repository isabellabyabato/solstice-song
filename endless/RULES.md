# Endless — Earth System rules and conditionals

Four season systems (Winter: Sadie, Spring: Isabella, Summer: Antonio, Autumn: Sharon) and one team system that merges them into a full year.

## Earth System rules (whole team)
1. Use 1 thing from the previous season in your season, and change it.
2. The climate-change slider changes how fast the season turns into the next one, and how intense it is.
3. Only gradients, on a white background.

## How it's built
- `engine.js` is shared by all four seasons. It draws the look, chains the seasons, runs the full year, and handles the UI and exports.
- `seasons/winter.js`, `spring.js`, `summer.js` and `autumn.js` each describe one season's scene as soft density blobs (metaballs) in five ink colors: blue, green, yellow, orange and pink.
- Where blobs touch, they fuse. In each season the shapes flow into each other instead of popping up on their own.
- Each season has one big hero shape, cropped by the edge, with shapes of very different sizes around it.

## Rule 1: the chain (each season takes one thing from the previous one)
| Season | Takes | Changes it into | Gives the next season |
|---|---|---|---|
| Winter | Autumn's fallen leaves | Frost creeps over the leaves on the ground and turns them from orange into blue ice crystals | **Frozen points**: snowflakes that fall, slow down and freeze still in mid-air |
| Spring | Winter's frozen points | Some become eggs that bloom into flowers; the rest melt into rain that soaks into the meadow and makes it grow | **Hatchlings**: small ink blobs that hop out of the flowers |
| Summer | Spring's hatchlings | Fireflies that rise, glow and burst like fireworks | **Fruit**: each burst ripens into a hanging fruit |
| Autumn | Summer's fruit | Each fruit becomes a cluster of leaves that turn green → yellow → orange → red, let go and flutter down | **Fallen leaves**: where each leaf lands |

The chain is a loop, so the engine runs it twice. The first lap starts Winter from a stand-in set of fallen leaves. The second lap uses the real handoffs all the way round. The handoffs are saved in `*_output.json` (`chain`).

## Color space (instead of empty white)
Winter, Summer and Autumn fill their background with big fields of color, like Spring does, so there's color everywhere, including when mirrored:
- **Winter:** a pink-purple night sky, a dark teal treeline, a band of icy blue, green and pink clouds, and a tall blue snowdrift.
- **Summer:** a pink-orange sunset sky, a band of yellow, orange, pink and teal clouds, yellow sand, and a bigger sea.
- **Autumn:** a purple-pink dusk sky, a band of orange, yellow, pink and green clouds, and a thick carpet of fallen leaves that grows through the season.

The middle band is the engine's `colorBand()`. Its clouds drift slowly and overlap, so they print as solid color.

**Note on rule 3:** these seasons no longer have a white background; the paper only shows through in the gaps. Check with the team whether rule 3 should change to "gradients and color fields".

## Season ink colors
- A season can swap one of the five ink colors for its own shade.
- **Winter** prints its green as a dark **pine green** (RGB 34, 96, 76), so its treeline, evergreens and holly read as pine. The other seasons keep the bright spring green.
- In the full year, the green fades from pine to spring green during the Winter → Spring morph, and back again during the Autumn → Winter morph.

## What's in each scene
- **Winter:**
  - a giant snowflake (hero);
  - aurora ribbons in green, pink and yellow;
  - a moon;
  - two strings of twinkling holiday lights;
  - evergreens with holly;
  - falling and freezing snowflakes (blue and pink);
  - frosted leaves;
  - a snowdrift.
- **Spring:**
  - a giant flower (hero) that grows from an egg;
  - smaller flowers;
  - rain;
  - a meadow;
  - hatchlings.
- **Summer:**
  - a giant sun (hero);
  - fireworks that ripen into fruit;
  - a palm tree;
  - sunflowers;
  - a striped beach umbrella;
  - watermelon slices;
  - bouncing beach balls;
  - drying grass;
  - ocean waves.
- **Autumn:**
  - a huge tree (hero, 0.66 × the frame height, cropped by the top edge) with five branches, whose leaves turn and fall;
  - two much smaller trees off to the sides for contrast: a medium yellow one (about a quarter of the hero's size) and a small pink one (about an eighth);
  - apples that drop and roll;
  - pumpkins, including a glowing jack-o'-lantern;
  - mushrooms;
  - birds flying south;
  - slanted rain;
  - gusts of wind;
  - (switched off for now, `CRAZY_LEAVES` in autumn.js) a swirl of about 90 bright leaves (pink, yellow, green) circling the middle of the frame in the wind;
  - (switched off for now) **mirror leaves** (only when the Mirror is above 1): about 45 big leaves that drift outward through the exact slice the mirror copies, so every mirrored slice fills with leaves. They fade in as the mirror turns on.

## Rule 2: climate slider
`warming` goes from 0 to 1. Every season uses the same two functions from `shared.js`:

- **Speed:** `clock = (frame − 1) / 219 × (1 + 0.85 × warming)`.
  - The season is over when the clock reaches 1.
  - At 100% warming that happens around frame 119 of 220, so the next season arrives early.
- **Intensity:** `I = 1 + warming`. Each season uses it its own way:
  - **Winter:** heavier snowfall, stronger wind, more freezing snowflakes.
  - **Spring:** more flowers and hatchlings, heavier rain, bigger shapes.
  - **Summer:** a bigger sun, pulsing rays, bigger waves, more fireworks.
  - **Autumn:** stronger wind, so leaves blow farther; bigger leaves and pumpkins.
- **Every season also:** stronger ink, more drift, and a stronger wiggle.

**Next season arriving:** between clock 0.82 and 1.12, the next season's colors move in.
- **Winter:** the thaw. Green and pink rise from the bottom, and the snowflake melts.
- **Spring:** yellow and orange swell up from the bottom.
- **Summer:** the sun sets, the sea calms, and red-orange sweeps in from the side.
- **Autumn:** cold blue sweeps down from the top.

## Rule 3: gradients on white (flow lines style)
- **Lines, not fills:** the blobs are drawn as thousands of wavy pen lines.
  - Lines follow the outlines of shapes, burst outward from dense centers, and drift through the white space.
  - Each piece of line takes the ink color under it, mixing at most two inks so colors stay clean.
- **Hand-drawn:** lines taper like pen pressure, have a slight tremor and occasional pen lifts, and form small ink blots.
- **Watercolor:** a light wash fills only the inside of shapes, so open areas stay white. Drifting patches wash it away again.
- **Finish:** a liquid wiggle (3-step boil) and crinkled paper go over everything.
- **Riso:** the same scenes can also be printed in riso style (Style menu):
  - **Flat ink:** each ink prints as flat spot color, with a sparse speckled tint in the faint areas.
  - **Overprint:** yellow and pink print on top and mix (yellow over blue = green, pink over blue = purple).
  - **Knockouts:** blue, green and orange knock each other out, leaving a thin white paper gap where two of them meet.
  - **Texture:** every ink layer gets full-resolution speckle grain (tiny white flecks) and soft blotchy patches where the ink went on thin.
  - **Misregistration:** each ink drum is a few pixels off in position and slightly rotated. It's more off with warming and wanders slightly from frame to frame.

## Slider animation
- **Climate warming** and **Mirror** don't jump when you move them. The shown value eases toward the slider over about a second, slowing down as it arrives.
- **Warming:** as it eases, the season clock, intensity and wiggle shift gradually, and the scene re-builds along the way.
- **Mirror:** between two levels, the next level's slices fade in on top of the current ones, so new slices appear gradually.
- **Exports:** exports always use the exact slider values, never a halfway step.

## Threshold and Ramp
Every shape is a soft density field, and these two sliders decide how that density becomes ink, in both styles:
- **Threshold** (0.15–1.5, default 0.55): how much density a spot needs before the ink prints solid.
  - **Lower:** shapes swell, merge into each other and fill the frame.
  - **Higher:** shapes shrink and separate, leaving more paper.
- **Ramp** (0.005–0.6, default 0.04): how wide the soft edge is around the threshold.
  - **Low:** hard, cut-out edges.
  - **High:** soft, airbrushed gradients.
- In flow lines, they also change where lines get thick and colored and where the wash fills in.
- Both sliders animate smoothly like Climate warming and Mirror, and exports use their exact values.

## Mirror (kaleidoscope)
- **The Mirror slider** goes from 1 to 12:
  - **1:** the normal frame;
  - **2:** the left half is mirrored onto the right;
  - **3:** four mirrored quadrants;
  - **each step after that** adds another pair of slices around the center (6, 8, … up to 22 slices at 12).
- Every other slice is flipped, so neighboring slices always line up with no seams.
- The image zooms in just enough that no slice runs off the edge of the picture.
- **Paper stays natural:** the mirror happens after the wiggle and before the paper texture, so the paper isn't mirrored.
- **Export folder:** exports made with a mirror go to their own folder, for example `year_lines_mirror3/`.

## Full year (team system)
- **220 frames total, 55 per season:**
  - Winter: frames 1–55;
  - Spring: frames 56–110;
  - Summer: frames 111–165;
  - Autumn: frames 166–220.
- Each season plays its whole 220-frame clock squeezed into its 55 frames.
- **Morphing:** in the last 8 frames of each season, its blobs morph into the first frame of the next season.
- **Looping:** Autumn morphs back into Winter, so frame 220 flows into frame 1 and the year loops endlessly.

## Output
- `output/year_lines/warming_000` and `warming_100`: frames `001.png`–`220.png` (1920 × 1080), `year_output.json`, and `contact_sheet.png`.
- Any single season can be exported on its own too: pick it in the Season menu and press **Export frames**.

## APC40 mkII (MIDI)
- **Open the page in Chrome** (`localhost:8850/endless/`) and allow MIDI when Chrome asks. The status next to the MIDI buttons shows the connected device.
- **Track faders 1–5** control the five sliders in page order:

  | APC40 | Slider |
  |---|---|
  | Fader 1 | Frame |
  | Fader 2 | Climate warming |
  | Fader 3 | Threshold |
  | Fader 4 | Ramp |
  | Fader 5 | Mirror |

- **First knob** (top-left track knob, CC 48, and also the first device knob, CC 16): **Pitch**. It shifts every pad sound by −12 to +12 semitones, with the middle position as normal pitch. The Pitch slider on the page shows the value.
- **Scene launch buttons 1–5:** Winter, Spring, Summer, Autumn, Full year.
- **Play button:** play / pause.
- **Clip grid, column 1, row 1 (top-left pad, Note 32):** plays an **808 kick**, synthesized in the browser (a sine drum with a fast pitch drop, a long tail and a little clipping). The pad lights green. The **808** button on the page plays it too. Chrome only allows sound after the page has been clicked once.
- **MIDI Learn:**
  1. Click **MIDI Learn**.
  2. Click any control on the page (it gets a dashed outline).
  3. Move a knob or fader, or hit a pad, on the APC40 to assign it.

  Mappings are remembered in that browser. **Reset MIDI** restores the defaults.
- Faders still feed the slider animation, so moves glide smoothly. MIDI is ignored during exports.

## APC40 clip grid: sounds and shapes
- **Column 1, drum kit (green pads), top to bottom:** 808 kick, snare, clap, hi-hat, cowbell. All are synthesized in the browser.
- **Column 2, Jersey club (pink pads), top to bottom:**
  1. **Kick bounce:** a pack kick played in the Jersey kick-roll pattern.
  2. **Gunshot:** the classic Jersey club gun sound.
  3. **Clap.**
  4. **Vocal chop:** a short 3-second vocal loop.
  5. **808 sub.**

  The samples come from the free, royalty-free **BRICK CITY** pack by Loop Cult (SoundPacks.com), saved in `samples/brick-city/` with its license PDF. If a sample can't load, a synthesized version plays instead. Hitting a pad again restarts its sound.
- **Column 3, more Jersey club (pink pads), top to bottom:**
  1. **Bed squeak:** a real recording, "Bed Squeak" by semccab (Freesound, via Pixabay, royalty-free), in `samples/pixabay/bed-squeak.mp3`. On load the app keeps the loudest 3 seconds and normalizes the volume. If the file is missing, a synthesized creak plays instead.
  2. **Whip crack:** your recording `samples/pixabay/crack-the-whip.mp3` (1.1 seconds). It falls back to a synthesized crack if the file is missing.
  3. **Vocal chop 2:** a pack sample.
  4. **Siren:** a pack sample.
  5. **OHHHH:** a synthesized hype vocal.
- **Column 4, dubstep (blue pads), all synthesized, top to bottom:**
  1. **WUB:** a wobble bass, quarter notes at 140 BPM.
  2. **Fast wub:** a triplet stutter.
  3. **"I'll kick your butt"** (Smash Bros voice clip, your file `samples/pixabay/ill-kick-your-butt.mp3`). It replaces the yoi growl, which still plays as a fallback if the file is missing.
  4. **Screech:** a metallic lead.
  5. **Sub drop:** a falling sub with a hit.
- **Column 5 (red pads), top to bottom (your files, in `samples/pixabay/`):**
  1. Car crash and siren (5.1 s).
  2. "1240 via Pavion" tag (1.3 s).
  3. "This is trap music" tag (2.5 s).
  4. F1lthy producer tag (5.9 s).

  5. Your file `tmp_7901` (saved as `extra-7901.mp3`).

  Hitting a pad again restarts its sound.
- **Column 6 (red pads), top to bottom (your files, in `samples/pixabay/`):** Sans voice, Lego Yoda death, Lego die, anime "wow", "Yo Pierre".
- **Column 7 (red pads), rows 1–3 (your files):** Bonnie's lullaby, FNAF scream, kids "yay", explosion, goofy trumpet.
- **Column 8 (red pads), rows 1–4:** cartoon boing, Mario Paint baby, tuba, wah wah. Row 5 is free.
- **Backing track:** tick **Backing track (lo-fi drums, 65 BPM)** to loop your `lo-fi-drums_65bpm.wav` (2 bars, 7.4 s, loops seamlessly) under everything; untick to stop. **Track volume** sets its level, and it goes through the echo and reverb knobs.
- **Knobs 2 and 3:** echo (a dotted-eighth delay at 140 BPM; more = louder and more repeats) and reverb. They're the top-row knobs CC 49 and 50, and also device knobs CC 17 and 18. Both start dry.
- **Every pad in the grid** also drops a shape from the **previous season** at the pad's spot (column = left to right, row = top to bottom). It pops in, wiggles, floats up and fades over 1.8 seconds, in the current style, and gets mirrored.

  | Current season | Shapes it gets (from the previous season) |
  |---|---|
  | Winter | leaf, pumpkin, apple (Autumn) |
  | Spring | snowflake, holly, light bulb (Winter) |
  | Summer | flower, egg, hatchlings (Spring) |
  | Autumn | sun, firework, beach ball (Summer) |

- Shapes only appear live, never in exports.
- Chrome only plays sound after the page has been clicked once.

## Every sound launches a kaleidoscope shape
- Every sound (pads and page buttons) launches a shape from the **previous season** out of the center of the frame.
- The shape starts small, then grows, spins and flies outward slowly over 6 seconds, and fades.
- **With the mirror on**, it travels through the slice the mirror copies, so it blooms out in every mirrored slice like a kaleidoscope.
- **With no mirror**, six copies burst out in a ring.
- The same sound always launches the same shape.
- **Style:** riso only for now (flow lines are switched off, but the code is kept).

## Cancelling sounds
- **Hit a pad again to cancel its sound:** any sound longer than 1.5 seconds (tags, voice clips, lullaby, siren, tuba…) stops on the second hit. Short hits (kicks, claps, whip, gun…) restart instead, so they can be played in rhythm.
- **Clip Stop buttons 1–8** (the row under the grid, Note 52 on channels 1–8): each cuts whatever is playing in its column.
- **Stop everything:** the APC40's **Stop All Clips** button (Note 81), or **Stop sounds** on the page, cuts every pad sound at once. 

## Synthwave chord pads (columns 1–2)
- The first 10 pads (column 1 top to bottom = chords 1–5, column 2 top to bottom = chords 6–10) play dissonant synthwave chords: detuned saw pads with a square bass note, a lowpass filter that swells open, about 2.2 seconds long, through the echo and reverb knobs. The pitch knob transposes them.
- **The key follows the season on screen:** Winter = A minor, Spring = D7 (D mixolydian, home chord D9), Summer = C major, Autumn = G dorian (bittersweet minor).
- Each pad plays a scale degree in that key, stacked 1-3-5-7-9 with a bass note. Even-numbered pads add an 11th that clashes with the 3rd.
- They still launch the kaleidoscope shapes. The original drum and Jersey sounds on these pads are replaced.

## Hold to sustain
- **Chord pads (columns 1–2):** hold a pad and the chord keeps ringing. Let go and it fades out over about 0.7 seconds. A quick tap still rings out over about 2 seconds. It's capped at 30 seconds.
- **Sample pads:** hold and the sample keeps looping. Let go and it finishes its current pass, then stops.
- It works with APC40 pads (note-off) and the page buttons (press and hold). The synthesized one-shots (dubstep wubs, screech, sub drop) don't sustain.

## Chord keys (page)
- The page's sound buttons are gone. In their place is a row of 12 big chord keys, **C to B**. Each plays a synthwave chord rooted on its note, and the chord type follows the season on screen:
  - **Winter:** m9
  - **Spring:** 9 (dominant, the D7 feel)
  - **Summer:** maj9♯11
  - **Autumn:** m6/9
- Hold a key to sustain the chord. Each press also launches a kaleidoscope shape.
- All the APC40 pads keep their sounds. The knobs (pitch, echo, reverb), Stop sounds and the backing track stay.

- **Keyboard:** A W S E D F T G Y H U J play C to B (laid out like a piano). Hold several at once to stack chords. On a touchscreen, several fingers on the keys also works.

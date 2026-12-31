# Quality levels: what a frame costs

Measured 2026-12-30 with `node tools/qualitytime.mjs` on an RTX 3090 and a
24-core Threadripper, headless Chromium, 1600x1000 window, while other work ran
on the machine. Levels are in `src/game/scene/quality.ts`.

## What costs most

Draw calls and triangles, not pixels. Before this change a downtown frame made
2,025 draw calls and 6.06 million triangles. Halving the resolution changed its
time by under 1% on this GPU; dropping the shadow pass took it from 12.3 to
7.3 ms, and dropping buildings and props to 4.7 ms. AO, bloom and multisampling
were each under 3%. The cause: each kind of building or prop is one mesh for the
whole city, so every tree on the map was drawn, twice.

`instanceculler.ts` fixes the shadow half at every level, with the same picture.

## The levels

| | high | medium | low |
|---|---|---|---|
| pixel ratio, at most | 2 | 1.25 | 0.75 |
| multisampling | 4x | 4x | off |
| sun shadows | 4096, every frame | 2048, every frame | 2048, redrawn every 40 m, no car shadows |
| AO | on | on | off |
| bloom | on | on | on |
| haze ends, props stop | 2000 m, never | 1600 m | 900 m |

| shot | high: calls, Mtri, ms | medium | low |
|---|---|---|---|
| downtown | 1907, 4.02, 8.2 | 1702, 2.44, 6.6 | 785, 1.35, 4.0 |
| terrace | 1341, 3.43, 5.3 | 1291, 2.25, 4.9 | 502, 1.22, 2.8 |
| suburb | 798, 3.49, 3.5 | 718, 1.97, 2.9 | 232, 0.96, 1.7 |

`low` is timed between two redraws of its shadow map. On a
15 second drive over 213 m, 14 frames redrew it, at 8.7 ms of CPU time each
against 5.7 ms for the rest (medians, GPU time not included).

On a CPU renderer (SwiftShader, 1024x640, downtown), an earlier `low` with no
shadows at all took 0.63 s a frame against 2.52 s for `high`. Multisampling
matters there: `high` without it took 1.51 s.

## What is not known

**No integrated graphics was tested.** That `low` holds 30 fps on such a laptop
is a hope backed by a frame with about a third of the triangles, 30 to 40% of
the draw calls and, on a 1x screen, 56% of the pixels. It needs one run on a
real one. If it falls short, look next at the 785 draw calls left downtown, and
at the logarithmic depth buffer, which stops a GPU rejecting hidden pixels early.

## The automatic choice

A first guess from the graphics chip's name, then a step down after about four
seconds under 40 fps, never up. It is not remembered between visits. Off in dev,
so a tool's picture does not depend on how busy the machine is.

## Loading

The production build downloads 1.77 MB: 1.34 MB of textures, 0.43 MB of script.
From opening the page to the game's canvas took 7.2 s here with no throttling,
and 28 s at 20 Mbit/s with the CPU slowed four times. The download is not the
problem: a profile gives 6.4 s to generating the city, spread over many
functions with none above 0.7 s. The large win is to generate it at build time
and ship the result as data, which is a change of its own.

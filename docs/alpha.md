# Alpha: what it is and when it is done

Agreed with the owner on 2026-12-30. The audience is **friends with a link**:
people who open the page cold and play without the owner beside them. The
target device is an **ordinary desktop or laptop**, integrated graphics
included; phones may work but do not block. **Playability comes before the
look** when they compete.

A box is ticked only with evidence (a test, a tool's output or a picture) in the
PR that ticks it.

Checked on 2026-12-31 against `main` at #684. `[x]` is met on the evidence
named; `[~]` is built, with a part only a person or other hardware can settle.

## A. The full playthrough works

- [x] A new save can reach and beat the tenth rival: `npm run ladder`, nothing
      granted (#661, #665, #669, #674). On 2026-12-31 the skilled driver on Normal and the
      weak one on Relaxed each claimed all ten on seeds 1, 2 and 3, in about two
      hours of game time.
- [x] Beating the ladder has an ending, and the city stays open (#679, #681).
- [~] Races and rivals are tuned against `docs/research/human-pace-347.md`, with
      Relaxed, Normal and Hard (#674, #680); the baseline is current. Speed-run
      targets only scale with difficulty, and no person has raced it yet.
- [x] Every pursuit can end (#678). All 360 runs of 10 minutes at heat 1, 3 and
      6 ended.
- [x] Collectibles are frozen as data (#469, #671).

## B. A front door

- [x] Title, pause and settings: difficulty, volume, graphics, controls, reset
      save with a confirmation (#660, #662, #680).
- [x] The first minutes teach driving, the map and the first event; played cold
      with real keys (#660, #682).
- [x] The version is on the title screen, and so is Send feedback (#660).
- [x] No WebGL, a crash or a lost context says so in words (#660).

## C. Sound and controls

- [~] Engine, tyres, crashes, sirens and three music loops, all generated in
      code (#667, #668, #677). Measured by `npm run soundcheck`; nobody has
      judged it by ear.
- [~] A gamepad plays the whole game, menus included (#663). Tested with a
      simulated pad only.

## D. The look holds up

- [x] three.js 0.188, matching the approved look (#659).
- [x] HUD and menus are one design (#586, #676).
- [x] All 44 cars are at one standard (#584, #673). The Kestrel GLB stays off.
- [x] Night reads well, and there is rain with wet roads (#585, #672, #675).

## E. It runs

- [~] Low, medium, high and an automatic choice (#662). Downtown on an RTX 3090:
      2.4, 3.6 and 4.2 ms a frame. Thirty frames a second at low on integrated
      graphics is inferred, not measured.
- [x] Cold open to the title: 1.7 s here, 5.7 s at 20 Mbit/s with a processor
      slowed four times; about 3 MB (#666, ADR-0014).

## Known faults

- One night picture came out black under a normal HUD. It has not come back in
  about 19,000 checked frames; the cause is unknown (#677).
- Police cars can overlap yours in the simulation; the drawing hides it (#684).
- Slow contact with police can bust you in about four seconds.
- Messages crowd each other after a rival win, and the crash camera can end up
  behind a wall.
- Holding the throttle from the start without steering ends in the river.
- On Normal the second-to-last rival, Ghost, is a wall for a weak driver.
- Two billboards and a camera stand in a road at junctions (#671).
- Firefox, Safari, Windows and a real phone are untried.

## Wanted, does not block

City extras: #368 bumpier roads, #266 density by district, #259 car parks. None
was started.

## Standing decisions for this run

- Visual changes merge on Claude's judgment, with before and after pictures
  sent to the owner, who can ask for any of them to be undone.
- One deploy, when A to E are met and checked, marked as a GitHub pre-release.
- The owner's roads never move, #11 stays open, nothing third-party ships.

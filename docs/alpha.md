# Alpha: what it is and when it is done

Agreed with the owner on 2026-12-30. The audience is **friends with a link**:
people who open the page cold and play without the owner beside them. The
target device is an **ordinary desktop or laptop**, integrated graphics
included; phones may work but do not block. **Playability comes before the
look** when they compete.

A box is ticked only with evidence (a test, a tool's output or a picture) in the
PR that ticks it.

## A. The full playthrough works

- [ ] A new save can reach and beat the tenth rival with no blocker, shown by a
      scripted run and not only by unit tests.
- [ ] Beating the ladder has an ending, and the city stays open after it.
- [ ] Races, rivals and speed runs are tuned against
      `docs/research/human-pace-347.md`; `docs/city-baseline.json` is current.
- [ ] Every pursuit can end at every heat level (`npm run endings`).
- [ ] Collectibles are frozen as data, so saves survive map changes (#469).

## B. A front door

- [ ] A title screen, pause, and settings: volume, graphics quality, controls
      help, reset save with a confirmation.
- [ ] The first minutes teach driving, the map and the first event.
- [ ] Testers can see the version and know how to send feedback.
- [ ] A failure (no WebGL, a crash, a lost context) says so in words.

## C. Sound and controls

- [ ] Engine, tyres, crashes and sirens sound like themselves; some music.
      Generated in code or CC0, one credits row per file.
- [ ] A gamepad plays the whole game, menus included.

## D. The look holds up

- [ ] three.js 0.188 is in, with the colours retuned (#653).
- [ ] HUD and menus are one design (#586).
- [ ] The cars a player meets most are at one standard (#584, #620).
- [ ] Night reads well, and there is wet weather (#585).

## E. It runs

- [ ] Quality levels exist and one is picked sensibly on first run; the low one
      is measured, with the method and numbers written down.
- [ ] Load time and download size are measured and reasonable.

## Wanted, does not block

City extras: #368 bumpier roads, #266 density by district, #259 car parks.

## Standing decisions for this run

- Visual changes merge on Claude's judgment, with before and after pictures
  sent to the owner, who can ask for any of them to be undone.
- One deploy, when A to E are met and checked, marked as a GitHub pre-release.
- The owner's roads never move, #11 stays open, nothing third-party ships.

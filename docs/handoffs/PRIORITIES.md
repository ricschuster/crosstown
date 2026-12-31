# Priority list

The single live copy. Read it at the start of each session, show the owner the
open items starting with "FOCUS NOW", and ask which to take. Update it in the
session's last PR.

Keep it under 8 KB: one or two lines an item, with a pointer for the detail.
Finished items go to [`PRIORITIES_ARCHIVE.md`](PRIORITIES_ARCHIVE.md), parked
ones to [`PRIORITIES_LATER.md`](PRIORITIES_LATER.md); neither is read at session
start. No session log here; the dated handoffs hold that.

## FOCUS NOW

**The alpha.** The owner set this goal on 2026-12-30. What it means, what is
left and the standing decisions are in [`../alpha.md`](../alpha.md); it replaces
the "look first, then races" order. The two items below are part of it.

1. **three.js 0.188 (#653) is held for its look.** 0.186.1 (#633) had blanked
   the city since 2026-10-04 (the AO pass lost its depth texture); fixed, and
   0.187 matches the old look. 0.188 turns brick from deep red to a paler pink,
   fades the tyre marks and lifts streets slightly. Retune the brick and road
   colours for it, then merge and send the owner before and after. Not armed.
2. **The Kestrel (#620, #584), route D**, in `tools/cars/kestrel.py`:
   - nose and flank: the front wing has a visible edge at the arch and the flank
     is plain. Go on judgment for the alpha; use a reference if one turns up.
   - soft tail, window frame, door line (plan item 5), then the interior
     edge-map comparison, then Tier 2 of #620;
   - brake lights at night are unchecked, and a faint red haze by the right rear
     corner under braking is unexplained.

   Read [2026-10-04](2026-10-04.md), first entry, for the gotchas.

## Waiting on the owner

- #579-#583 (look phases 0 to 4) are built and still open: close on their word.
- #484: drawn road ends the sync moves; the owner drags r57 and d0-100.
- #514: the remaining railway questions.
- #11 is the look's tracking issue. Never close it.

## Parked

Everything parked is in [`PRIORITIES_LATER.md`](PRIORITIES_LATER.md); the alpha
list takes some of it up.

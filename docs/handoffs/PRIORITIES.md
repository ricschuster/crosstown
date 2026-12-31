# Priority list

The single live copy. Read it at the start of each session, show the owner the
open items starting with "FOCUS NOW", and ask which to take. Update it in the
session's last PR.

Keep it under 8 KB: one or two lines an item, with a pointer for the detail.
Finished items go to [`PRIORITIES_ARCHIVE.md`](PRIORITIES_ARCHIVE.md), parked
ones to [`PRIORITIES_LATER.md`](PRIORITIES_LATER.md); neither is read at session
start. No session log here; the dated handoffs hold that.

## FOCUS NOW

Carried over from the 2026-10-04 handoff, plus what turned up on 2026-12-30.
The owner has not re-ordered it since.

1. **CI housekeeping.** Dependabot auto-merge has failed with `startup_failure`
   on every run since 2026-12-06, cause unknown; #653 and #654 wait on it. Also
   proposed: skip the full CI on PRs that change only `*.md` (not all
   of `docs/`: the tools read JSON there) and lint the workflow files. The
   branch protection change that needs is the owner's to approve first.
2. **Look at the city after the three.js bumps.** 0.186.1 (#633) went in on
   green CI only, `main` is on 0.187, and #653 is 0.188. Look before merging it.
3. **The Kestrel (#620, #584), route D**, in `tools/cars/kestrel.py`:
   - nose and flank: the front wing has a visible edge at the arch and the flank
     is plain. **Needs a reference from the owner; ask first.**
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

## Order after this

The look first (#11), then races. Both, and everything parked, are in
[`PRIORITIES_LATER.md`](PRIORITIES_LATER.md).

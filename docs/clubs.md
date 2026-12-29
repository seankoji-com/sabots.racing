# Clubs round the harbour

A sailor can race and start Free sail from twelve places. **Change club** on the menu opens the list. The choice is kept in the browser for each sailor in the clubhouse.

The clubs are named after their suburb or bay. No real club's name, badge or colours are used, so keep it that way when adding one.

## What changes from place to place

- **Race courses.** Each club uses the Lane Cove courses with the same start line and the same angles to the wind. Legs are 18% shorter to 24% longer, to fit the water. The full river course is called the long course away from Lane Cove, and river laps are called local laps.
- **Shore.** A boat that gets too close to the bank is put back on the course. Powerboats only cross where they have open water all the way. The rowing crews train at Lane Cove only.
- **Free sail** starts off the club's ramp, and its four buoys lie off the club.
- **Saves.** Best times, ghosts and skill stars are kept for each club. The season's points, series, scorebooks and speed record are shared. Saves made at Lane Cove before there was a choice keep their old names.

River ladder, First sail and the two-player game stay on the Lane Cove River.

The Unity player draws only the Lane Cove River. Choosing another club moves the sailor to the Three.js player, and coming back to Lane Cove moves them to Unity again. If the harbour can't be loaded, the visit carries on at Lane Cove and the saved choice is tried again next time.

## Where it is

| File | What it holds |
| --- | --- |
| `src/harbour/clubs.ts` | Each club's name, story, shed, start and course size |
| `src/harbour/clubs.json` | Open water, deck and launching place for each club, worked out from the chart |
| `src/harbour/picker.ts` | The list and its chart |
| `src/harbour/selection.ts` | The saved choice |
| `src/render/harbour/clubhouses.ts` | The sheds |
| `atClub` in `src/sim/boat.ts` | Lays a course at a club |

## Moving or adding a club

1. Edit `SITES` in `src/harbour/clubs.ts` and give a new club a shed style in `src/render/harbour/clubhouses.ts`. Never change the `id` of a club that has been released, because saves use it.
2. Run `node tools/environment/clubs.mjs`. Run it after rebuilding the harbour chart too.
3. Run `npx vitest run tests/clubs.test.ts`. It sails a fleet round every club and fails if a leg, the start, the menu's boat or a finished boat would meet the shore.
4. Look at the shed from the water, from the menu and in Free sail.

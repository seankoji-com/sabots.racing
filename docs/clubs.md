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

## What to look for in Free sail

| Start at | Where to sail |
| --- | --- |
| Drummoyne | Head past Snapper Island towards the cranes and long workshop roofs on [Cockatoo Island / Wareamah](https://www.harbourtrust.gov.au/media/jp1lbs52/cockatoo-island-wareamah-master-plan.pdf#page=29). Round the island to see the other side of the dockyard. |
| Snails Bay | Follow the southern shore east past the [Walsh Bay wharves](https://www.walshbayartsprecinct.nsw.gov.au/news/creating-future-heritage). Look across to the wheel at [Luna Park](https://www.lunaparksydney.com/our-history) and watch for a train on the bridge. For a detour, turn into Darling Harbour before Walsh Bay and look for [Endeavour](https://www.sea.museum/en/whats-on/our-fleet/endeavour) beside [HMAS Vampire](https://www.sea.museum/en/whats-on/our-fleet/hmas-vampire) at the museum. |
| Rose Bay | Look for the [seaplane base](https://www.seaplanes.com.au/faq/) on the shore of Rose Bay. Sail out past [Shark Island](https://www.nationalparks.nsw.gov.au/things-to-do/picnic-areas/shark-island-boowambillee) towards the mast on [Bradleys Head](https://www.nationalparks.nsw.gov.au/venues/bradleys-head-amphitheatre/venue-info). Round the headland and sail north to the [baths at Clifton Gardens](https://mosman.nsw.gov.au/news/council-news/clifton-gardens-baths-and-jetty). |
| Putney | Head upriver past the towers at Rhodes. Turn south into [Homebush Bay](https://historyandheritage.cityofparramatta.nsw.gov.au/blog/2016/11/05/sydney-olympic-park-and-homebush-bay-a-brief-history) to find the rusting hulls among the mangroves, or stay on the river all the way to [Parramatta Quay](https://www.cityofparramatta.nsw.gov.au/community/parks-and-public-spaces/public-squares/charles-street-square). |

The little fleets sail across the wind and give way to you. They add no collision penalties. The game invents their courses, the seaplane flight and the train timetable. With reduced motion on, the wheel stands still and the game leaves out these extra moving boats, the plane and the train.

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

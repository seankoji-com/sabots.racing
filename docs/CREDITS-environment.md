# Lane Cove River and Sydney Harbour sources and credits

The club course uses `public/environment/lane-cove.json` (61 KB) and `public/environment/lane-cove.bin` (1.1 MB). Opening Free sail loads `public/environment/port-jackson.bin` (6.7 MB, about 1.7 MB compressed). All three ship with the game. No map server, weather feed or live vessel feed is needed.

## Data sources

| Source | Used for | Licence | Credit |
|---|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright), through the Overpass API | River banks, building footprints, piers and pontoons, mooring fields, charted piles, parks and bushland, beaches, streets, the club and wharf outlines | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | © OpenStreetMap contributors |
| [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), terrarium encoding, from the Mapzen/Tilezen open elevation mosaic | Hill shapes on both banks and the far skyline | Open data, attribution required ([details](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)) | See below |

Required elevation credit: Mapzen. Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration. United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. The tiles used here cover Sydney only, so the other regional credits in the Mapzen list do not apply.

The baked files contain data derived from OpenStreetMap. They are offered under ODbL 1.0.

## What players see

The game keeps a credit line on screen: "Map data © OpenStreetMap contributors · Terrain: Mapzen · Credits". The OpenStreetMap credit links to https://www.openstreetmap.org/copyright. "Credits" opens `public/credits.html`, a page that ships with the game and lists each source with its credit and licence URI: OpenStreetMap under ODbL 1.0, the elevation sources, the MakeHuman data behind the sailor (CC0 1.0, see `art/sailor/CREDITS.md`), the generated river image and three.js. Both links open in a new tab and give up keyboard focus when clicked. On touch screens the line moves clear of the thumb pads.

The manifest carries the same facts for anyone who has only the data files: `sources.osm.licenceUrl`, `sources.osm.attributionUrl`, `sources.elevation.attribution` and `sources.credits`.

## Free sail on Sydney Harbour

The harbour uses the same origin and metre scale as the club course. Each trip starts off the clubhouse at Longueville. The game keeps the sea visible beyond the closing line of [OpenStreetMap's Port Jackson relation](https://www.openstreetmap.org/relation/15522136). That line between North and South Head marks the limit of the sailing area. The coast, islands, bridge supports, moored boats and piers also constrain where the dinghy can go.

The French Overpass mirror supplied four extracts of OpenStreetMap data at `2026-12-27T11:17:06Z`. They cover the harbour boundary, coastal features and buildings, land cover, and ferry routes. The bridge models also use OpenStreetMap positions checked on 27 December 2026. The archive at `tools/environment/harbour/port-jackson.json.gz` contains the four reduced extracts under ODbL 1.0 and 15 Mapzen Terrarium tiles at zoom 12 under the terms above. The bake reads the club moorings from `lane-cove.json`.

Run the following command offline after rebuilding the club files or changing the harbour bake.

```sh
node tools/environment/harbour/bake.mjs
```

The script checks the archive's SHA-256 before writing the chart. The chart starts with `TTJ1`, a little-endian manifest length and a CRC-32 of the remaining bytes. The UTF-8 JSON manifest contains the coast, tower outlines, piers, moorings and ferry routes. Elevation at 32 m, land cover at 16 m and a sparse distance grid at 4 m follow it. The bake replaces isolated elevation errors using the median of the surrounding five-by-five grid before rounding to metres. The shipped chart's SHA-256 is `3f61045e41049ddb6f76cc5e4de9bd762fe86424832982f8bbf6bc0f35be021d`.

The game uses mapped wharves and routes for ten services. The seventeen ferries follow a repeating four-hour schedule written for the game. Their hulls, speeds, berthing manoeuvres and wash are approximations. The [Sydney ferry network map](https://transportnsw.info/sydney-ferries-network-map) and [the Narrabeen incident report, section 1.8](https://files.parliament.nsw.gov.au/fileapi/ParlFiles/GetArtifact/Narrabeen_Southern_Swan_Final_Report.pdf?serverRelativeUrl=%2Ftp%2Ffiles%2F7023%2FNarrabeen_Southern_Swan_Final_Report.pdf#page=13) informed the routes and the double-ended Manly ferry model.

The [NSW harbour guidelines](https://www.nsw.gov.au/sites/default/files/2021-06/sydney-harbour-superyacht-guidelines.pdf#page=5) describe Sydney's winds and incoming swell. In the game, hills and the stretch of open water upwind affect the local breeze and chop. Exposure to the Heads controls the longer swell. The chart models neither tides nor surveyed depths. Use it only in the game.

The landmark models are original geometry. References include Transport for NSW's [Harbour Bridge dimensions](https://www.transport.nsw.gov.au/sites/default/files/media/documents/rww/projects/01documents/sydney-harbour-bridge/arch-units/sydney-harbour-bridge-arch-units-ref-main.pdf#page=17) and [Spit Bridge study](https://www.transport.nsw.gov.au/system/files/media/documents/2023/moveable-span-bridge-study-volume-2-bascule-and-swing-span-bridges-part-1.pdf#page=113), the Opera House's [roof geometry](https://www.sydneyoperahouse.com/our-story/the-spherical-solution) and the [South Head conservation plan](https://www.environment.nsw.gov.au/sites/default/files/south-head-sydney-harbour-national-park-conservation-management-plan-volume-1.pdf#page=111). The Spit opens on approach. Building colours, estimated heights, trees and individual houses beyond the club are artistic choices.

The wharf models use the [Circular Quay stop map](https://opendata.transport.nsw.gov.au/data/dataset/402c796e-afc6-43da-86e5-bcf7c167f670/resource/88127ad8-3866-498a-baa6-5fb30eec9592/download/circular-quay-public-transport-map.pdf?preview=1#page=1) and the [NSW Manly Wharf heritage record](https://www.environment.nsw.gov.au/maritimeheritageapp/ViewSiteDetail.aspx?siteid=2327). The artist references for the waterfront were [Circular Quay from the water](https://commons.wikimedia.org/wiki/File%3ACircular_Quay_Wharf_From_the_Water.JPG) and [Broadsheet's Manly photograph](https://cdn.broadsheet.com.au/cache/f0/73/f073554404a7fe2f80ff191a15339858.jpg). The game draws both terminals from geometry and ships neither photograph.

## Lane Cove River snapshot

The bake recorded where each extract came from. The same record is in the manifest under `sources`.

| Extract | Overpass instance | Requested | OSM data timestamp |
|---|---|---|---|
| shore (piers, beaches, seamarks, walls) | overpass-api.de | pinned to 2026-12-11T00:00:00Z | 2026-12-11T11:45:35Z |
| water, cover, buildings, roads | overpass.openstreetmap.fr | current data | 2026-12-11T12:09:01Z |

The main Overpass server was at capacity on 11 December 2026 and answered only the first date-pinned query. The French mirror keeps no history, so the other four extracts are a live snapshot taken about twelve hours after the pinned date. Elevation tiles are zoom 14 for the 4.4 km by 3.6 km near field and zoom 12 for the 12.8 km far field.

## Archived inputs

A fresh Overpass query cannot return that live snapshot again, so the five responses the shipped files were baked from are kept in `tools/environment/inputs/`: `osm-<extract>.json.gz` (gzip, about 1 MB in total, 7.1 MB unpacked) and `osm-<extract>.meta.json`, which records the instance, the snapshot asked for and the query. `SHA256SUMS` in that directory lists the SHA-256 checksum of each file. They are OpenStreetMap data under ODbL 1.0.

The 18 elevation tiles are not archived. They come from a fixed public mosaic, and `tools/environment/inputs/DEM-SHA256SUMS` pins the checksum of each one.

The bake reads the extracts from the archive and stops if any extract or tile differs from its checksum. To check by hand:

```sh
(cd tools/environment/inputs && shasum -a 256 -c SHA256SUMS)
(cd .artifacts/environment-raw && shasum -a 256 -c ../../tools/environment/inputs/DEM-SHA256SUMS)
```

## Place

The sim origin (course start) is at 33.83725° S, 151.16990° E, on the Lane Cove River about 150 m south-south-east of the sailing clubhouse at Longueville. Sim +x is true east and +z is true north, so the 085° course and the 030° breeze keep their compass meaning. The nearest bank is 126 m from the start, the line marks and the turning mark.

## What is mapped and what is made up

Real, from the data:

- Both banks, Tambourine Bay, Woodford Bay, the Hunters Hill and Woolwich peninsula, Cockatoo Island and the hills behind them.
- 823 building footprints, each drawn as its smallest enclosing rectangle with a roof.
- 314 piers and pontoons, 38 charted piles (including the Woolwich Baths enclosure), the Longueville Wharf deck and the clubhouse footprint.
- 34 mooring fields. The 360 yachts sit inside those mapped areas, 20 m to 125 m off the bank and at least 150 m from the course. Their exact positions are seeded.
- Parks, bushland, beaches, mangrove wetland and streets, which decide where trees grow and what the waterline looks like.

Made up, and flagged in the data where it matters:

- 1,891 houses. OpenStreetMap has few footprints on the Hunters Hill and Woolwich side, so the bake places houses along mapped residential streets and behind unmapped garden foreshore at a typical lot spacing. Each carries a "synthetic" flag in the building records. The street and land use are real; the house is not.
- 16,080 trees. Only 21 are mapped. The rest are a seeded scatter whose density and species mix follow the land cover: gums and she-oaks in bushland and on the foreshore, jacarandas in drifts through the gardens, with figs, palms, cypresses and Norfolk Island pines.
- Building heights, wall and roof colours, except where a footprint has a `building:levels` tag.
- Bank shape within about 60 m of the water. The elevation data is roughly 30 m and smeared across the shoreline, so banks rise from the mapped waterline at a set slope until they meet the measured hill.
- The clubhouse, its rigging deck and pontoon, and the Longueville Wharf shed. These are modelled by hand on the mapped footprints.

## Photo references

The owner supplied the photos from the club and the water. The 3D models use them as references. The Coach lessons banner uses the owner’s view from the boat shed.

The mid-river photo informed the afternoon water, tree colours and details on the moored yachts. It stays out of the game.

The following photos served as modelling references only.

- A clubhouse photo and [Longueville Wharf](https://commons.wikimedia.org/wiki/File:LonguevilleWharf.JPG) on Wikimedia Commons.

The owner supplied the boat shed photo in `public/fleet/river.jpg`. The generated view in `public/lane-cove-river-view.jpg` is based on the owner's photos. The game uses a cloud map made by `tools/environment/clouds.mjs`.

## Rebuilding the assets

```sh
NODE_USE_ENV_PROXY=1 node tools/environment/fetch.mjs   # elevation tiles to .artifacts/environment-raw/, checked against their checksums
node tools/environment/bake.mjs                         # writes public/environment/
```

From a clean checkout those two commands give byte-identical files: `lane-cove.bin` has SHA-256 `6a7aa19c828494aabc9c6a5ebf34a70bb9412cf0f3a2db4184d9ffdf2c88d2ad`. `fetch.mjs` downloads only the elevation tiles and skips those it already has (`--force` refetches). The bake also writes a map of the result to `.artifacts/environment-raw/bake-preview.png` for checking by eye. `tools/environment/config.mjs` holds the origin, extents and grid sizes.

Taking a new OpenStreetMap snapshot changes the shipped river, so it is a separate, deliberate step:

```sh
NODE_USE_ENV_PROXY=1 node tools/environment/fetch.mjs --new-snapshot --force   # queries Overpass, then archives and re-pins the result
```

`fetch.mjs` holds the Overpass queries. `OSM_DATE=live` asks for current data and `OVERPASS_URL` picks another instance. `--repin` archives and pins whatever is already in `.artifacts/environment-raw/` without querying. Commit the new archive, checksum files and baked assets together, and update the snapshot table above.

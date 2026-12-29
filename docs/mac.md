# Tom Tom for the Mac

The Mac app carries the website's own build, with the Unity river, Sydney Harbour, sound, lessons and two-player mode. It shows it in a web view, so it plays offline. The app is about 110 MB. Saved progress stays on that Mac, separate from the website.

| Setting | Value |
| --- | --- |
| Bundle ID | `com.seankoji.tomtom`, the iPad app's, so one App Store record can hold both |
| Minimum macOS | 13 |
| Processors | Apple silicon and Intel |
| Category | Games, Sports |
| Sandbox | On, with outgoing connections allowed. macOS needs that for any web view. The game itself makes none |
| Encryption | None of its own (`ITSAppUsesNonExemptEncryption` is off) |

`mac/TomTom/App.swift` holds the window, the menus and what happens to links. `mac/TomTom/GameFiles.swift` serves the game from inside the app. Links open in the browser. **Help** has Support, Privacy Policy and Credits.

## Build it

You need Xcode 26 or later and Node 24. Unity isn't needed, because the finished player is in the repository.

```sh
npm ci
npm run build:site
node tools/mac-archive.mjs .artifacts/mac/TomTom.xcarchive
```

The app is in `Products/Applications` inside the archive. It is signed for this Mac only, and won't open on another without a Developer ID or App Store signature.

`swift tools/mac-art.swift` redraws the icon from the iPad app's.

## List it

These steps need the repository owner.

1. **Add the Mac.** In App Store Connect, open the iPad app's record and choose **Add Platform → macOS**. That sells both as one app. For a separate Mac listing, register another bundle ID and change it in the Xcode project first.
2. **Upload a build.** Open **Actions → Mac app → Run workflow** on `main` and tick **upload**. It uses the same Apple key and team settings as [the iPad app](ipad.md#one-time-apple-setup). Without the tick it only builds.
3. **Fill in the listing** with the text below and the pictures in `docs/mac/`.
4. **Answer the privacy questions.** Data Not Collected: the app has no analytics, accounts or adverts. The website's page counts don't run in it.
5. **Submit for review** once the build appears.

Version 1.0.0 was uploaded this way on 29 December 2026. The app has been checked in the web view macOS gives it, inside the sandbox, but not yet installed from TestFlight. Game controllers have not been tried in it, so the listing does not promise them. They may need the USB and Bluetooth entitlements.

## Listing text

**Name:** use the iPad app's. It must not suggest the TomTom navigation brand, so something like "Tom Tom Sabot Sailing".

**Subtitle:** Race Sabots in Sydney

**Promotional text:** Learn to sail, race the club fleet on the Lane Cove River, then explore Sydney Harbour.

**Description:**

> Sail a Sabot, the little boat that thousands of Australian kids learn in.
>
> Start with First sail. The boat waits while you find the tiller and the sheet. Then race three rivals round a Sprint, or line up with the whole club fleet for the Full river. Watch for gusts on the water, keep the buoys on your right, and stay out of the way of the RiverCat.
>
> • Easy, Normal and Hard: on Easy, your crew trims the sail
> • 20 club boats to choose from
> • Six short games that teach steering, trim and wind
> • Free sail from Lane Cove, under the Harbour Bridge and out to the Heads
> • Two players on one Mac, sharing the keyboard
> • Race your own ghost, watch replays and see your track on a map
> • A coach who tells you what to try next
>
> Plays offline. No adverts, no accounts, nothing collected.

**Keywords:** sailing,sabot,dinghy,regatta,sydney,harbour,race,boat,learn to sail,kids,wind,yacht

**Support URL:** https://tomtom.seankoji.com/support.html

**Privacy policy URL:** https://tomtom.seankoji.com/privacy.html

**Age rating:** answer "none" to every question. Boats can be run down by powerboats, and the crew always swim clear and are picked up.

**Notes for review:** No account is needed. Press Race now, then Start race. Steer with the arrow keys. The game is fully contained in the app.

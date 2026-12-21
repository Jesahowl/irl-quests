# IRL Quests

Real places. Real photos. A real-world quest and collecting game that runs in your phone's browser (installable to the Home Screen, no App Store).

## Play it
Once GitHub Pages is on (see below), open **https://jesahowl.github.io/irl-quests/** in Safari on your iPhone, then Share › **Add to Home Screen** so it opens full screen like an app. Allow **location** and **camera** when asked.

## What's in this build
- **Quest map**: an Apple Maps-style light map (MapLibre + OpenFreeMap) with quest pins around you. No fog.
- **Quests from real places**: nearby parks, cafés, bakeries, artworks, historic spots, viewpoints and libraries come from OpenStreetMap. If none are found, "mystery spot" pins fill in.
  - **Daily** (7 map quests), **Weekly** (3 bigger quests, better card odds), **Anywhere** (photo challenges + a good deed).
- **Location is the proof**: map quests complete only when you check in within 60 m of the pin.
- **Photos are optional bonuses**: check in with a photo from the in-app live camera for +50% XP (+25% from the camera roll) and better card odds. Photos are stamped with the quest, time and GPS. Cards without a photo get category art.
- **Rarity cards**: Common → Uncommon → Rare → Epic → Legendary, with your photo, place and date. Collection with rarity filters.
- **XP and levels**, **gear** unlocked by level (equip it on your avatar), **skill paths** (Explorer, Photographer, Socialite).
- **Walking XP and item drops** every 400 m (XP Potion, Lucky Charm, Golden Compass, Shooting Star). Vehicle-speed movement doesn't count.
- **Achievements**, **day streaks**, a **journal** feed and a **yearly recap**.
- **Test mode** (Me › Settings): tap the map to move, so you can try everything from the couch.

Progress and photos are saved on the device only (localStorage + IndexedDB). Parties, leaderboards, a shared feed and trading need accounts and a server, and are listed as "Coming next" in the app.

## Hosting (GitHub Pages)
The workflow in `.github/workflows/pages.yml` deploys the site on every push to `main`. To turn it on: repo **Settings › Pages › Build and deployment › Source: GitHub Actions**. Pages for a private repo needs a paid GitHub plan; on a free plan the repo has to be public.

Camera and location only work over HTTPS, so open it from the Pages URL, not from a file.

## Develop
No build step. Serve the folder and open it:
```
python3 -m http.server 8000
```
Code lives in `js/` (`main.js` UI and game flow, `quests.js` quest generation, `progress.js` levels/gear/skills/rarity/achievements, `camera.js`, `map.js`, `store.js`).

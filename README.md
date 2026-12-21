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
- **Explore**: tap the button on the map to swipe through quest cards. The map follows each card. Filter by type, distance, and daily, weekly, anywhere or not done.
- **Rarity cards**: Common → Uncommon → Rare → Epic → Legendary, with your photo, place and date. They come out of a card pack when you finish a quest, and your best ones sit in a swipeable showcase with rarity filters.
- **Card stats**: every card has Wild, Smart and Fun from 1 to 10. The place decides which is highest, rarity how high, and a photo adds 1. Together they make its power. Compare any two cards from a card's details.
- **Duels** (Cards): put three of your five team cards on the Wild, Smart and Fun places against a computer rival, and win more places than they do. Winning earns 15 XP, up to 3 times a day, and you never lose a card.
- **XP and levels**, **gear** unlocked by level (equip it on your avatar), **skill paths** (Explorer, Photographer, Socialite).
- **Walking XP and item drops** every 400 m (XP Potion, Lucky Charm, Golden Compass, Shooting Star). Vehicle-speed movement doesn't count.
- **Achievements**, **day streaks**, a **journal** calendar with a sticker for each day's best card, and a **yearly recap**.
- **Test mode** (Me › Settings): tap the map to move, so you can try everything from the couch.

Progress and photos are saved on the device only (localStorage + IndexedDB). Parties, leaderboards, a shared feed and trading need accounts and a server, and are listed as "Coming next" in the app.

Their screens are built (`js/social.js`, `css/social.css`) as a preview with made-up players (`js/social-sample.js`). Tap one under "Coming next" in Me to turn the preview on, and turn it off again in Settings. To make them real, write a source with the same methods as the sample one that talks to a server.

## Hosting (GitHub Pages)
The workflow in `.github/workflows/pages.yml` deploys the site on every push to `main`. To turn it on: repo **Settings › Pages › Build and deployment › Source: GitHub Actions**. Pages for a private repo needs a paid GitHub plan; on a free plan the repo has to be public.

Camera and location only work over HTTPS, so open it from the Pages URL, not from a file.

## Develop
No build step. Serve the folder and open it:
```
python3 -m http.server 8000
```
Code lives in `js/` (`main.js` UI and game flow, `quests.js` quest generation, `progress.js` levels/gear/skills/rarity/achievements, `looks.js` the shared stickers, trading cards, tickets and swipe row, `duel-rules.js` card stats, duel rules and rivals, `duel.js` the duel and compare screens, `camera.js`, `map.js`, `store.js`).

For each release, bump `VERSION` in `sw.js` and `APP_BUILD` in `js/main.js`. Phones open the saved copy straight away, and a new `VERSION` makes them switch to the update at once. Add any new icon to the lists in `sw.js`.

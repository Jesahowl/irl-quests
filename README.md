# IRL Quests

Real places. A real-world quest and collecting game that runs in your phone's browser (installable to the Home Screen, no App Store).

## Play it
Once GitHub Pages is on (see below), open **https://jesahowl.github.io/irl-quests/** in Safari on your iPhone, then Share › **Add to Home Screen** so it opens full screen like an app. Allow **location** when asked.

## What's in this build
- **Quest map**: an Apple Maps-style light map (MapLibre + OpenFreeMap) with quest pins around you. No fog.
- **Quests from real places**: nearby parks, cafés, bakeries, artworks, historic spots, viewpoints and libraries come from OpenStreetMap. If none are found, "mystery spot" pins fill in.
  - **Daily** (7 map quests), **Weekly** (3 bigger quests, better card odds), **Anywhere** (things to spot + a good deed).
- **Location is the proof**: map quests are captured by staying within 60 m of the pin: 1 minute, or 2 for a weekly quest (`js/capture.js`). Walking off pauses the time, and it starts again after 5 minutes away. A locked phone still counts if you're there when you open it again within 5 minutes.
- **No photos**: the game doesn't use the camera. Cards made before photos were removed still show theirs (kept in IndexedDB).
- **Explore**: tap the button on the map to swipe through quest cards. The map follows each card. Filter by type, distance, and daily, weekly, anywhere or not done.
- **Rarity cards**: Common → Uncommon → Rare → Epic → Legendary, with the place and date. They come out of a card pack when you finish a quest, and your best ones sit in a swipeable showcase with rarity filters.
- **Card stats**: every card has Wild, Smart and Fun from 1 to 10. The place decides which is highest, rarity how high. Together they make its power. Compare any two cards from a card's details.
- **Duels** (Cards): put three of your five team cards on the Wild, Smart and Fun places against a computer rival, and win more places than they do. Winning earns 15 XP, up to 3 times a day, and you never lose a card.
- **Treasure trails** (`js/trail.js`): one a week. Four stops picked from places near you, each found from a riddle, a distance and a search circle. The last stop has a chest with coins, an item and a Rare card or better.
- **Sky quests** (`js/sky.js`): quests that open with the weather, at sunrise, at sunset and at night. Sun times are worked out on the phone. Weather comes from [Open-Meteo](https://open-meteo.com/) (free for non-commercial use), which is sent your position rounded to about 10 km. None open in a storm.
- **Card sets** (`js/sets.js`, `js/collection.js`): eight sets of five places. Finishing one wins coins or a hat.
- **Combining cards**: three cards of one rarity and 40 coins turn the one you keep a step rarer. The other two move to `state.spent`, so they still count for sets, medals and the journal.
- **Companions** (`js/companion.js`): each one grows from cub to explorer (15 km) to champion (40 km) as you walk with it, and starts finding extra items.
- **Daily chest** (`js/daily-chest.js`): opens after four daily quests, with 25 coins and an item.
- **Night map** (`js/map-style.js`): the map goes dark after sunset. It can be turned off in Settings.
- **The pairs game** (`js/pairs.js`): a one-minute memory game that every quest needs. At a place you can play it while the capture runs. Winning on the first try pays 15 extra coins. If time runs out, try again as often as you like.
- **Walks** (`js/route.js`): joins three nearby quests into one walk, for 30 extra coins when all three are done. Distances are straight lines with a bit added for streets.
- **Eggs** (`js/eggs.js`): found about every 2.5 km and hatched by walking 2, 3 or 5 km. They hold coins, a hat or a companion.
- **Weekly walking goal** (`js/week-goal.js`): 10 km from Monday to Sunday pays 50 coins.
- **Weather on the map**: rain, snow and fog from the same Open-Meteo reading. It can be turned off in Settings.
- **Share a card** (`js/share.js`): draws a picture of the card on the phone and opens the share sheet. The picture leaves out the map, the date and the player's name.
- **Coins** (`js/coins.js`): 10 for a daily quest, 40 weekly, 5 anywhere, 5 for each day of your streak and 50 every seventh day, plus 5, 10 or 20 for beating a rival. Only earned by playing. The **shop** (`js/shop.js`) sells hats, companions, card backs, a leaf trail, potions and streak savers, which cover a day you miss.
- **Duel prizes**: the third win of the day opens a chest with an item in it, and five wins against a rival earn a prize you can't buy.
- **XP and levels**, **gear** unlocked by level (equip it on your avatar), **skill paths** (Explorer, Collector, Socialite).
- **Walking XP and item drops** every 400 m (XP Potion, Lucky Charm, Golden Compass, Shooting Star). Vehicle-speed movement doesn't count.
- **Achievements**, **day streaks**, a **journal** calendar with a sticker for each day's best card, and a **yearly recap**.
- **Test mode** (Me › Settings): tap the map to move, so you can try everything from the couch.

Progress is saved on the device only (localStorage). Parties, leaderboards, a shared feed and trading need accounts and a server, and are listed as "Coming next" in the app.

Their screens are built (`js/social.js`, `css/social.css`) as a preview with made-up players (`js/social-sample.js`). Tap one under "Coming next" in Me to turn the preview on, and turn it off again in Settings. To make them real, write a source with the same methods as the sample one that talks to a server.

## Hosting (GitHub Pages)
The workflow in `.github/workflows/pages.yml` deploys the site on every push to `main`. To turn it on: repo **Settings › Pages › Build and deployment › Source: GitHub Actions**. Pages for a private repo needs a paid GitHub plan; on a free plan the repo has to be public.

Location only works over HTTPS, so open it from the Pages URL, not from a file.

## Develop
No build step. Serve the folder and open it:
```
python3 -m http.server 8000
```
Code lives in `js/` (`main.js` UI and game flow, `quests.js` quest generation, `progress.js` levels/gear/skills/rarity/achievements, `looks.js` the shared stickers, trading cards, tickets and swipe row, `duel-rules.js` card stats, duel rules and rivals, `duel.js` the duel and compare screens, `camera.js`, `map.js`, `store.js`).

For each release, bump `VERSION` in `sw.js` and `APP_BUILD` in `js/main.js`. Phones open the saved copy straight away, and a new `VERSION` makes them switch to the update at once. Add any new icon to the lists in `sw.js`.

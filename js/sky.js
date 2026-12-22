// Quests that depend on the sky: the weather right now, and sunrise, sunset and night where you are.
// Sun times are worked out on the phone. Only the weather is looked up, with your position rounded to about 10 km.
import { dayKey, seeded, pick } from './util.js';

const MIN = 60000;
const HOUR = 60 * MIN;

// ---------- Sun times ----------
// The usual sunrise equation, good to a minute or two. Returns null for each where the sun doesn't rise or set.
export function sunTimes(lat, lng, day = new Date()) {
  const rad = Math.PI / 180;
  const noonUTC = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 12);
  const n = Math.round(noonUTC / 86400000 - 10957.5) - lng / 360; // days since 1 January 2000, at local noon
  const M = (357.5291 + 0.98560028 * n) % 360;
  const centre = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + centre + 282.9372) % 360;
  const transit = n + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const tilt = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
  const cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(tilt)) / (Math.cos(lat * rad) * Math.cos(tilt));
  if (Math.abs(cosH) > 1) return { sunrise: null, sunset: null };
  const half = Math.acos(cosH) / (360 * rad);
  const ms = (d) => (d + 10957.5) * 86400000;
  return { sunrise: ms(transit - half), sunset: ms(transit + half) };
}

// ---------- The quests ----------
const NIGHT_AFTER = 50 * MIN; // after sunset
const TIMES = [
  { id: 'sunrise', name: 'Sunrise', window: (s) => s.sunrise && [s.sunrise - 30 * MIN, s.sunrise + 45 * MIN],
    quests: [['Early bird', 'Watch the sun come up from anywhere you can see the sky.'], ['First light', 'Find the first thing the sun lands on this morning.']] },
  { id: 'sunset', name: 'Sunset', window: (s) => s.sunset && [s.sunset - 45 * MIN, s.sunset + 25 * MIN],
    quests: [['Golden hour', 'Find a spot where you can watch the sun go down.'], ['Sky colours', 'Count how many colours you can see in the sunset.'], ['Long shadows', 'Find the longest shadow around you before the sun goes.']] },
  { id: 'moon', name: 'Night', window: (s) => { const end = new Date(s.sunset || 0).setHours(24, 0, 0, 0); return s.sunset && s.sunset + NIGHT_AFTER < end - 20 * MIN && [s.sunset + NIGHT_AFTER, end]; },
    quests: [['Star count', 'Count the stars you can see from a window, a balcony or your backyard.'], ['Moon watch', 'Look for the moon from home, or note where the sky is brightest.'], ['Night sounds', 'Open a window and name three sounds you can hear.']] },
];
const isRain = (c) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82);
const isSnow = (c) => (c >= 71 && c <= 77) || c === 85 || c === 86;
const isRough = (w) => w.code >= 95 || w.code === 65 || w.code === 67 || w.code === 82 || w.wind >= 60;
// The first that fits is the one you get. name: the kind of quest. now: how the weather reads on the sky strip.
const WEATHER = [
  { id: 'snow', name: 'Snow', now: 'Snowing', fits: (w) => isSnow(w.code), quests: [['Fresh snow', 'Make the first footprints in a patch of snow.']] },
  { id: 'rain', name: 'Rain', now: 'Raining', fits: (w) => isRain(w.code), quests: [['Puddle jumper', 'Find the biggest puddle you can and make a splash.'], ['Rain music', 'Find a dry spot and listen to the rain for a minute.'], ['After the drops', 'Find a leaf or a window covered in raindrops.']] },
  { id: 'fog', name: 'Fog', now: 'Foggy', fits: (w) => w.code === 45 || w.code === 48, quests: [['Into the mist', 'Find the furthest thing you can see through the fog.']] },
  { id: 'sun', name: 'Heat', now: 'Hot', fits: (w) => w.temp >= 33 && w.day, quests: [['Shade seeker', 'Find the best patch of shade nearby and have a drink of water.']] },
  { id: 'wind', name: 'Wind', now: 'Windy', fits: (w) => w.wind >= 30, quests: [['Wind watcher', 'Find three things the wind is moving.'], ['Which way?', 'Work out which way the wind is blowing.']] },
  { id: 'snow', name: 'Cold', now: 'Cold', fits: (w) => w.temp <= 7, quests: [['Warm up', 'Find something hot to drink and warm your hands on it.']] },
  { id: 'sun', name: 'Sun', now: 'Sunny', fits: (w) => w.code <= 1 && w.day, quests: [['Sunny side', 'Find a sunny spot and sit in it for two minutes.'], ['Shadow puppet', 'Make an animal with your shadow.'], ['Sun spot', 'Find something shining in the sun.']] },
  { id: 'cloud', name: 'Cloud', now: 'Cloudy', fits: (w) => (w.code === 2 || w.code === 3) && w.day, quests: [['Cloud race', 'Pick two clouds and see which one crosses the sky first.'], ['Cloud shapes', 'Find a cloud that looks like something else.']] },
];

// ---------- Looking up the weather ----------
const FRESH = 30 * MIN; // how long before asking again
const HOLDS = 75 * MIN; // how long a reading counts for, so a quest doesn't vanish between readings
export async function fetchWeather(pos) {
  const at = (n) => Math.round(n * 10) / 10;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${at(pos.lat)}&longitude=${at(pos.lng)}&current=temperature_2m,weather_code,wind_speed_10m,is_day`, { signal: ctrl.signal });
    if (!res.ok) throw new Error('Weather ' + res.status);
    const { current: c } = await res.json();
    if (typeof c?.weather_code !== 'number') throw new Error('Weather answer not understood');
    return { ts: Date.now(), code: c.weather_code, temp: Math.round(c.temperature_2m), wind: c.wind_speed_10m, day: !!c.is_day };
  } finally { clearTimeout(timer); }
}
export const weatherIsOld = (w, now = Date.now()) => !w || now - w.ts > FRESH;
const current = (state, now) => (state.weather && now - state.weather.ts < HOLDS ? state.weather : null);

// ---------- What's on ----------
// Today's sky: the weather in words, and when each time quest opens.
export function skyNow(state, pos, now = Date.now()) {
  const sun = sunTimes(pos.lat, pos.lng, new Date(now));
  const w = current(state, now);
  const rough = !!w && isRough(w);
  const kind = w && !rough ? WEATHER.find((k) => k.fits(w)) : null;
  return {
    weather: w, rough, kind,
    night: isDark(pos, now),
    times: TIMES.map((t) => { const span = t.window(sun); return span && { id: t.id, name: t.name, from: span[0], to: span[1], open: now >= span[0] && now < span[1], over: now >= span[1] }; }).filter(Boolean),
  };
}

// What the map shows: rain, snow or fog, or null when it's dry or there's no recent reading.
export function mapWeather(state, now = Date.now()) {
  const w = current(state, now);
  if (!w) return null;
  const [look, name] = w.code >= 95 ? ['rain', 'Stormy'] : isRain(w.code) ? ['rain', 'Raining'] : isSnow(w.code) ? ['snow', 'Snowing'] : w.code === 45 || w.code === 48 ? ['fog', 'Foggy'] : [];
  return look ? { look, name, temp: w.temp } : null;
}

// After dark, for the map: from when the sunset quests close until the sunrise ones open.
export function isDark(pos, now = Date.now()) {
  const sun = sunTimes(pos.lat, pos.lng, new Date(now));
  return !!sun.sunset && (now > sun.sunset + 25 * MIN || now < sun.sunrise - 30 * MIN);
}

// Adds the quests that are open right now to today's set. Returns the new ones.
export function openSkyQuests(state, pos, now = Date.now()) {
  const dKey = 'day:' + dayKey(new Date(now));
  const anchor = state.anchors[dKey];
  if (!anchor?.quests || !pos) return [];
  const sky = skyNow(state, pos, now);
  if (sky.rough) return []; // nobody should head out for a sunset in a storm
  const added = [];
  const put = (id, pin, quests, until, when) => {
    const old = anchor.quests.find((q) => q.id === id);
    if (old) { old.until = Math.max(old.until, until); return; }
    const [title, desc] = pick(seeded(id), quests);
    const q = { id, title, desc, cat: 'sky', pin, icon: null, type: 'Sky', place: null, lat: null, lng: null, tier: 'global', xp: 60, until, when };
    anchor.quests.unshift(q);
    added.push(q);
  };
  for (const t of sky.times) if (t.open) put(`${dKey}:T:${t.id}`, t.id, TIMES.find((x) => x.id === t.id).quests, t.to, t.name);
  if (sky.kind) put(`${dKey}:W:${sky.kind.now}`, sky.kind.id, sky.kind.quests, sky.weather.ts + HOLDS, sky.kind.name);
  return added;
}

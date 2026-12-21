// Levels, gear, skill paths, items, rarity and achievements.

// ---------- Levels ----------
// XP needed to go from level L to L+1.
export function xpToNext(level) { return 100 + (level - 1) * 60; }

export function levelInfo(xp) {
  let level = 1;
  let rest = xp;
  while (rest >= xpToNext(level)) { rest -= xpToNext(level); level++; }
  return { level, into: rest, need: xpToNext(level) };
}

// ---------- Skills ----------
export const SKILLS = {
  explorer: { name: 'Explorer', icon: '🥾', desc: '+15% walking XP and +10% item drop chance per point.' },
  photographer: { name: 'Photographer', icon: '📷', desc: 'Better card odds per point when you add a photo.' },
  socialite: { name: 'Socialite', icon: '🤝', desc: '+15% XP from Local and Good-deed quests per point.' },
};
export const SKILL_MAX = 5;
export function skillPointsTotal(level) { return level - 1; }
export function skillPointsFree(state, level) {
  const spent = Object.values(state.skillsSpent).reduce((a, b) => a + b, 0);
  return skillPointsTotal(level) - spent;
}

// ---------- Gear (unlocked by level) ----------
export const GEAR = [
  { id: 'cap', name: 'Trail Cap', icon: '🧢', slot: 'head', level: 2, bonus: '+5% XP' },
  { id: 'pack', name: 'Day Pack', icon: '🎒', slot: 'back', level: 3, bonus: '+1 item from drops' },
  { id: 'boots', name: 'Wander Boots', icon: '🥾', slot: 'feet', level: 4, bonus: '+10% walking XP' },
  { id: 'lens', name: 'Prism Lens', icon: '🔭', slot: 'hand', level: 5, bonus: 'Better card odds with photos' },
  { id: 'crown', name: 'Leaf Crown', icon: '🌿', slot: 'head', level: 7, bonus: '+10% Nature XP' },
  { id: 'map', name: 'Old Map', icon: '🗺️', slot: 'hand', level: 8, bonus: '+10% Mystery XP' },
  { id: 'cape', name: 'Explorer’s Cape', icon: '🧣', slot: 'back', level: 10, bonus: '+10% XP' },
  { id: 'tophat', name: 'Top Hat', icon: '🎩', slot: 'head', level: 12, bonus: '+15% Local XP' },
  { id: 'camera', name: 'Golden Camera', icon: '📸', slot: 'hand', level: 15, bonus: 'Much better card odds with photos' },
];
export function equippedGear(state) {
  return Object.values(state.equipped).map((id) => GEAR.find((g) => g.id === id)).filter(Boolean);
}
function hasGear(state, id) { return Object.values(state.equipped).includes(id); }

// ---------- Avatars ----------
export const AVATARS = ['🧭', '🦊', '🐻', '🐼', '🐸', '🦉', '🐙', '🦄', '🐯', '🐧'];

// ---------- Items (walking drops) ----------
export const ITEMS = {
  potion: { name: 'XP Potion', icon: '🧪', desc: 'Drink for +75 XP.', weight: 50 },
  charm: { name: 'Lucky Charm', icon: '🍀', desc: 'Your next card is at least Rare.', weight: 25 },
  compass: { name: 'Golden Compass', icon: '🧿', desc: 'Doubles XP on your next quest.', weight: 20 },
  star: { name: 'Shooting Star', icon: '🌠', desc: 'Drink for +300 XP.', weight: 5 },
};
export function rollItem(rng = Math.random) {
  const total = Object.values(ITEMS).reduce((a, b) => a + b.weight, 0);
  let r = rng() * total;
  for (const [id, it] of Object.entries(ITEMS)) { r -= it.weight; if (r <= 0) return id; }
  return 'potion';
}
export const DROP_EVERY_M = 400;

// ---------- Multipliers ----------
export function questXP(state, quest) {
  let mult = 1;
  if (hasGear(state, 'cap')) mult += 0.05;
  if (hasGear(state, 'cape')) mult += 0.1;
  if (['local', 'deed'].includes(quest.cat)) mult += 0.15 * state.skillsSpent.socialite;
  if (quest.cat === 'nature' && hasGear(state, 'crown')) mult += 0.1;
  if (quest.cat === 'mystery' && hasGear(state, 'map')) mult += 0.1;
  if (quest.cat === 'local' && hasGear(state, 'tophat')) mult += 0.15;
  return Math.round(quest.xp * mult);
}
export function walkXPPerKm(state) {
  let base = 40;
  let mult = 1 + 0.15 * state.skillsSpent.explorer;
  if (hasGear(state, 'boots')) mult += 0.1;
  return base * mult;
}

// ---------- Rarity ----------
export const RARITIES = [
  { id: 'common', name: 'Common', weight: 58, xp: 0 },
  { id: 'uncommon', name: 'Uncommon', weight: 26, xp: 10 },
  { id: 'rare', name: 'Rare', weight: 11, xp: 25 },
  { id: 'epic', name: 'Epic', weight: 4, xp: 60 },
  { id: 'legendary', name: 'Legendary', weight: 1, xp: 150 },
];
export function rollRarity(state, quest, { minRare = false, photo = false } = {}) {
  let luck = photo ? 0.4 + state.skillsSpent.photographer * 0.12 : 0;
  if (photo && hasGear(state, 'lens')) luck += 0.15;
  if (photo && hasGear(state, 'camera')) luck += 0.35;
  if (quest.tier === 'weekly') luck += 0.6;
  if (quest.cat === 'mystery') luck += 0.2;
  // Luck shifts weight from common toward the rarer tiers.
  const w = RARITIES.map((r, i) => (i === 0 ? r.weight / (1 + luck) : r.weight * (1 + luck * i * 0.5)));
  const start = minRare ? 2 : 0;
  const total = w.slice(start).reduce((a, b) => a + b, 0);
  let x = Math.random() * total;
  for (let i = start; i < w.length; i++) { x -= w[i]; if (x <= 0) return RARITIES[i].id; }
  return RARITIES[start].id;
}
export function rarityOf(id) { return RARITIES.find((r) => r.id === id) || RARITIES[0]; }

// ---------- Achievements ----------
const cardCount = (s) => s.cards.length;
const catSet = (s) => new Set(s.cards.map((c) => c.cat));
const hasRarity = (s, r) => s.cards.some((c) => c.rarity === r);
export function streak(state) {
  const set = new Set(state.activeDays);
  let n = 0;
  const d = new Date();
  // Today counts if done; otherwise start from yesterday so the streak survives until midnight.
  const key = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  if (!set.has(key(d))) d.setDate(d.getDate() - 1);
  while (set.has(key(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const ACHIEVEMENTS = [
  { id: 'first', icon: '🌱', name: 'First Steps', desc: 'Complete your first quest', test: (s) => cardCount(s) >= 1 },
  { id: 'five', icon: '🎯', name: 'Questing', desc: 'Complete 5 quests', test: (s) => cardCount(s) >= 5 },
  { id: 'twentyfive', icon: '🏅', name: 'Seasoned', desc: 'Complete 25 quests', test: (s) => cardCount(s) >= 25 },
  { id: 'hundred', icon: '🏆', name: 'Legend of the Streets', desc: 'Complete 100 quests', test: (s) => cardCount(s) >= 100 },
  { id: 'rare', icon: '💎', name: 'Shiny', desc: 'Pull a Rare card', test: (s) => ['rare', 'epic', 'legendary'].some((r) => hasRarity(s, r)) },
  { id: 'epic', icon: '🔮', name: 'Epic Find', desc: 'Pull an Epic card', test: (s) => hasRarity(s, 'epic') || hasRarity(s, 'legendary') },
  { id: 'legendary', icon: '👑', name: 'Legendary', desc: 'Pull a Legendary card', test: (s) => hasRarity(s, 'legendary') },
  { id: 'walk1', icon: '👟', name: 'Stroll', desc: 'Walk 1 km', test: (s) => s.walk.totalM >= 1000 },
  { id: 'walk10', icon: '🥾', name: 'Trekker', desc: 'Walk 10 km', test: (s) => s.walk.totalM >= 10000 },
  { id: 'walk50', icon: '🏔️', name: 'Long Haul', desc: 'Walk 50 km', test: (s) => s.walk.totalM >= 50000 },
  { id: 'variety', icon: '🌈', name: 'Well Rounded', desc: 'Earn cards in 5 categories', test: (s) => catSet(s).size >= 5 },
  { id: 'nature5', icon: '🌳', name: 'Naturalist', desc: '5 Nature cards', test: (s) => s.cards.filter((c) => c.cat === 'nature').length >= 5 },
  { id: 'local5', icon: '🏪', name: 'Regular', desc: '5 Local cards', test: (s) => s.cards.filter((c) => c.cat === 'local').length >= 5 },
  { id: 'deed3', icon: '😇', name: 'Do-gooder', desc: '3 Good deeds', test: (s) => s.cards.filter((c) => c.cat === 'deed').length >= 3 },
  { id: 'weekly', icon: '📅', name: 'Big Game', desc: 'Complete a weekly quest', test: (s) => s.cards.some((c) => c.tier === 'weekly') },
  { id: 'streak3', icon: '🔥', name: 'On Fire', desc: '3-day streak', test: (s) => streak(s) >= 3 },
  { id: 'streak7', icon: '☄️', name: 'Unstoppable', desc: '7-day streak', test: (s) => streak(s) >= 7 },
  { id: 'level5', icon: '⭐', name: 'Rising Star', desc: 'Reach level 5', test: (s) => levelInfo(s.xp).level >= 5 },
  { id: 'level10', icon: '🌟', name: 'Veteran', desc: 'Reach level 10', test: (s) => levelInfo(s.xp).level >= 10 },
];

// Made-up players for trying the social screens before there's a server. Nothing here is saved or sent anywhere.
const wait = (v) => Promise.resolve(v);
const MIN = 60000;

export function sampleSource() {
  const quest = (title, place, cat, pin) => ({ title, place, cat, pin });
  let parties = [
    { id: 'p1', tab: 'nearby', name: 'Sunday strollers', starts: 'starts 10 am', people: ['bear', 'penguin', 'unicorn'], size: 5, quest: quest('Botanic Garden', 'Botanic Garden', 'nature', 'nature') },
    { id: 'p2', tab: 'nearby', name: 'Mural hunters', starts: 'starts 2 pm', people: ['tiger', 'octopus'], size: 4, quest: quest('The Blue Wall', 'The Blue Wall', 'explore', 'art') },
    { id: 'p3', tab: 'nearby', name: 'Dog walk crew', starts: 'starts 5 pm', people: ['panda', 'frog', 'owl'], size: 6, quest: quest('Dog park', 'Elm dog park', 'animal', 'dogs') },
    { id: 'p4', tab: 'friends', name: 'Weekend Wanderers', starts: 'Saturday, 9 am', people: ['panda', 'frog', 'owl'], size: 5, quest: quest('Lookout', 'Summit Hill', 'explore', 'view') },
    { id: 'p5', tab: 'invites', name: 'Noodle night', starts: 'tonight, 6 pm', people: ['owl', 'tiger'], size: 4, quest: quest('Noodle bar', 'Corner noodle bar', 'local', 'food') },
  ];
  const players = [
    { name: 'Mia', avatar: 'panda', xp: 820, moved: 2 }, { name: 'Priya', avatar: 'owl', xp: 760, moved: 1 }, { you: true, xp: 640, moved: -1 },
    { name: 'Sam', avatar: 'frog', xp: 590, moved: 0 }, { name: 'Leo', avatar: 'tiger', xp: 410, moved: 1 }, { name: 'Ana', avatar: 'penguin', xp: 380, moved: -3 },
  ];
  const card = (title, cat, pin, rarity, place, date) => ({ title, cat, pin, rarity, place, date });
  const cheer = (name, label, n) => ({ name, label, n, on: false });
  const posts = [
    { id: 'f1', name: 'Mia', avatar: 'panda', ts: Date.now() - 12 * MIN, card: card('Shell hunt', 'nature', 'beach', 'legendary', 'Seacliff'), title: 'Pulled a Legendary card!', text: 'Their first one, after 41 quests.', cheers: [cheer('star', 'a star', 6), cheer('flame', 'a flame', 3)] },
    { id: 'f2', name: 'Priya', avatar: 'owl', ts: Date.now() - 65 * MIN, card: card('Biggest tree', 'nature', 'nature', 'rare', 'Elm Park'), title: 'Same tree as you', text: 'You both found it this week.', cheers: [cheer('deed', 'a heart', 4), cheer('nature', 'a tree', 2)] },
    { id: 'f3', name: 'Sam', avatar: 'frog', ts: Date.now() - 190 * MIN, card: card('Coffee run', 'local', 'local', 'common', 'Corner Cup'), title: 'Four days in a row', text: 'Sam’s longest streak so far.', cheers: [cheer('flame', 'a flame', 2), cheer('star', 'a star', 1)] },
  ];
  let offers = [
    { id: 'o1', name: 'Mia', avatar: 'panda', gives: card('Night at the museum', 'explore', 'museum', 'epic', 'City Museum', '6 Dec'), wants: card('Hidden cache', 'mystery', 'mystery', 'epic'), youHave: 2 },
    { id: 'o2', name: 'Sam', avatar: 'frog', gives: card('Zoo day', 'animal', 'zoo', 'rare', 'City Zoo', '2 Dec'), wants: card('Noodle bar', 'local', 'food', 'rare'), youHave: 1 },
    { id: 'o3', name: 'Priya', avatar: 'owl', gives: card('Bookworm', 'explore', 'library', 'common', 'State Library', '9 Dec'), wants: card('Corner Cup', 'local', 'local', 'common'), youHave: 3 },
    { id: 'o4', name: 'Leo', avatar: 'tiger', gives: card('East Oval', 'explore', 'sport', 'uncommon', 'East Oval', '11 Dec'), wants: card('The Blue Wall', 'explore', 'art', 'uncommon'), youHave: 2 },
  ];
  return {
    sample: true,
    parties: (tab) => wait(parties.filter((p) => p.tab === tab)),
    setParty(id, status) {
      const p = parties.find((x) => x.id === id);
      if (status === 'cancelled' || status === 'declined') parties = parties.filter((x) => x !== p);
      else { p.asked = status === 'asked'; p.joined = status === 'joined'; }
      return wait();
    },
    startParty({ quest: q, starts, who, avatar }) {
      parties.unshift({ id: 'mine' + Date.now(), tab: who, name: 'Your party', starts, people: [avatar], size: 5, mine: true, quest: { ...q, place: q.place || q.title } });
      return wait();
    },
    league: () => wait({ rarity: 'rare', players }),
    posts: () => wait(posts),
    cheer(id, name) {
      const c = posts.find((p) => p.id === id).cheers.find((x) => x.name === name);
      c.on = !c.on;
      c.n += c.on ? 1 : -1;
      return wait(c);
    },
    offers: () => wait(offers.slice()),
    answerOffer(id) { offers = offers.filter((o) => o.id !== id); return wait(); },
  };
}

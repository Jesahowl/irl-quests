// Timed captures: a quest at a place is captured by staying near its pin for a while. No screens in here.
// state.capture holds { ms: time spent there, at: when you were last there, here: still there, won: how the pairs game went } for each quest.

const TIME_MS = { weekly: 120e3 }; // bigger quests take longer
const USUAL_MS = 60e3;
// The game can't run while the phone is locked. If you're still at the pin when you come back within this long,
// the time in between counts. Away from the pin for longer than this, and the clock starts again.
const GAP_MS = 5 * 60e3;

export const captureMs = (q) => TIME_MS[q.tier] || USUAL_MS;

// Where a quest's capture is up to. won: null, 'first' (first try) or 'later'.
export function captureNow(state, q) {
  const c = state.capture[q.id];
  const need = captureMs(q);
  const ms = Math.min(need, c?.ms || 0);
  return { left: need - ms, part: ms / need, full: ms >= need, won: c?.won || null };
}

// Counts the time since the last call. open: every quest you could still capture. isHere(quest): are you at its pin?
// Returns { filled: quests whose time was just reached, changed: whether you arrived anywhere or left }.
export function countCaptures(state, open, isHere, now = Date.now()) {
  const filled = [];
  let changed = false;
  const ids = new Set(open.map((q) => q.id));
  for (const id of Object.keys(state.capture)) if (!ids.has(id)) delete state.capture[id];
  for (const q of open) {
    let c = state.capture[q.id];
    if (!isHere(q)) {
      if (c?.here) { c.here = false; changed = true; }
      continue;
    }
    if (!c) c = state.capture[q.id] = { ms: 0, at: now, here: false };
    const need = captureMs(q);
    if (c.ms < need) {
      const gap = Math.max(0, now - c.at);
      if (gap > GAP_MS) c.ms = 0;
      else if (c.here) c.ms = Math.min(need, c.ms + gap);
      if (c.ms >= need) filled.push(q);
    }
    if (!c.here) changed = true;
    c.at = now;
    c.here = true;
  }
  return { filled, changed };
}

export function pairsWon(state, q, firstTry) {
  const c = state.capture[q.id] ||= { ms: 0, at: Date.now(), here: false };
  c.won = firstTry ? 'first' : 'later';
}

// 0:42
export const clockLeft = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

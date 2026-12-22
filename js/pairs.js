// The mini game that finishes a quest: match all six pairs before the time runs out.
import { $, $$, esc } from './util.js';
import { sticker, coinPill, placeSticker, catHue, PLACE_STICKERS } from './looks.js';
import { openPage, closePage } from './page.js';

// Left out: the compass is on the back of every card, and these look too much like another sticker.
const SKIP = ['explore', 'weekly', 'cloud', 'fog', 'wind', 'sunrise', 'sunset'];
const PAIRS = 6;
const TIME_S = 60;
export const FIRST_TRY_COINS = 15;
const COLOURS = ['#1c7a3e', '#b36b00', '#c2255c', '#1f5fd0', '#6d28c9'];
const mix = (list) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// onWin(firstTry) runs once, when every pair is found. Leaving early just closes the game: the quest stays open.
export function playPairs(q, onWin) {
  const own = placeSticker(q);
  let tries = 0;
  let timer = 0;
  let won = false;

  function deal() {
    const others = mix(Object.keys(PLACE_STICKERS).filter((n) => n !== own && !SKIP.includes(n))).slice(0, PAIRS - 1);
    const faces = [{ name: own, style: catHue(q.cat) }, ...others.map((name, i) => ({ name, style: `--c:${COLOURS[i]}` }))];
    const cards = mix([...faces, ...faces]);
    let left = TIME_S;
    let found = 0;
    let open = []; // face up and not matched yet, at most two
    tries++;

    openPage({
      title: 'Find the pairs', cls: 'pairs', right: tries === 1 ? coinPill(`+${FIRST_TRY_COINS}`) : '', closed: () => { clearInterval(timer); if (won) onWin(tries === 1); },
      html: `<p class="page-intro">${q.place ? `You’re at ${esc(q.place)}. ` : ''}Match all six pairs to finish your quest.</p>
        <div class="pairs-time hue"><b data-left>${left} s</b><div class="pal-bar"><i></i></div><span data-found aria-live="polite">0 of ${PAIRS}</span></div>
        <div class="pairs-grid">${cards.map((c, i) => `<button class="pair hue" style="${c.style}" data-pair="${i}" aria-label="Card ${i + 1}, face down"><span><i class="pair-back">${sticker('explore')}</i><i class="pair-face">${sticker(c.name)}</i></span></button>`).join('')}</div>`,
      bind: (root) => {
        const buttons = $$('[data-pair]', root);
        const turn = (i, up) => {
          buttons[i].classList.toggle('up', up);
          buttons[i].setAttribute('aria-label', up ? PLACE_STICKERS[cards[i].name] : `Card ${i + 1}, face down`);
        };
        const hide = () => { open.forEach((i) => turn(i, false)); open = []; };
        buttons.forEach((b, i) => (b.onclick = () => {
          if (won || left <= 0 || b.classList.contains('up')) return;
          if (open.length === 2) hide(); // no need to wait for a wrong pair to turn back
          turn(i, true);
          open.push(i);
          if (open.length < 2) return;
          const [x, y] = open;
          if (cards[x].name !== cards[y].name) { setTimeout(() => { if (open[0] === x && open[1] === y) hide(); }, 850); return; }
          open = [];
          [x, y].forEach((n) => buttons[n].classList.add('ok'));
          $('[data-found]', root).textContent = `${++found} of ${PAIRS}`;
          if (found < PAIRS) return;
          won = true;
          clearInterval(timer);
          root.classList.add('won');
          setTimeout(closePage, 900);
        }));
        const show = () => {
          $('[data-left]', root).textContent = `${Math.ceil(left)} s`;
          $('.pal-bar i', root).style.width = `${(left / TIME_S) * 100}%`;
          root.classList.toggle('hurry', left <= 10);
        };
        show();
        clearInterval(timer);
        timer = setInterval(() => {
          if (document.hidden) return; // a call or another app doesn't cost you time
          left = Math.max(0, left - 0.25);
          show();
          if (left) return;
          clearInterval(timer);
          $('.pairs-grid', root).inert = true;
          $('.shop-page', root).insertAdjacentHTML('beforeend', `<div class="pairs-over" role="dialog" aria-label="Time’s up"><div>${sticker('sunrise')}<h2>Time’s up</h2><p>You found ${found} of ${PAIRS} pairs. Have another go, as many times as you like.</p><button class="btn dark block" data-again>Try again</button></div></div>`);
          $('[data-again]', root).onclick = deal;
          $('[data-again]', root).focus({ preventScroll: true });
        }, 250);
      },
    });
  }
  deal();
}

// Turns a card into a picture to share: drawn on a canvas, so it works without a server.
import { $, $$, esc } from './util.js';
import { questSticker, stickerSrc } from './looks.js';
import { rarityOf } from './progress.js';
import { STATS, statsOf } from './duel-rules.js';
import { STAT_ICONS } from './duel.js';
import { openPage } from './page.js';

const W = 1080;
const H = 1350;
const FOOT = 170;
// a, b: the rays. ink: the words on them.
const BACKS = [
  { id: 'gold', name: 'Gold', a: '#f6b42c', b: '#ffc64d', ink: '#5b2f00' },
  { id: 'violet', name: 'Violet', a: '#8372f8', b: '#9688ff', ink: '#1c0f66' },
  { id: 'sky', name: 'Sky blue', a: '#5cc4f7', b: '#7ad3ff', ink: '#06385a' },
  { id: 'green', name: 'Green', a: '#6bd069', b: '#85e082', ink: '#0d4316' },
  { id: 'pink', name: 'Pink', a: '#ff8fba', b: '#ffa6c9', ink: '#6a0f38' },
];

const picture = (src) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error(`No picture ${src}`)); img.src = src; });
// Colours come from the game's own styles, so a picture always matches the card.
function coloursOf(cls) {
  const el = Object.assign(document.createElement('i'), { className: cls });
  document.body.append(el);
  const css = getComputedStyle(el);
  const get = (name) => css.getPropertyValue(name).trim();
  const c = get('--c');
  const part = (n) => parseInt(c.slice(n, n + 2), 16);
  const tint = (p) => `rgb(${[1, 3, 5].map((n) => Math.round(part(n) * p + 255 * (1 - p))).join()})`;
  const own = (name, p) => (get(name).startsWith('#') ? get(name) : tint(p));
  const out = { c, l: get('--l'), t: own('--t', 0.12), m: own('--m', 0.28) };
  el.remove();
  return out;
}

function rays(g, x, y, w, h, cx, cy, step, one, two) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = one; g.fillRect(x, y, w, h);
  g.fillStyle = two;
  const far = Math.hypot(w, h);
  for (let a = 0; a < 360; a += step * 2) {
    const [p, q] = [a, a + step].map((d) => ((d + 6) * Math.PI) / 180);
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(p) * far, cy + Math.sin(p) * far); g.lineTo(cx + Math.cos(q) * far, cy + Math.sin(q) * far); g.fill();
  }
  g.restore();
}
const box = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const shadow = (g, colour, blur, dy) => { g.shadowColor = colour; g.shadowBlur = blur; g.shadowOffsetY = dy; };
const noShadow = (g) => shadow(g, 'transparent', 0, 0);

// Breaks a title over two lines at most, shrinking it until it fits.
function fitTitle(g, text, font, size, width) {
  const words = text.split(/\s+/);
  for (let s = size; ; s -= 2) {
    g.font = font(s);
    const lines = [''];
    for (const word of words) {
      const longer = `${lines.at(-1)} ${word}`.trim();
      if (g.measureText(longer).width <= width || !lines.at(-1)) lines[lines.length - 1] = longer; else lines.push(word);
    }
    if ((lines.length <= 2 && lines.every((l) => g.measureText(l).width <= width)) || s <= 20) return { lines: lines.slice(0, 2), size: s };
  }
}

function drawCard(g, card, art, font, w) {
  const u = w / 100;
  const { c, t, m } = coloursOf(`hue r-${card.rarity}`);
  const [artH, titleH, footH] = [78 * u, 27 * u, 19 * u];
  const pad = 2.6 * u;
  const h = artH + titleH + footH + pad * 2;
  g.save();
  g.translate(-w / 2, -h / 2);
  shadow(g, 'rgba(50, 25, 0, .38)', 46, 26);
  g.fillStyle = '#fff'; box(g, 0, 0, w, h, 9 * u); g.fill();
  noShadow(g);
  g.save();
  box(g, pad, pad, w - pad * 2, h - pad * 2, 6.6 * u); g.clip();
  rays(g, pad, pad, w - pad * 2, artH, w / 2, pad + artH * 0.55, 12, t, m);
  if (card.rarity === 'legendary' || card.rarity === 'epic') { // the foil
    const foil = g.createLinearGradient(pad, pad, w, artH);
    (card.rarity === 'epic' ? ['#ff9ad5', '#c9a0ff', '#7cc8ff', '#8ff5e4', '#a99bff', '#ff9ad5'] : ['#ffb35c', '#ffe45e', '#fffbd6', '#ffc23d', '#d8f59a', '#ffc23d']).forEach((k, i) => foil.addColorStop(i / 5, k));
    g.globalAlpha = 0.5; g.fillStyle = foil; g.fillRect(pad, pad, w, artH); g.globalAlpha = 1;
  }
  g.fillStyle = c; g.fillRect(pad, pad + artH, w, titleH);
  g.fillStyle = t; g.fillRect(pad, pad + artH + titleH, w, footH + 2);
  g.restore();
  g.strokeStyle = c; g.lineWidth = 0.9 * u; box(g, pad, pad, w - pad * 2, h - pad * 2, 6.6 * u); g.stroke();

  const s = 62 * u;
  shadow(g, 'rgba(20, 10, 40, .28)', 16, 10);
  g.drawImage(art, (w - s) / 2, pad + (artH - s) / 2 + 2 * u, s, s);
  noShadow(g);

  g.textBaseline = 'middle';
  g.font = font(6 * u);
  const tag = rarityOf(card.rarity).name;
  g.fillStyle = c; box(g, pad + 3 * u, pad + 3 * u, g.measureText(tag).width + 8 * u, 10 * u, 3.4 * u); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(tag, pad + 7 * u, pad + 8.2 * u);

  g.textAlign = 'center';
  const { lines, size } = fitTitle(g, card.title, font, 7.8 * u, w - 14 * u);
  const mid = pad + artH + titleH / 2;
  lines.forEach((l, i) => g.fillText(l, w / 2, mid + (i - (lines.length - 1) / 2) * size * 1.18 + size * 0.04));

  const stats = statsOf(card);
  STATS.forEach(({ id }, i) => {
    const x = pad + ((w - pad * 2) * (i * 2 + 1)) / 6;
    const y = pad + artH + titleH + footH / 2;
    const k = coloursOf(`s-${id}`);
    const r = 5.2 * u;
    const fill = g.createLinearGradient(0, y - r, 0, y + r); fill.addColorStop(0, k.l); fill.addColorStop(1, k.c);
    g.beginPath(); g.arc(x - 6 * u, y, r, 0, 7); g.fillStyle = fill; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 0.9 * u; g.stroke();
    g.save();
    g.translate(x - 6 * u - r * 0.64, y - r * 0.64); g.scale((r * 1.28) / 24, (r * 1.28) / 24);
    g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round';
    for (const [, d] of STAT_ICONS[id].matchAll(/d="([^"]+)"/g)) g.stroke(new Path2D(d));
    g.restore();
    g.font = font(9 * u); g.fillStyle = '#17152b'; g.fillText(stats[id], x + 6 * u, y + 0.4 * u);
  });
  g.restore();
}

async function draw(card, back) {
  const [art, logo] = await Promise.all([picture(stickerSrc(questSticker(card))), picture(stickerSrc('explore'))]);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = canvas.getContext('2d');
  const family = getComputedStyle(document.documentElement).getPropertyValue('--rounded') || 'sans-serif';
  const font = (size, weight = 800) => `${weight} ${size}px ${family}`;
  rays(g, 0, 0, W, H - FOOT, W / 2, (H - FOOT) * 0.55, 9, back.a, back.b);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = back.ink; g.font = font(88, 900);
  g.fillText('Look what I found!', W / 2, 112);
  g.save(); g.translate(W / 2, 672); g.rotate((-4 * Math.PI) / 180); drawCard(g, card, art, font, 720); g.restore();
  g.fillStyle = '#fff'; g.fillRect(0, H - FOOT, W, FOOT);
  g.drawImage(logo, 52, H - FOOT + 22, 126, 126);
  g.textAlign = 'left'; g.fillStyle = '#17152b'; g.font = font(48); g.fillText('IRL Quests', 206, H - FOOT + 62);
  g.fillStyle = '#5c5870'; g.font = font(38, 600); g.fillText('Found on a real walk', 206, H - FOOT + 114);
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) throw new Error('No picture made');
  return new File([blob], 'irl-quests-card.png', { type: 'image/png' });
}

const LINE = {
  share: '<path d="M12 15V4M8 7.500L12 3.500l4 4M7 11H5v9h14v-9h-2"/>',
  save: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
};
export const shareIcon = (name = 'share') => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${LINE[name]}</svg>`;

export function openShare(card, { toast }) {
  let file = null; // made ahead of the tap, because phones only open the share sheet straight after one
  let url = '';
  let turn = 0;
  const canShare = !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] });
  const canCopy = !!(navigator.clipboard?.write && window.ClipboardItem);
  openPage({
    title: 'Share this card', cls: 'share', closed: () => { turn++; URL.revokeObjectURL(url); },
    html: `<div class="share-pic"><img alt="${esc(card.title)}, ${rarityOf(card.rarity).name} card" hidden></div>
      <div class="share-backs" role="group" aria-label="Background">${BACKS.map((b) => `<button data-back="${b.id}" style="--b:${b.b}" aria-label="${b.name}"></button>`).join('')}</div>
      <div class="share-go">${canShare ? `<button class="btn dark" data-share disabled>${shareIcon()}Share</button>` : ''}<button class="btn ${canShare ? '' : 'dark'}" data-save disabled>${shareIcon('save')}Save</button>${canCopy ? `<button class="btn" data-copy disabled>${shareIcon('copy')}Copy</button>` : ''}</div>
      <p class="shop-note">The picture shows the card and its name. It leaves out the map, the date and your name.</p>`,
    bind: (root) => {
      const img = $('.share-pic img', root);
      const buttons = $$('.share-go .btn', root);
      const show = async (back) => {
        const mine = ++turn;
        buttons.forEach((b) => (b.disabled = true));
        $$('[data-back]', root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.back === back.id));
        try {
          const made = await draw(card, back);
          if (mine !== turn) return; // another colour was picked, or the page was closed
          URL.revokeObjectURL(url);
          file = made;
          url = URL.createObjectURL(file);
          img.src = url;
          img.hidden = false;
          buttons.forEach((b) => (b.disabled = false));
        } catch (e) {
          console.warn('No share picture', e);
          if (mine === turn) toast('Couldn’t make the picture. Check your connection and try again.');
        }
      };
      $$('[data-back]', root).forEach((b) => (b.onclick = () => show(BACKS.find((x) => x.id === b.dataset.back))));
      $('[data-share]', root)?.addEventListener('click', () => navigator.share({ files: [file] }).catch((e) => e.name !== 'AbortError' && toast('Couldn’t share it. Try saving it instead.')));
      $('[data-save]', root).onclick = () => Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
      $('[data-copy]', root)?.addEventListener('click', () => navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]).then(() => toast('Picture copied'), () => toast('Couldn’t copy it. Try saving it instead.')));
      show(BACKS[{ legendary: 0, epic: 1, rare: 2, uncommon: 3 }[card.rarity] ?? 1]);
    },
  });
}

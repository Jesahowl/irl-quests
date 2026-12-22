// A full-screen page over the game, with a close button and a title. One at a time.
import { $, esc } from './util.js';
import { icon } from './looks.js';

const el = $('#page');
let onClose = null;

// top: false keeps the scroll position, for redrawing the page that's already open. bind(root, close) hooks up its buttons.
export function openPage({ title, right = '', html, cls = '', bind, closed, top = true }) {
  const scroll = top ? 0 : el.scrollTop;
  onClose = closed;
  $('#app').inert = true;
  el.className = `overlay page ${cls}`;
  el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="shop-page"><div class="shop-head"><button class="round-btn" data-shut aria-label="Close">${icon('close')}</button><h1 tabindex="-1">${esc(title)}</h1>${right}</div>${html}</div>`;
  el.scrollTop = scroll;
  $('[data-shut]', el).onclick = closePage;
  bind?.(el, closePage);
  if (top) $('h1', el).focus({ preventScroll: true });
}
export function closePage() {
  el.classList.add('hidden');
  el.innerHTML = '';
  $('#app').inert = false;
  onClose?.();
}

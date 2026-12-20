// In-app camera: live viewfinder (getUserMedia) so proof is taken now, not
// picked from the camera roll. Falls back to the iOS camera picker if needed.
import { $ } from './util.js';

const MAX_SIDE = 1280;
let stream = null;
let facing = 'environment';

function stopStream() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}

async function startStream(video) {
  stopStream();
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play().catch(() => {});
}

function stamp(ctx, w, h, { title, pos, ts }) {
  const band = Math.round(h * 0.075);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, h - band, w, band);
  const fs = Math.round(band * 0.34);
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${fs}px -apple-system, Helvetica, Arial, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(`IRL QUESTS · ${title}`.slice(0, 60), band * 0.35, h - band * 0.66);
  ctx.font = `500 ${Math.round(fs * 0.85)}px -apple-system, Helvetica, Arial, sans-serif`;
  const where = pos ? `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)} (±${Math.round(pos.acc || 0)}m)` : 'no GPS';
  ctx.fillText(`${new Date(ts).toLocaleString()} · ${where}`, band * 0.35, h - band * 0.28);
}

function drawToCanvas(canvas, source, sw, sh, meta) {
  const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  stamp(ctx, canvas.width, canvas.height, meta);
  return new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
}

/**
 * Open the camera for a quest.
 * @returns Promise<null | { blob, live, pos, ts }>
 */
export function openCamera({ title, hint, getPos }) {
  const el = $('#camera');
  const video = $('#cam-video');
  const canvas = $('#cam-canvas');
  const preview = $('#cam-preview');
  const fileInput = $('#cam-file');
  const shootRow = $('#cam-shoot-row');
  const confirmRow = $('#cam-confirm-row');
  $('#cam-title').textContent = title;
  $('#cam-hint').textContent = hint || '';

  el.classList.remove('hidden');
  video.classList.remove('hidden');
  preview.classList.add('hidden');
  shootRow.classList.remove('hidden');
  confirmRow.classList.add('hidden');

  return new Promise((resolve) => {
    let result = null;
    let live = true;

    const cleanup = () => {
      stopStream();
      el.classList.add('hidden');
      $('#cam-close').onclick = $('#cam-flip').onclick = $('#cam-shutter').onclick = null;
      $('#cam-retake').onclick = $('#cam-use').onclick = null;
      fileInput.onchange = null;
      if (preview.src) URL.revokeObjectURL(preview.src);
      preview.removeAttribute('src');
    };

    const showPreview = (r) => {
      result = r;
      preview.src = URL.createObjectURL(r.blob);
      preview.classList.remove('hidden');
      video.classList.add('hidden');
      shootRow.classList.add('hidden');
      confirmRow.classList.remove('hidden');
      $('#cam-hint').textContent = live ? 'Looks good? Submit it as your proof.' : 'Photo picked from your device. Live camera proof is preferred.';
    };

    const useFallback = () => {
      live = false;
      $('#cam-hint').textContent = 'Camera preview unavailable. Tap the button to take a photo.';
      $('#cam-shutter').onclick = () => fileInput.click();
      fileInput.onchange = async () => {
        const f = fileInput.files?.[0];
        fileInput.value = '';
        if (!f) return;
        const img = new Image();
        img.src = URL.createObjectURL(f);
        await img.decode().catch(() => {});
        const ts = Date.now();
        const pos = getPos();
        const blob = await drawToCanvas(canvas, img, img.naturalWidth, img.naturalHeight, { title, pos, ts });
        URL.revokeObjectURL(img.src);
        showPreview({ blob, live: false, pos, ts });
      };
    };

    $('#cam-close').onclick = () => { cleanup(); resolve(null); };
    $('#cam-flip').onclick = async () => {
      facing = facing === 'environment' ? 'user' : 'environment';
      try { await startStream(video); } catch { /* keep current */ }
    };
    $('#cam-retake').onclick = () => {
      result = null;
      preview.classList.add('hidden');
      shootRow.classList.remove('hidden');
      confirmRow.classList.add('hidden');
      if (live) { video.classList.remove('hidden'); $('#cam-hint').textContent = hint || ''; }
      else fileInput.click();
    };
    $('#cam-use').onclick = () => { const r = result; cleanup(); resolve(r); };

    if (!navigator.mediaDevices?.getUserMedia) { useFallback(); return; }
    startStream(video).then(() => {
      $('#cam-shutter').onclick = async () => {
        if (!video.videoWidth) return;
        const ts = Date.now();
        const pos = getPos();
        const blob = await drawToCanvas(canvas, video, video.videoWidth, video.videoHeight, { title, pos, ts });
        showPreview({ blob, live: true, pos, ts });
      };
    }).catch((e) => { console.warn('getUserMedia failed', e); useFallback(); });
  });
}

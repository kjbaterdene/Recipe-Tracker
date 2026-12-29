// Photo handling: shrinking, rotating and cropping. Works from the original file, so a crop keeps full detail.
const MAX_EDGE = 2600, QUALITY = 0.8, MIN = 0.05;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// A crop is {x, y, w, h}, each a fraction of the rotated photo.
export const FULL = { x: 0, y: 0, w: 1, h: 1 };
export const isFull = c => c.w > 0.99 && c.h > 0.99;
export const turnCrop = c => ({ x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w }); // a quarter turn clockwise

// handle: any of the letters n, s, e, w (those edges move), or "move".
export function dragCrop(c, handle, dx, dy) {
  if (handle === "move") return { ...c, x: clamp(c.x + dx, 0, 1 - c.w), y: clamp(c.y + dy, 0, 1 - c.h) };
  let { x, y } = c, r = c.x + c.w, b = c.y + c.h;
  if (handle.includes("w")) x = clamp(x + dx, 0, r - MIN);
  if (handle.includes("e")) r = clamp(r + dx, x + MIN, 1);
  if (handle.includes("n")) y = clamp(y + dy, 0, b - MIN);
  if (handle.includes("s")) b = clamp(b + dy, y + MIN, 1);
  return { x, y, w: r - x, h: b - y };
}

export async function render({ file, turns = 0, crop = FULL }) {
  const bmp = await createImageBitmap(file);
  const side = turns % 2;
  const W = side ? bmp.height : bmp.width, H = side ? bmp.width : bmp.height; // size once rotated
  const scale = Math.min(1, MAX_EDGE / Math.max(W * crop.w, H * crop.h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * crop.w * scale));
  c.height = Math.max(1, Math.round(H * crop.h * scale));
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.scale(scale, scale);
  g.translate(W / 2 - W * crop.x, H / 2 - H * crop.y);
  g.rotate(turns * Math.PI / 2);
  g.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  bmp.close();
  return c.toDataURL("image/jpeg", QUALITY);
}

// The model shrinks every image to about 0.65 megapixels, which blurs small fractions. Cutting the photo into
// overlapping strips gives each part that much detail. In tests, 8 strips misread a quarter as many amounts as 3.
export async function strips(src, count) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight, h = Math.min(H, H * (1 / count + 0.05));
  const scale = Math.min(1, Math.sqrt(700_000 / (W * h)));
  return Array.from({ length: count }, (_, i) => {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(W * scale)); c.height = Math.max(1, Math.round(h * scale));
    c.getContext("2d").drawImage(img, 0, count > 1 ? (H - h) * i / (count - 1) : 0, W, h, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.7);
  });
}

// Opens the crop window. Resolves to the new crop, or null if cancelled.
export async function cropPhoto(photo) {
  const $ = id => document.getElementById(id);
  const dialog = $("crop"), stage = $("crop-stage"), box = $("crop-box");
  $("crop-img").src = await render({ ...photo, crop: FULL });
  await $("crop-img").decode();
  let crop = photo.crop;
  const draw = () => { for (const k in FULL) stage.style.setProperty("--" + k, crop[k]); };
  draw();

  stage.onpointerdown = e => {
    if (!e.isPrimary || e.button) return;
    e.preventDefault();
    const area = stage.getBoundingClientRect();
    const at = p => [clamp((p.clientX - area.left) / area.width, 0, 1), clamp((p.clientY - area.top) / area.height, 0, 1)];
    const [x0, y0] = at(e);
    let handle = e.target.dataset.h, start = crop;
    // Nothing cropped yet, or pressed outside the box: draw a new box from here.
    const fresh = !handle && (isFull(crop) || !box.contains(e.target));
    handle ||= "move";
    stage.setPointerCapture(e.pointerId);
    stage.onpointermove = m => {
      const [x, y] = at(m);
      if (!fresh) crop = dragCrop(start, handle, x - x0, y - y0);
      else if (Math.abs(x - x0) > MIN && Math.abs(y - y0) > MIN) crop = { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) };
      draw();
    };
    stage.onpointerup = stage.onpointercancel = () => { stage.onpointermove = null; };
  };
  stage.onkeydown = e => {
    const move = { ArrowLeft: [-.02, 0], ArrowRight: [.02, 0], ArrowUp: [0, -.02], ArrowDown: [0, .02] }[e.key];
    if (move && e.target.dataset.h) { e.preventDefault(); crop = dragCrop(crop, e.target.dataset.h, ...move); draw(); }
  };
  $("crop-reset").onclick = () => { crop = FULL; draw(); };
  $("crop-cancel").onclick = () => dialog.close("");
  $("crop-done").onclick = () => dialog.close("done");
  dialog.returnValue = "";
  dialog.showModal();
  await new Promise(r => dialog.addEventListener("close", r, { once: true }));
  stage.onpointermove = null;
  return dialog.returnValue === "done" ? (isFull(crop) ? FULL : crop) : null;
}

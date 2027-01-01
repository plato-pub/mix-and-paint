// Photos in, pixels out (browser canvas work, so it lives outside core/). A picked or captured photo becomes: a display copy (JPEG, long side at most 1600), the working pixels
// the color step uses (RGB, long side WORK), and a small thumbnail.
export const WORK = 420;
export interface Photo { blob: Blob; url: string; w: number; h: number; px: Uint8Array; pw: number; ph: number; thumb: string }

const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const fit = (w: number, h: number, long: number) => { const k = Math.min(1, long / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))] as const; };
const toBlob = (c: HTMLCanvasElement, q = 0.9) => new Promise<Blob>((ok, fail) => c.toBlob(b => b ? ok(b) : fail(new Error("Could not encode the photo.")), "image/jpeg", q));
/** Decode with the camera's rotation applied; falls back to an <img> where createImageBitmap cannot read the file. */
async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* older WebKit */ }
  const img = new Image(), url = URL.createObjectURL(file); img.src = url;
  try { await img.decode(); return img; } catch { throw new Error("This file is not a photo the app can read."); } finally { URL.revokeObjectURL(url); }
}
function draw(src: CanvasImageSource, w: number, h: number) { const c = canvas(w, h), g = c.getContext("2d", { willReadFrequently: true })!; g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, w, h); return c; }
export function pixels(src: CanvasImageSource, w: number, h: number) { const d = draw(src, w, h).getContext("2d")!.getImageData(0, 0, w, h).data, px = new Uint8Array(w * h * 3); for (let i = 0, j = 0; i < d.length; i += 4) { px[j++] = d[i]; px[j++] = d[i + 1]; px[j++] = d[i + 2]; } return px; }

/** `work`: the working size to use (a saved painting's), instead of the one worked out from the photo. A JPEG that is already small enough is kept as it is, not encoded again. */
export async function loadPhoto(file: Blob, long = 1600, work?: readonly [number, number]): Promise<Photo> {
  const src = await decode(file), sw = "naturalWidth" in src ? src.naturalWidth : src.width, sh = "naturalHeight" in src ? src.naturalHeight : src.height;
  const [w, h] = fit(sw, sh, long), [pw, ph] = work || fit(sw, sh, WORK), [tw, th] = fit(sw, sh, 240), big = draw(src, w, h), blob = file.type === "image/jpeg" && Math.max(sw, sh) <= long ? file : await toBlob(big);
  const photo = { blob, url: URL.createObjectURL(blob), w, h, px: pixels(big, pw, ph), pw, ph, thumb: draw(big, tw, th).toDataURL("image/jpeg", 0.8) };
  if ("close" in src) src.close(); return photo;
}
/** The mixed preview as a flat picture: every pixel takes its color's palette entry. */
export function paintLabels(labels: Uint8Array, w: number, h: number, palette: readonly (readonly number[])[]) {
  const c = canvas(w, h), im = new ImageData(w, h); for (let i = 0; i < labels.length; i++) { const p = palette[labels[i]]; im.data[i * 4] = p[0]; im.data[i * 4 + 1] = p[1]; im.data[i * 4 + 2] = p[2]; im.data[i * 4 + 3] = 255; }
  c.getContext("2d")!.putImageData(im, 0, 0); return c;
}
/** A small picture of the mixed preview, for the list of saved paintings. */
export function mixThumb(labels: Uint8Array, w: number, h: number, palette: number[][], long = 320) { const [tw, th] = fit(w, h, long); return draw(paintLabels(labels, w, h, palette), tw, th).toDataURL("image/jpeg", 0.85); }
export const imageOf = (url: string) => new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("Could not show the photo.")); i.src = url; });

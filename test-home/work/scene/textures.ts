import * as THREE from "three";
import type { Entry } from "../content/entries";

export function loadPhoto(url: string, renderer: THREE.WebGLRenderer, priority: "high" | "low" = "low"): Promise<THREE.Texture> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.fetchPriority = priority;
    image.onload = () => {
      const texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.needsUpdate = true;
      resolve(texture);
    };
    image.onerror = () => resolve(fallbackPhoto());
    image.src = url;
  });
}

/** Replace a tiny preview in place, retaining material and video references. */
export function updatePhoto(target: THREE.Texture, source: THREE.Texture) {
  const canvas = target.image as HTMLCanvasElement;
  const image = source.image as HTMLImageElement | HTMLCanvasElement;
  const context = canvas.getContext("2d")!;
  const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  target.needsUpdate = true;
  source.dispose();
}

/** Fill the original paper shape without stretching landscape case-study covers. */
export function fitPhoto(source: THREE.Texture, aspect: number): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.height = 1200;
  canvas.width = Math.round(canvas.height * aspect);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = source.anisotropy;
  updatePhoto(texture, source);
  return texture;
}

/** Neutral sea-grey stand-in when an image fails to load. */
function fallbackPhoto() {
  const c = document.createElement("canvas");
  c.width = 120; c.height = 160;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 160);
  gr.addColorStop(0, "#9aa3a8"); gr.addColorStop(0.55, "#6f7b82"); gr.addColorStop(1, "#3c464d");
  g.fillStyle = gr; g.fillRect(0, 0, 120, 160);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let noiseCache: HTMLCanvasElement | null = null;
function paperNoise() {
  if (noiseCache) return noiseCache;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 236 + Math.random() * 14;
    img.data[i] = v; img.data[i + 1] = v - 1; img.data[i + 2] = v - 4; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  noiseCache = c;
  return c;
}

/**
 * Back of the print: matte off-white photo paper, faint fibres, and a pencil
 * note in the corner the way people write on the back of real prints.
 */
export function makeBackTexture(entry: Entry, renderer: THREE.WebGLRenderer, aspect = 0.75): THREE.Texture {
  const font = getComputedStyle(document.documentElement).getPropertyValue("--work-paper-font").trim() || '"Inter", sans-serif';
  const H = 800, W = Math.round(H * aspect);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = g.createPattern(paperNoise(), "repeat")!;
  g.fillRect(0, 0, W, H);
  // very faint fibres
  g.globalAlpha = 0.05;
  g.strokeStyle = "#8a8578";
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * W, y = Math.random() * H, a = Math.random() * Math.PI;
    const l = 6 + Math.random() * 18;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.globalAlpha = 1;
  // pencil note
  g.save();
  g.translate(52, H - 120);
  g.rotate(-0.035);
  g.fillStyle = "rgba(70, 72, 78, 0.72)";
  g.font = `400 44px ${font}`;
  g.fillText(`${entry.no} — ${entry.company}`, 0, 0);
  g.font = `400 34px ${font}`;
  g.fillText(entry.watch, 4, 46);
  g.restore();
  // tiny printed lab code, top right
  g.fillStyle = "rgba(120, 118, 110, 0.35)";
  g.font = `500 13px ${font}`;
  g.fillText(`N° ${entry.no}  ·  MR  ·  ${entry.frame}`, W - 230, 36);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
